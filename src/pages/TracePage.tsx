import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/Table';
import {
  IconCode,
  IconDownload,
  IconRefreshCw,
  IconSearch,
  IconTrash2,
  IconX,
} from '@/components/ui/icons';
import { useHeaderRefresh } from '@/hooks/useHeaderRefresh';
import { useAuthStore, useNotificationStore } from '@/stores';
import {
  tracesApi,
  type TraceBreakdown,
  type TraceEvent,
  type TraceOverview,
  type TraceSession,
  type TraceSessionDetail,
  type TraceTurn,
} from '@/services/api';
import { downloadBlob } from '@/utils/download';
import { getErrorMessage } from '@/utils/helpers';
import styles from './TracePage.module.scss';

const payloadObject = (event: TraceEvent): Record<string, unknown> => {
  if (event.payload && typeof event.payload === 'object' && !Array.isArray(event.payload)) {
    return event.payload as Record<string, unknown>;
  }
  return {};
};

const payloadText = (event: TraceEvent): string => {
  if (typeof event.payload === 'string') return event.payload;
  try {
    return JSON.stringify(event.payload ?? {}, null, 2);
  } catch {
    return String(event.payload ?? '');
  }
};

const formatDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
};

const formatBytes = (value: number) => {
  if (!Number.isFinite(value) || value < 1024) return `${value || 0} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let size = value / 1024;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit += 1;
  }
  return `${size.toFixed(size >= 10 ? 0 : 1)} ${units[unit]}`;
};

const eventTone = (kind: string) => {
  if (kind.includes('error') || kind === 'turn.failed') return styles.error;
  if (kind === 'usage' || kind === 'turn.completed') return styles.success;
  if (kind.includes('tool')) return styles.tool;
  if (kind === 'reasoning') return styles.reasoning;
  return styles.neutral;
};

const rangeHours: Record<string, number | null> = {
  '24h': 24,
  '7d': 24 * 7,
  '30d': 24 * 30,
  all: null,
};

const formatNumber = (value: number) => (Number.isFinite(value) ? value.toLocaleString() : '0');

const formatMilliseconds = (value: number) => (value > 0 ? `${Math.round(value)} ms` : '-');

function BreakdownTable({ items, empty }: { items: TraceBreakdown[]; empty: string }) {
  if (items.length === 0) return <div className={styles.breakdownEmpty}>{empty}</div>;
  return (
    <div className={styles.breakdownList}>
      {items.slice(0, 8).map((item) => (
        <div className={styles.breakdownRow} key={item.name}>
          <span className={styles.breakdownName} title={item.name}>{item.name}</span>
          <span className={styles.breakdownValue}>{formatNumber(item.turns)}</span>
        </div>
      ))}
    </div>
  );
}

export function TracePage() {
  const { t } = useTranslation();
  const connectionStatus = useAuthStore((state) => state.connectionStatus);
  const { showNotification, showConfirmation } = useNotificationStore();
  const [sessions, setSessions] = useState<TraceSession[]>([]);
  const [selected, setSelected] = useState<TraceSessionDetail | null>(null);
  const [query, setQuery] = useState('');
  const [eventQuery, setEventQuery] = useState('');
  const [modelQuery, setModelQuery] = useState('');
  const [keyQuery, setKeyQuery] = useState('');
  const [sourceQuery, setSourceQuery] = useState('');
  const [range, setRange] = useState('24h');
  const [overview, setOverview] = useState<TraceOverview | null>(null);
  const [requests, setRequests] = useState<TraceTurn[]>([]);
  const [loading, setLoading] = useState(true);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState('');
  const [enabled, setEnabled] = useState(true);

  const rangeParams = useMemo(() => {
    const hours = rangeHours[range] ?? null;
    if (!hours) return {};
    const now = new Date();
    return { from: new Date(now.getTime() - hours * 60 * 60 * 1000).toISOString(), to: now.toISOString() };
  }, [range]);

  const loadAll = useCallback(async () => {
    if (connectionStatus !== 'connected') {
      setLoading(false);
      setAnalyticsLoading(false);
      return;
    }
    setLoading(true);
    setAnalyticsLoading(true);
    setError('');
    try {
      const [sessionResponse, overviewResponse, requestResponse] = await Promise.all([
        tracesApi.list({ q: query.trim(), limit: 200, ...rangeParams }),
        tracesApi.overview(rangeParams),
        tracesApi.requests({ ...rangeParams, limit: 100 }),
      ]);
      const data = sessionResponse;
      setSessions(data.sessions ?? []);
      setEnabled(data.enabled !== false);
      if (selected && !data.sessions.some((item) => item.session_id === selected.session_id)) {
        setSelected(null);
      }
      setOverview(overviewResponse);
      setRequests(requestResponse.requests ?? []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
      setAnalyticsLoading(false);
    }
  }, [connectionStatus, query, rangeParams, selected]);

  useHeaderRefresh(loadAll);
  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openSession = useCallback(async (sessionID: string) => {
    setDetailLoading(true);
    try {
      setSelected(await tracesApi.get(sessionID));
    } catch (err) {
      showNotification(getErrorMessage(err), 'error');
    } finally {
      setDetailLoading(false);
    }
  }, [showNotification]);

  const filteredEvents = useMemo(() => {
    if (!selected) return [];
    const eventNeedle = eventQuery.trim().toLowerCase();
    const modelNeedle = modelQuery.trim().toLowerCase();
    const keyNeedle = keyQuery.trim().toLowerCase();
    const sourceNeedle = sourceQuery.trim().toLowerCase();
    return selected.events.filter((event) => {
      const payload = payloadObject(event);
      const model = String(payload.model ?? '').toLowerCase();
      const apiKey = String(payload.api_key ?? '').toLowerCase();
      const source = String(payload.source ?? event.session_id_source ?? '').toLowerCase();
      return (!eventNeedle || `${event.event} ${payloadText(event)}`.toLowerCase().includes(eventNeedle))
        && (!modelNeedle || model.includes(modelNeedle))
        && (!keyNeedle || apiKey.includes(keyNeedle))
        && (!sourceNeedle || source.includes(sourceNeedle));
    });
  }, [eventQuery, keyQuery, modelQuery, selected, sourceQuery]);

  const usage = useMemo(() => {
    const totals = { input: 0, output: 0, reasoning: 0, cached: 0, total: 0 };
    selected?.events.filter((event) => event.event === 'usage').forEach((event) => {
      const payload = payloadObject(event);
      totals.input = Number(payload.input_tokens ?? totals.input) || totals.input;
      totals.output = Number(payload.output_tokens ?? totals.output) || totals.output;
      totals.reasoning = Number(payload.reasoning_tokens ?? totals.reasoning) || totals.reasoning;
      totals.cached = Number(payload.cached_tokens ?? payload.cache_read_tokens ?? totals.cached) || totals.cached;
      totals.total = Number(payload.total_tokens ?? totals.total) || totals.total;
    });
    return totals;
  }, [selected]);

  const download = useCallback(async () => {
    if (!selected) return;
    try {
      const response = await tracesApi.download(selected.session_id);
      downloadBlob({ filename: `trace-${selected.session_id}.ndjson`, blob: response.data });
    } catch (err) {
      showNotification(getErrorMessage(err), 'error');
    }
  }, [selected, showNotification]);

  const remove = useCallback(() => {
    if (!selected) return;
    showConfirmation({
      title: t('trace.delete_title'),
      message: t('trace.delete_message'),
      confirmText: t('common.delete'),
      variant: 'danger',
      onConfirm: async () => {
        try {
          await tracesApi.remove(selected.session_id);
          setSelected(null);
          await loadAll();
          showNotification(t('trace.deleted'), 'success');
        } catch (err) {
          showNotification(getErrorMessage(err), 'error');
        }
      },
    });
  }, [loadAll, selected, showConfirmation, showNotification, t]);

  const clearFilters = () => {
    setEventQuery('');
    setModelQuery('');
    setKeyQuery('');
    setSourceQuery('');
  };

  return (
    <div className={styles.page}>
      <div className={styles.heading}>
        <div>
          <p className={styles.eyebrow}>{t('trace.eyebrow')}</p>
          <h1>{t('trace.title')}</h1>
          <p className={styles.subtitle}>{t('trace.subtitle')}</p>
        </div>
        <Button variant="secondary" onClick={() => void loadAll()} disabled={loading || analyticsLoading}>
          <IconRefreshCw size={16} /> {t('common.refresh')}
        </Button>
      </div>

      {!enabled ? <div className={styles.notice}>{t('trace.disabled')}</div> : null}
      {error ? <div className={styles.errorBanner}>{error}</div> : null}

      <section className={styles.analytics} aria-busy={analyticsLoading}>
        <div className={styles.analyticsToolbar}>
          <div>
            <p className={styles.eyebrow}>{t('trace.overview_eyebrow')}</p>
            <h2 className={styles.sectionTitle}>{t('trace.overview')}</h2>
          </div>
          <Select
            value={range}
            options={[
              { value: '24h', label: t('trace.range_24h') },
              { value: '7d', label: t('trace.range_7d') },
              { value: '30d', label: t('trace.range_30d') },
              { value: 'all', label: t('trace.range_all') },
            ]}
            onChange={setRange}
            ariaLabel={t('trace.time_range')}
            size="sm"
          />
        </div>
        <div className={styles.metricGrid}>
          {[
            [t('trace.sessions'), overview?.sessions ?? 0],
            [t('trace.requests'), overview?.turns ?? 0],
            [t('trace.events'), overview?.events ?? 0],
            [t('trace.total_tokens'), overview?.total_tokens ?? 0],
            [t('trace.failed'), overview?.failed ?? 0],
            [t('trace.incomplete'), overview?.incomplete ?? 0],
          ].map(([label, value]) => (
            <Card className={styles.metricCard} key={String(label)}>
              <span>{label}</span>
              <strong>{formatNumber(Number(value))}</strong>
            </Card>
          ))}
        </div>
        <div className={styles.analyticsGrid}>
          <Card title={t('trace.models')}>
            <BreakdownTable items={overview?.models ?? []} empty={t('trace.no_breakdown')} />
          </Card>
          <Card title={t('trace.api_keys')}>
            <BreakdownTable items={overview?.api_keys ?? []} empty={t('trace.no_breakdown')} />
          </Card>
          <Card title={t('trace.performance')}>
            <div className={styles.performanceList}>
              <span><b>{formatNumber(overview?.input_tokens ?? 0)}</b>{t('trace.input_tokens')}</span>
              <span><b>{formatNumber(overview?.output_tokens ?? 0)}</b>{t('trace.output_tokens')}</span>
              <span><b>{formatNumber(overview?.reasoning_tokens ?? 0)}</b>{t('trace.reasoning_tokens')}</span>
              <span><b>{formatNumber(overview?.cached_tokens ?? 0)}</b>{t('trace.cached_tokens')}</span>
              <span><b>{formatMilliseconds(overview?.avg_latency_ms ?? 0)}</b>{t('trace.avg_latency')}</span>
              <span><b>{formatMilliseconds(overview?.avg_ttft_ms ?? 0)}</b>{t('trace.avg_ttft')}</span>
            </div>
          </Card>
        </div>
        <Card title={t('trace.requests')} extra={<span className={styles.eventCount}>{requests.length}</span>}>
          {requests.length === 0 ? <div className={styles.breakdownEmpty}>{t('trace.no_requests')}</div> : (
            <Table className={styles.requestsTable}>
              <TableHeader><TableRow><TableHead>{t('trace.time')}</TableHead><TableHead>{t('trace.model')}</TableHead><TableHead>{t('trace.provider')}</TableHead><TableHead>{t('trace.status')}</TableHead><TableHead alignRight>{t('trace.tokens')}</TableHead></TableRow></TableHeader>
              <TableBody>
                {requests.slice(0, 20).map((request) => (
                  <TableRow key={request.turn_id} onClick={() => void openSession(request.session_id)}>
                    <TableCell>{formatDate(request.last_at)}</TableCell>
                    <TableCell><span className={styles.ellipsis} title={request.model}>{request.model || '-'}</span></TableCell>
                    <TableCell>{request.provider || '-'}</TableCell>
                    <TableCell><span className={request.failed ? styles.incomplete : styles.complete}>{request.status || (request.incomplete ? t('trace.incomplete') : t('trace.complete'))}</span></TableCell>
                    <TableCell alignRight>{formatNumber(request.total_tokens)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      </section>

      <div className={styles.workspace}>
        <Card className={styles.sessionCard} title={t('trace.sessions')}>
          <div className={styles.sessionSearch}>
            <Input
              aria-label={t('trace.search_sessions')}
              placeholder={t('trace.search_sessions')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              rightElement={<IconSearch size={16} />}
            />
          </div>
          <div className={styles.sessionList}>
            {loading ? <div className={styles.loading}>{t('common.loading')}</div> : null}
            {!loading && sessions.length === 0 ? (
              <EmptyState title={t('trace.empty')} description={t('trace.empty_description')} />
            ) : null}
            {sessions.map((session) => (
              <button
                className={`${styles.sessionItem} ${selected?.session_id === session.session_id ? styles.selected : ''}`}
                key={session.session_id}
                type="button"
                onClick={() => void openSession(session.session_id)}
              >
                <span className={styles.sessionTopline}>
                  <strong title={session.session_id}>{session.session_id}</strong>
                  <span className={session.incomplete ? styles.incomplete : styles.complete}>
                    {session.incomplete ? t('trace.incomplete') : t('trace.complete')}
                  </span>
                </span>
                <span className={styles.sessionMeta}>{formatDate(session.last_at)}</span>
                <span className={styles.sessionMeta}>
                  {session.turn_count} {t('trace.turns')} · {session.event_count} {t('trace.events')} · {formatBytes(session.bytes)}
                </span>
              </button>
            ))}
          </div>
        </Card>

        <section className={styles.detail}>
          {!selected ? (
            <Card className={styles.placeholder}>
              <EmptyState title={t('trace.select_session')} description={t('trace.select_session_description')} />
            </Card>
          ) : (
            <>
              <Card className={styles.detailHeader}>
                <div className={styles.detailTitleRow}>
                  <div>
                    <p className={styles.eyebrow}>{t('trace.session')}</p>
                    <h2>{selected.session_id}</h2>
                    <p className={styles.sessionMeta}>{formatDate(selected.first_at)} → {formatDate(selected.last_at)}</p>
                  </div>
                  <div className={styles.actions}>
                    <Button variant="secondary" size="sm" onClick={() => void download()}><IconDownload size={15} /> {t('trace.export')}</Button>
                    <Button variant="danger" size="sm" onClick={remove}><IconTrash2 size={15} /> {t('common.delete')}</Button>
                  </div>
                </div>
                <div className={styles.metrics}>
                  <span><b>{usage.input.toLocaleString()}</b>{t('trace.input_tokens')}</span>
                  <span><b>{usage.output.toLocaleString()}</b>{t('trace.output_tokens')}</span>
                  <span><b>{usage.reasoning.toLocaleString()}</b>{t('trace.reasoning_tokens')}</span>
                  <span><b>{usage.cached.toLocaleString()}</b>{t('trace.cached_tokens')}</span>
                  <span><b>{usage.total.toLocaleString()}</b>{t('trace.total_tokens')}</span>
                </div>
              </Card>
              <Card className={styles.timelineCard} title={t('trace.timeline')} extra={<span className={styles.eventCount}>{filteredEvents.length}/{selected.events.length}</span>}>
                <div className={styles.filters}>
                  <Input aria-label={t('trace.filter_events')} placeholder={t('trace.filter_events')} value={eventQuery} onChange={(event) => setEventQuery(event.target.value)} />
                  <Input aria-label={t('trace.filter_model')} placeholder={t('trace.filter_model')} value={modelQuery} onChange={(event) => setModelQuery(event.target.value)} />
                  <Input aria-label={t('trace.filter_key')} placeholder={t('trace.filter_key')} value={keyQuery} onChange={(event) => setKeyQuery(event.target.value)} />
                  <Input aria-label={t('trace.filter_source')} placeholder={t('trace.filter_source')} value={sourceQuery} onChange={(event) => setSourceQuery(event.target.value)} />
                  <Button variant="ghost" size="sm" onClick={clearFilters}><IconX size={15} /> {t('trace.clear_filters')}</Button>
                </div>
                {detailLoading ? <div className={styles.loading}>{t('common.loading')}</div> : null}
                <div className={styles.timeline}>
                  {filteredEvents.map((event) => (
                    <article className={styles.event} key={event.event_id}>
                      <div className={`${styles.marker} ${eventTone(event.event)}`} />
                      <div className={styles.eventBody}>
                        <div className={styles.eventHeader}>
                          <div><strong>{event.event}</strong><span>{formatDate(event.timestamp)}</span></div>
                          <span className={styles.sequence}>#{event.sequence}</span>
                        </div>
                        <details>
                          <summary><IconCode size={14} /> {t('trace.view_json')}</summary>
                          <pre>{payloadText(event)}</pre>
                        </details>
                      </div>
                    </article>
                  ))}
                </div>
              </Card>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
