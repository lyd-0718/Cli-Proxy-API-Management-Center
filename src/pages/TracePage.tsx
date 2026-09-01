import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { TraceMetricCard } from '@/features/traces/components/TraceMetricCard';
import { TracePanelHeading } from '@/features/traces/components/TracePanelHeading';
import { TracePagination } from '@/features/traces/components/TracePagination';
import { TraceRequestFilters } from '@/features/traces/components/TraceRequestFilters';
import { TraceTrendChart } from '@/features/traces/components/TraceTrendChart';
import { cacheShare, hasRequestTrace, percent, traceHealth } from '@/features/traces/traceViewModel';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Sheet } from '@/components/ui/Sheet';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/Table';
import {
  IconAlertTriangle,
  IconBot,
  IconCode,
  IconDownload,
  IconEye,
  IconKey,
  IconModelCluster,
  IconNetwork,
  IconRefreshCw,
  IconSatellite,
  IconScrollText,
  IconSearch,
  IconSidebarDashboard,
  IconTimer,
  IconTrash2,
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

type TraceView = 'monitor' | 'requests' | 'sessions';
type DetailMode = 'request' | 'session';
type BreakdownView = 'models' | 'providers' | 'api_keys' | 'sources';

const rangeHours: Record<string, number | null> = {
  '24h': 24,
  '7d': 24 * 7,
  '30d': 24 * 30,
  all: null,
};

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

const formatNumber = (value: number) => (Number.isFinite(value) ? value.toLocaleString() : '0');

const formatMilliseconds = (value: number) => {
  if (!Number.isFinite(value) || value <= 0) return '-';
  if (value >= 1000) return `${(value / 1000).toFixed(value >= 10_000 ? 1 : 2)} s`;
  return `${Math.round(value)} ms`;
};

const formatPercent = (value: number) => `${value.toFixed(value >= 10 ? 1 : 2)}%`;

const formatDuration = (first: string, last: string) => {
  const milliseconds = new Date(last).getTime() - new Date(first).getTime();
  if (!Number.isFinite(milliseconds) || milliseconds <= 0) return '-';
  if (milliseconds < 60_000) return `${Math.max(1, Math.round(milliseconds / 1000))} s`;
  if (milliseconds < 3_600_000) return `${Math.round(milliseconds / 60_000)} min`;
  return `${(milliseconds / 3_600_000).toFixed(milliseconds >= 36_000_000 ? 1 : 2)} h`;
};

const eventTone = (kind: string) => {
  if (kind.includes('error') || kind === 'turn.failed') return styles.error;
  if (kind === 'usage' || kind === 'turn.completed') return styles.success;
  if (kind.includes('tool')) return styles.tool;
  if (kind === 'reasoning') return styles.reasoning;
  return styles.neutral;
};

function TokenBreakdown({ overview }: { overview: TraceOverview | null }) {
  const { t } = useTranslation();
  const items = [
    { label: t('trace.input_tokens'), value: overview?.input_tokens ?? 0, tone: styles.tokenInput },
    {
      label: t('trace.output_tokens'),
      value: overview?.output_tokens ?? 0,
      tone: styles.tokenOutput,
    },
    {
      label: t('trace.reasoning_tokens'),
      value: overview?.reasoning_tokens ?? 0,
      tone: styles.tokenReasoning,
    },
    {
      label: t('trace.cached_tokens'),
      value: overview?.cached_tokens ?? 0,
      tone: styles.tokenCached,
    },
  ];
  const max = Math.max(1, ...items.map((item) => item.value));

  return (
    <div className={styles.tokenList}>
      {items.map((item) => (
        <div className={styles.tokenRow} key={item.label}>
          <span className={styles.tokenLabel}>{item.label}</span>
          <span className={styles.tokenTrack} aria-hidden="true">
            <i className={item.tone} style={{ width: `${percent(item.value, max)}%` }} />
          </span>
          <strong>{formatNumber(item.value)}</strong>
        </div>
      ))}
    </div>
  );
}

function BreakdownRanking({ items }: { items: TraceBreakdown[] }) {
  const { t } = useTranslation();
  const visible = items.slice(0, 8);
  const maxTurns = Math.max(1, ...visible.map((item) => item.turns));

  if (visible.length === 0) {
    return <div className={styles.breakdownEmpty}>{t('trace.no_breakdown')}</div>;
  }

  return (
    <div className={styles.rankingList}>
      {visible.map((item, index) => (
        <div className={styles.rankingRow} key={item.name}>
          <span className={styles.rank}>{String(index + 1).padStart(2, '0')}</span>
          <div className={styles.rankingIdentity}>
            <span title={item.name}>{item.name}</span>
            <i aria-hidden="true">
              <b style={{ width: `${percent(item.turns, maxTurns)}%` }} />
            </i>
          </div>
          <span className={styles.rankingValue}>
            <b>{formatNumber(item.turns)}</b>
            <small>
              {formatNumber(item.total_tokens)} {t('trace.tokens')}
            </small>
          </span>
        </div>
      ))}
    </div>
  );
}

interface TracePageProps {
  view?: TraceView;
}

export function TracePage({ view }: TracePageProps = {}) {
  const { t } = useTranslation();
  const location = useLocation();
  const connectionStatus = useAuthStore((state) => state.connectionStatus);
  const { showNotification, showConfirmation } = useNotificationStore();
  const locationView = useMemo<TraceView>(() => {
    const path = location.pathname.replace(/\/+$/, '');
    if (path.endsWith('/requests')) return 'requests';
    if (path.endsWith('/sessions')) return 'sessions';
    return 'monitor';
  }, [location.pathname]);
  const activeView = view ?? locationView;
  const [breakdownView, setBreakdownView] = useState<BreakdownView>('models');
  const [sessions, setSessions] = useState<TraceSession[]>([]);
  const [requests, setRequests] = useState<TraceTurn[]>([]);
  const [overview, setOverview] = useState<TraceOverview | null>(null);
  const [selectedID, setSelectedID] = useState<string | null>(null);
  const [selected, setSelected] = useState<TraceSessionDetail | null>(null);
  const [selectedRequest, setSelectedRequest] = useState<TraceTurn | null>(null);
  const [detailMode, setDetailMode] = useState<DetailMode>('session');
  const [requestQuery, setRequestQuery] = useState('');
  const [requestSearch, setRequestSearch] = useState('');
  const [sessionQuery, setSessionQuery] = useState('');
  const [sessionSearch, setSessionSearch] = useState('');
  const [eventQuery, setEventQuery] = useState('');
  const [requestModel, setRequestModel] = useState('');
  const [requestProvider, setRequestProvider] = useState('');
  const [requestSource, setRequestSource] = useState('');
  const [requestOutcome, setRequestOutcome] = useState('');
  const [requestPage, setRequestPage] = useState(1);
  const [requestPageSize, setRequestPageSize] = useState(20);
  const [requestTotal, setRequestTotal] = useState(0);
  const [sessionPage, setSessionPage] = useState(1);
  const [sessionPageSize, setSessionPageSize] = useState(20);
  const [sessionTotal, setSessionTotal] = useState(0);
  const [range, setRange] = useState('24h');
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState('');
  const [enabled, setEnabled] = useState(true);

  const rangeParams = useMemo(() => {
    const hours = rangeHours[range] ?? null;
    if (!hours) return {};
    const now = new Date();
    return {
      from: new Date(now.getTime() - hours * 60 * 60 * 1000).toISOString(),
      to: now.toISOString(),
    };
  }, [range]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setRequestPage(1);
      setRequestSearch(requestQuery.trim());
    }, 280);
    return () => window.clearTimeout(timer);
  }, [requestQuery]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSessionPage(1);
      setSessionSearch(sessionQuery.trim());
    }, 280);
    return () => window.clearTimeout(timer);
  }, [sessionQuery]);

  const loadAll = useCallback(async () => {
    if (connectionStatus !== 'connected') {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const requestPromise =
        activeView === 'requests'
          ? tracesApi.requests({
              ...rangeParams,
              limit: requestPageSize,
              offset: (requestPage - 1) * requestPageSize,
              q: requestSearch || undefined,
              model: requestModel || undefined,
              provider: requestProvider || undefined,
              source: requestSource || undefined,
              outcome: (requestOutcome || undefined) as
                | 'complete'
                | 'failed'
                | 'incomplete'
                | undefined,
            })
          : Promise.resolve(null);
      const sessionPromise =
        activeView === 'sessions'
          ? tracesApi.list({
              limit: sessionPageSize,
              offset: (sessionPage - 1) * sessionPageSize,
              q: sessionSearch || undefined,
              ...rangeParams,
            })
          : Promise.resolve(null);
      const [overviewResponse, requestResponse, sessionResponse] = await Promise.all([
        tracesApi.overview(rangeParams),
        requestPromise,
        sessionPromise,
      ]);
      setEnabled(overviewResponse.enabled !== false);
      setOverview(overviewResponse);
      setRequestTotal(requestResponse?.total ?? overviewResponse.turns ?? 0);
      setSessionTotal(sessionResponse?.total ?? overviewResponse.sessions ?? 0);
      if (requestResponse) {
        setRequests(requestResponse.requests ?? []);
      }
      if (sessionResponse) {
        setSessions(sessionResponse.sessions ?? []);
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [
    activeView,
    connectionStatus,
    rangeParams,
    requestModel,
    requestOutcome,
    requestPage,
    requestPageSize,
    requestProvider,
    requestSearch,
    requestSource,
    sessionPage,
    sessionPageSize,
    sessionSearch,
  ]);

  useHeaderRefresh(loadAll);
  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    setSelectedID(null);
    setSelected(null);
    setSelectedRequest(null);
  }, [activeView]);

  const openSession = useCallback(
    async (sessionID: string) => {
      setDetailMode('session');
      setSelectedRequest(null);
      setSelectedID(sessionID);
      setSelected(null);
      setEventQuery('');
      setDetailLoading(true);
      try {
        setSelected(await tracesApi.get(sessionID));
      } catch (err) {
        setSelectedID(null);
        showNotification(getErrorMessage(err), 'error');
      } finally {
        setDetailLoading(false);
      }
    },
    [showNotification]
  );

  const openRequest = useCallback(
    async (request: TraceTurn) => {
      setDetailMode('request');
      setSelectedRequest(request);
      setSelectedID(request.session_id);
      setSelected(null);
      setEventQuery('');
      if (!hasRequestTrace(request)) {
        setDetailLoading(false);
        return;
      }
      setDetailLoading(true);
      try {
        setSelected(await tracesApi.get(request.session_id));
      } catch (err) {
        setSelectedID(null);
        setSelectedRequest(null);
        showNotification(getErrorMessage(err), 'error');
      } finally {
        setDetailLoading(false);
      }
    },
    [showNotification]
  );

  const requestEvents = useMemo(() => {
    if (!selected) return [];
    if (detailMode !== 'request' || !selectedRequest) return selected.events;
    const byTurn = selected.events.filter((event) => event.turn_id === selectedRequest.turn_id);
    if (byTurn.length > 0) return byTurn;
    const byRequest = selected.events.filter(
      (event) => event.request_id === selectedRequest.request_id
    );
    if (byRequest.length > 0) return byRequest;
    // Older trace files may omit request IDs. If the session has one event chain, keep it visible.
    const eventTurnIDs = new Set(selected.events.map((event) => event.turn_id).filter(Boolean));
    return eventTurnIDs.size <= 1 ? selected.events : [];
  }, [detailMode, selected, selectedRequest]);

  const filteredEvents = useMemo(() => {
    if (!selected) return [];
    const needle = eventQuery.trim().toLowerCase();
    if (!needle) return requestEvents;
    return requestEvents.filter((event) =>
      `${event.event} ${payloadText(event)}`.toLowerCase().includes(needle)
    );
  }, [eventQuery, requestEvents, selected]);

  const usage = useMemo(() => {
    const totals = { input: 0, output: 0, reasoning: 0, cached: 0, total: 0 };
    if (detailMode === 'request' && selectedRequest) {
      return {
        input: selectedRequest.input_tokens,
        output: selectedRequest.output_tokens,
        reasoning: selectedRequest.reasoning_tokens,
        cached: selectedRequest.cached_tokens,
        total: selectedRequest.total_tokens,
      };
    }
    selected?.events
      .filter((event) => event.event === 'usage')
      .forEach((event) => {
        const payload = payloadObject(event);
        totals.input += Number(payload.input_tokens ?? 0) || 0;
        totals.output += Number(payload.output_tokens ?? 0) || 0;
        totals.reasoning += Number(payload.reasoning_tokens ?? 0) || 0;
        totals.cached += Number(payload.cached_tokens ?? payload.cache_read_tokens ?? 0) || 0;
        totals.total += Number(payload.total_tokens ?? 0) || 0;
      });
    return totals;
  }, [detailMode, selected, selectedRequest]);

  const health = useMemo(() => traceHealth(overview), [overview]);
  const rankingItems = overview?.[breakdownView] ?? [];
  const basicRequestOnly = Boolean(
    detailMode === 'request' && selectedRequest && !hasRequestTrace(selectedRequest)
  );
  const sessionFailed = Boolean(
    selected?.events.some(
      (event) => event.event === 'turn.failed' || event.event.toLowerCase().includes('error')
    )
  );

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
          setSelectedID(null);
          setSelected(null);
          setSelectedRequest(null);
          await loadAll();
          showNotification(t('trace.deleted'), 'success');
        } catch (err) {
          showNotification(getErrorMessage(err), 'error');
        }
      },
    });
  }, [loadAll, selected, showConfirmation, showNotification, t]);

  const statusLabel = (failed: boolean, incomplete: boolean) => {
    if (failed) return t('trace.failed');
    if (incomplete) return t('trace.incomplete');
    return t('trace.complete');
  };

  return (
    <div className={styles.page}>
      <header className={styles.heading}>
        <div>
          <p className={styles.eyebrow}>{t('trace.eyebrow')}</p>
          <h1>
            {activeView === 'monitor'
              ? t('trace.monitor_center')
              : activeView === 'requests'
                ? t('trace.request_logs')
                : t('trace.session_trace')}
          </h1>
          <p className={styles.subtitle}>
            {activeView === 'monitor'
              ? t('trace.trend_hint')
              : activeView === 'requests'
                ? t('trace.request_logs_detail_hint')
                : t('trace.session_trace_hint')}
          </p>
        </div>
        <div className={styles.headerActions}>
          <Select
            value={range}
            options={[
              { value: '24h', label: t('trace.range_24h') },
              { value: '7d', label: t('trace.range_7d') },
              { value: '30d', label: t('trace.range_30d') },
              { value: 'all', label: t('trace.range_all') },
            ]}
            onChange={(value) => {
              setRange(value);
              setRequestPage(1);
              setSessionPage(1);
            }}
            ariaLabel={t('trace.time_range')}
            size="sm"
          />
          <Button variant="secondary" onClick={() => void loadAll()} disabled={loading}>
            <IconRefreshCw size={16} /> {t('common.refresh')}
          </Button>
        </div>
      </header>

      {!enabled ? <div className={styles.notice}>{t('trace.disabled')}</div> : null}
      {error ? <div className={styles.errorBanner}>{error}</div> : null}

      <nav className={styles.viewTabs} aria-label={t('trace.title')}>
        <Link
          to="/traces/monitor"
          role="tab"
          className={activeView === 'monitor' ? styles.activeTab : ''}
          aria-selected={activeView === 'monitor'}
        >
          <IconSidebarDashboard size={17} />
          <span>{t('trace.monitor_center')}</span>
        </Link>
        <Link
          to="/traces/requests"
          role="tab"
          className={activeView === 'requests' ? styles.activeTab : ''}
          aria-selected={activeView === 'requests'}
        >
          <IconScrollText size={17} />
          <span>{t('trace.request_logs')}</span>
          <b>{formatNumber(requestTotal || overview?.turns || 0)}</b>
        </Link>
        <Link
          to="/traces/sessions"
          role="tab"
          className={activeView === 'sessions' ? styles.activeTab : ''}
          aria-selected={activeView === 'sessions'}
        >
          <IconCode size={17} />
          <span>{t('trace.session_trace')}</span>
          <b>{formatNumber(sessionTotal || overview?.sessions || 0)}</b>
        </Link>
      </nav>

      {activeView === 'monitor' ? (
        <section className={styles.monitor} aria-busy={loading}>
          <section className={styles.metricGrid} aria-label={t('trace.monitor_center')}>
            <TraceMetricCard
              label={t('trace.requests')}
              value={formatNumber(overview?.turns ?? 0)}
              icon={<IconScrollText />}
              tone="blue"
            />
            <TraceMetricCard
              label={t('trace.total_tokens')}
              value={formatNumber(overview?.total_tokens ?? 0)}
              icon={<IconBot />}
              tone="violet"
            />
            <TraceMetricCard
              label={t('trace.error_rate')}
              value={formatPercent(health.errorRate)}
              icon={<IconAlertTriangle />}
              tone="amber"
            />
            <TraceMetricCard
              label={t('trace.avg_latency')}
              value={formatMilliseconds(overview?.avg_latency_ms ?? 0)}
              icon={<IconTimer />}
              tone="cyan"
            />
            <TraceMetricCard
              label={t('trace.avg_ttft')}
              value={formatMilliseconds(overview?.avg_ttft_ms ?? 0)}
              icon={<IconSatellite />}
              tone="green"
            />
            <TraceMetricCard
              label={t('trace.cached_share')}
              value={formatPercent(health.cachedShare)}
              icon={<IconNetwork />}
              tone="slate"
            />
          </section>

          <section className={styles.panel}>
            <TracePanelHeading
              icon={<IconSidebarDashboard />}
              title={t('trace.activity_trend')}
              description={t('trace.trend_hint')}
              meta={t(`trace.range_${range}`)}
              tone="blue"
            />
            <TraceTrendChart
              timeline={overview?.timeline ?? []}
              emptyLabel={t('trace.no_requests')}
              requestsLabel={t('trace.requests')}
              failedLabel={t('trace.failed')}
              tokensLabel={t('trace.tokens')}
            />
          </section>

          <div className={styles.insightGrid}>
            <section className={styles.panel}>
              <TracePanelHeading
                icon={<IconModelCluster />}
                title={t('trace.token_breakdown')}
                description={t('trace.token_breakdown_hint')}
                meta={formatNumber(overview?.total_tokens ?? 0)}
                tone="violet"
              />
              <TokenBreakdown overview={overview} />
            </section>

            <section className={styles.panel}>
              <TracePanelHeading
                icon={<IconKey />}
                title={t('trace.rankings')}
                description={t('trace.rankings_hint')}
                tone="green"
                meta={
                  <div className={styles.breakdownTabs} aria-label={t('trace.rankings')}>
                    {(['models', 'providers', 'api_keys', 'sources'] as BreakdownView[]).map(
                      (view) => (
                        <button
                          type="button"
                          key={view}
                          className={breakdownView === view ? styles.activeBreakdown : ''}
                          onClick={() => setBreakdownView(view)}
                        >
                          {t(`trace.${view}`)}
                        </button>
                      )
                    )}
                  </div>
                }
                metaVariant="flush"
              />
              <BreakdownRanking items={rankingItems} />
            </section>
          </div>
        </section>
      ) : activeView === 'requests' ? (
        <section className={styles.logs} aria-busy={loading}>
          <div className={styles.logsToolbar}>
            <div>
              <h2>{t('trace.request_logs')}</h2>
              <p>{t('trace.request_logs_detail_hint')}</p>
            </div>
            <span className={styles.resultCount}>
              {t('trace.request_count', { count: requestTotal })}
            </span>
          </div>

          <TraceRequestFilters
            query={requestQuery}
            model={requestModel}
            provider={requestProvider}
            source={requestSource}
            outcome={requestOutcome}
            models={(overview?.models ?? []).map((item) => item.name).filter(Boolean)}
            providers={(overview?.providers ?? []).map((item) => item.name).filter(Boolean)}
            sources={(overview?.sources ?? []).map((item) => item.name).filter(Boolean)}
            onQueryChange={setRequestQuery}
            onModelChange={(value) => {
              setRequestPage(1);
              setRequestModel(value);
            }}
            onProviderChange={(value) => {
              setRequestPage(1);
              setRequestProvider(value);
            }}
            onSourceChange={(value) => {
              setRequestPage(1);
              setRequestSource(value);
            }}
            onOutcomeChange={(value) => {
              setRequestPage(1);
              setRequestOutcome(value);
            }}
            onClear={() => {
              setRequestQuery('');
              setRequestSearch('');
              setRequestModel('');
              setRequestProvider('');
              setRequestSource('');
              setRequestOutcome('');
              setRequestPage(1);
            }}
          />

          {loading ? <div className={styles.loading}>{t('common.loading')}</div> : null}
          {!loading && requests.length === 0 ? (
            <div className={styles.emptyTable}>
              <EmptyState
                title={t('trace.no_requests')}
                description={t('trace.empty_description')}
              />
            </div>
          ) : null}
          {!loading && requests.length > 0 ? (
            <div className={styles.tableRegion}>
              <Table className={styles.requestsTable}>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('trace.request_id')}</TableHead>
                    <TableHead>{t('trace.time')}</TableHead>
                    <TableHead>{t('trace.provider')}</TableHead>
                    <TableHead>{t('trace.status')}</TableHead>
                    <TableHead alignRight>{t('trace.latency')}</TableHead>
                    <TableHead alignRight>{t('trace.ttft')}</TableHead>
                    <TableHead alignRight>{t('trace.input_cached')}</TableHead>
                    <TableHead alignRight>{t('trace.output_total')}</TableHead>
                    <TableHead>{t('trace.model')}</TableHead>
                    <TableHead>{t('trace.reasoning_effort')}</TableHead>
                    <TableHead>{t('trace.api_key')}</TableHead>
                    <TableHead aria-label={t('trace.open_detail')} />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {requests.map((request) => (
                    <TableRow
                      className={styles.logRow}
                      key={`${request.turn_id}-${request.request_id}`}
                      selected={selectedRequest?.request_id === request.request_id}
                      onClick={() => void openRequest(request)}
                    >
                      <TableCell>
                        <button
                          type="button"
                          className={styles.sessionLink}
                          title={request.request_id}
                          onClick={(event) => {
                            event.stopPropagation();
                            void openRequest(request);
                          }}
                        >
                          <span className={styles.primaryCell}>{request.request_id}</span>
                          <small>{request.session_id}</small>
                        </button>
                      </TableCell>
                      <TableCell className={styles.timeCell}>
                        {formatDate(request.started_at)}
                      </TableCell>
                      <TableCell>
                        <span className={styles.primaryCell} title={request.provider || undefined}>
                          {request.provider || '-'}
                        </span>
                        <small>{request.session_id_source || '-'}</small>
                      </TableCell>
                      <TableCell>
                        <span
                          className={`${styles.status} ${request.failed ? styles.statusFailed : request.incomplete ? styles.statusIncomplete : styles.statusComplete}`}
                        >
                          <i aria-hidden="true" />
                          {statusLabel(request.failed, request.incomplete)}
                        </span>
                        {request.failed && request.failure ? (
                          <small className={styles.historyOnly} title={request.failure}>
                            {request.failure}
                          </small>
                        ) : !hasRequestTrace(request) ? (
                          <small className={styles.historyOnly}>
                            {t('trace.basic_stats_only')}
                          </small>
                        ) : null}
                      </TableCell>
                      <TableCell alignRight className={styles.numberCell}>
                        {formatMilliseconds(request.latency_ms)}
                      </TableCell>
                      <TableCell alignRight className={styles.numberCell}>
                        {formatMilliseconds(request.ttft_ms)}
                      </TableCell>
                      <TableCell alignRight className={`${styles.numberCell} ${styles.metricPair}`}>
                        <span>{formatNumber(request.input_tokens)}</span>
                        <small>/ {formatNumber(request.cached_tokens)}</small>
                        <small className={styles.cacheShare}>
                          {formatPercent(
                            request.cached_share ??
                              cacheShare(request.cached_tokens, request.input_tokens)
                          )}
                        </small>
                      </TableCell>
                      <TableCell alignRight className={`${styles.numberCell} ${styles.metricPair}`}>
                        <span>{formatNumber(request.output_tokens)}</span>
                        <small>/ {formatNumber(request.total_tokens)}</small>
                      </TableCell>
                      <TableCell>
                        <span className={styles.primaryCell} title={request.model || undefined}>
                          {request.model || '-'}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span className={styles.primaryCell}>
                          {request.reasoning_effort || '-'}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span className={styles.sourceCell} title={request.api_key || undefined}>
                          {request.api_key || '-'}
                        </span>
                      </TableCell>
                      <TableCell className={styles.openCell}>
                        <IconEye size={16} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <TracePagination
                page={requestPage}
                pageSize={requestPageSize}
                total={requestTotal}
                onPageChange={setRequestPage}
                onPageSizeChange={(value) => {
                  setRequestPage(1);
                  setRequestPageSize(value);
                }}
              />
            </div>
          ) : null}
        </section>
      ) : (
        <section className={styles.logs} aria-busy={loading}>
          <div className={styles.logsToolbar}>
            <div>
              <h2>{t('trace.session_trace')}</h2>
              <p>{t('trace.session_trace_hint')}</p>
            </div>
            <div className={styles.logSearch}>
              <Input
                aria-label={t('trace.search_sessions')}
                placeholder={t('trace.search_sessions')}
                value={sessionQuery}
                onChange={(event) => setSessionQuery(event.target.value)}
                rightElement={<IconSearch size={16} />}
              />
              <span>{t('trace.session_count', { count: sessionTotal })}</span>
            </div>
          </div>

          {loading ? <div className={styles.loading}>{t('common.loading')}</div> : null}
          {!loading && sessions.length === 0 ? (
            <div className={styles.emptyTable}>
              <EmptyState title={t('trace.empty')} description={t('trace.real_session_empty')} />
            </div>
          ) : null}
          {!loading && sessions.length > 0 ? (
            <div className={styles.tableRegion}>
              <Table className={styles.sessionsTable}>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('trace.session_id')}</TableHead>
                    <TableHead>{t('trace.first_activity')}</TableHead>
                    <TableHead>{t('trace.last_activity')}</TableHead>
                    <TableHead>{t('trace.source')}</TableHead>
                    <TableHead alignRight>{t('trace.requests')}</TableHead>
                    <TableHead alignRight>{t('trace.events')}</TableHead>
                    <TableHead alignRight>{t('trace.duration')}</TableHead>
                    <TableHead>{t('trace.status')}</TableHead>
                    <TableHead alignRight>{t('trace.size')}</TableHead>
                    <TableHead aria-label={t('trace.open_detail')} />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sessions.map((row) => (
                    <TableRow
                      className={styles.logRow}
                      key={row.session_id}
                      selected={selectedID === row.session_id && detailMode === 'session'}
                      onClick={() => void openSession(row.session_id)}
                    >
                      <TableCell>
                        <button
                          type="button"
                          className={styles.sessionLink}
                          title={row.session_id}
                          onClick={(event) => {
                            event.stopPropagation();
                            void openSession(row.session_id);
                          }}
                        >
                          {row.session_id}
                        </button>
                      </TableCell>
                      <TableCell className={styles.timeCell}>{formatDate(row.first_at)}</TableCell>
                      <TableCell className={styles.timeCell}>{formatDate(row.last_at)}</TableCell>
                      <TableCell>
                        <span className={styles.sourceCell}>{row.session_id_source || '-'}</span>
                      </TableCell>
                      <TableCell alignRight className={styles.numberCell}>
                        {formatNumber(row.turn_count)}
                      </TableCell>
                      <TableCell alignRight className={styles.numberCell}>
                        {formatNumber(row.event_count)}
                      </TableCell>
                      <TableCell alignRight className={styles.numberCell}>
                        {formatDuration(row.first_at, row.last_at)}
                      </TableCell>
                      <TableCell>
                        <span
                          className={`${styles.status} ${row.incomplete ? styles.statusIncomplete : styles.statusComplete}`}
                        >
                          <i aria-hidden="true" />
                          {statusLabel(false, row.incomplete)}
                        </span>
                      </TableCell>
                      <TableCell alignRight className={styles.numberCell}>
                        {formatBytes(row.bytes)}
                      </TableCell>
                      <TableCell className={styles.openCell}>
                        <IconEye size={16} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <TracePagination
                page={sessionPage}
                pageSize={sessionPageSize}
                total={sessionTotal}
                onPageChange={setSessionPage}
                onPageSizeChange={(value) => {
                  setSessionPage(1);
                  setSessionPageSize(value);
                }}
              />
            </div>
          ) : null}
        </section>
      )}

      <Sheet
        open={Boolean(selectedID)}
        onClose={() => {
          setSelectedID(null);
          setSelectedRequest(null);
        }}
        size="xl"
        eyebrow={t(detailMode === 'request' ? 'trace.request_detail' : 'trace.session_detail')}
        title={
          <span className={styles.sheetTitle}>
            {detailMode === 'request' ? selectedRequest?.request_id : selectedID}
          </span>
        }
        description={
          selectedRequest && detailMode === 'request'
            ? `${formatDate(selectedRequest.started_at)} - ${formatDate(selectedRequest.last_at)}`
            : selected
              ? `${formatDate(selected.first_at)} - ${formatDate(selected.last_at)}`
              : basicRequestOnly
                ? t('trace.basic_stats_only')
                : t('common.loading')
        }
        footer={
          selected ? (
            <>
              {detailMode === 'request' ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setDetailMode('session');
                    setSelectedRequest(null);
                    setEventQuery('');
                  }}
                >
                  <IconScrollText size={15} /> {t('trace.view_session_trace')}
                </Button>
              ) : (
                <Button variant="danger" size="sm" onClick={remove}>
                  <IconTrash2 size={15} /> {t('common.delete')}
                </Button>
              )}
              <Button variant="secondary" size="sm" onClick={() => void download()}>
                <IconDownload size={15} /> {t('trace.export')}
              </Button>
            </>
          ) : null
        }
      >
        {detailLoading ? (
          <div className={styles.detailLoading}>{t('common.loading')}</div>
        ) : !selected && !basicRequestOnly ? (
          <div className={styles.detailLoading}>{t('trace.detail_unavailable')}</div>
        ) : (
          <div className={styles.sheetBody}>
            {detailMode === 'request' && selectedRequest ? (
              <section className={styles.requestSummary} aria-label={t('trace.request_summary')}>
                <div>
                  <span>{t('trace.request_id')}</span>
                  <strong title={selectedRequest.request_id}>{selectedRequest.request_id}</strong>
                </div>
                <div>
                  <span>{t('trace.session_id')}</span>
                  <strong title={selectedRequest.session_id}>{selectedRequest.session_id}</strong>
                </div>
                <div>
                  <span>{t('trace.trace_id')}</span>
                  <strong title={selectedRequest.trace_id}>
                    {selectedRequest.trace_id || '-'}
                  </strong>
                </div>
                <div>
                  <span>{t('trace.provider')}</span>
                  <strong>{selectedRequest.provider || '-'}</strong>
                </div>
                <div>
                  <span>{t('trace.model')}</span>
                  <strong title={selectedRequest.model}>{selectedRequest.model || '-'}</strong>
                </div>
                <div>
                  <span>{t('trace.reasoning_effort')}</span>
                  <strong>{selectedRequest.reasoning_effort || '-'}</strong>
                </div>
                <div>
                  <span>{t('trace.api_key')}</span>
                  <strong title={selectedRequest.api_key}>{selectedRequest.api_key || '-'}</strong>
                </div>
                <div>
                  <span>{t('trace.status')}</span>
                  <strong
                    className={
                      selectedRequest.failed
                        ? styles.failedText
                        : selectedRequest.incomplete
                          ? styles.warningText
                          : styles.successText
                    }
                  >
                    {statusLabel(selectedRequest.failed, selectedRequest.incomplete)}
                  </strong>
                </div>
                {selectedRequest.failure ? (
                  <div>
                    <span>{t('trace.failure_reason')}</span>
                    <strong className={styles.failedText} title={selectedRequest.failure}>
                      {selectedRequest.failure}
                    </strong>
                  </div>
                ) : null}
                <div>
                  <span>{t('trace.latency')}</span>
                  <strong>{formatMilliseconds(selectedRequest.latency_ms)}</strong>
                </div>
                <div>
                  <span>{t('trace.ttft')}</span>
                  <strong>{formatMilliseconds(selectedRequest.ttft_ms)}</strong>
                </div>
              </section>
            ) : selected ? (
              <section className={styles.sessionSummary} aria-label={t('trace.session_summary')}>
                <div>
                  <span>{t('trace.status')}</span>
                  <strong
                    className={
                      sessionFailed
                        ? styles.failedText
                        : selected.incomplete
                          ? styles.warningText
                          : styles.successText
                    }
                  >
                    {statusLabel(sessionFailed, selected.incomplete)}
                  </strong>
                </div>
                <div>
                  <span>{t('trace.source')}</span>
                  <strong>{selected.session_id_source || '-'}</strong>
                </div>
                <div>
                  <span>{t('trace.requests')}</span>
                  <strong>{formatNumber(selected.turn_count)}</strong>
                </div>
                <div>
                  <span>{t('trace.events')}</span>
                  <strong>{formatNumber(selected.event_count)}</strong>
                </div>
                <div>
                  <span>{t('trace.size')}</span>
                  <strong>{formatBytes(selected.bytes)}</strong>
                </div>
              </section>
            ) : null}

            <section className={styles.usageBand} aria-label={t('trace.token_breakdown')}>
              {[
                [t('trace.input_tokens'), usage.input],
                [t('trace.output_tokens'), usage.output],
                [t('trace.reasoning_tokens'), usage.reasoning],
                [t('trace.cached_tokens'), usage.cached],
                [t('trace.total_tokens'), usage.total],
                [
                  t('trace.cache_share'),
                  formatPercent(
                    detailMode === 'request' && selectedRequest
                      ? (selectedRequest.cached_share ??
                          cacheShare(selectedRequest.cached_tokens, selectedRequest.input_tokens))
                      : cacheShare(usage.cached, usage.input)
                  ),
                ],
              ].map(([label, value]) => (
                <div key={String(label)}>
                  <span>{label}</span>
                  <strong>
                    {typeof value === 'string' ? value : formatNumber(Number(value))}
                  </strong>
                </div>
              ))}
            </section>

            {basicRequestOnly ? (
              <section className={styles.basicTraceNotice}>
                <span className={styles.basicTraceIcon} aria-hidden="true">
                  <IconScrollText size={18} />
                </span>
                <div>
                  <h3>{t('trace.basic_stats_only')}</h3>
                  <p>{t('trace.trace_not_migrated')}</p>
                </div>
              </section>
            ) : selected ? (
              <section className={styles.eventsSection}>
                <div className={styles.eventsHeader}>
                  <div>
                    <h3>
                      {t(detailMode === 'request' ? 'trace.request_trace' : 'trace.timeline')}
                    </h3>
                    <p>
                      {formatNumber(filteredEvents.length)} / {formatNumber(requestEvents.length)}{' '}
                      {t('trace.events')}
                    </p>
                  </div>
                  <div className={styles.eventSearch}>
                    <Input
                      aria-label={t('trace.filter_events')}
                      placeholder={t('trace.event_search_placeholder')}
                      value={eventQuery}
                      onChange={(event) => setEventQuery(event.target.value)}
                      rightElement={<IconSearch size={15} />}
                    />
                  </div>
                </div>

                <div className={styles.timeline}>
                  {filteredEvents.map((event) => (
                    <article className={styles.event} key={event.event_id}>
                      <div className={`${styles.marker} ${eventTone(event.event)}`} />
                      <div className={styles.eventBody}>
                        <div className={styles.eventHeader}>
                          <div>
                            <strong>{event.event}</strong>
                            <span>{formatDate(event.timestamp)}</span>
                          </div>
                          <span className={styles.sequence}>#{event.sequence}</span>
                        </div>
                        <details>
                          <summary>
                            <IconCode size={14} /> {t('trace.view_json')}
                          </summary>
                          <pre>{payloadText(event)}</pre>
                        </details>
                      </div>
                    </article>
                  ))}
                  {filteredEvents.length === 0 ? (
                    <div className={styles.noEvents}>{t('trace.no_matching_events')}</div>
                  ) : null}
                </div>
              </section>
            ) : null}
          </div>
        )}
      </Sheet>
    </div>
  );
}
