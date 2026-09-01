import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/Table';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import {
  IconCopy,
  IconEye,
  IconEyeOff,
  IconPencil,
  IconPlus,
  IconRefreshCw,
  IconSearch,
  IconTrash2,
} from '@/components/ui/icons';
import { useHeaderRefresh } from '@/hooks/useHeaderRefresh';
import { useAuthStore, useNotificationStore } from '@/stores';
import {
  clientApiKeysApi,
  displayClientApiKey,
  type ClientApiKey,
} from '@/services/api/clientApiKeys';
import { copyToClipboard } from '@/utils/clipboard';
import { getErrorMessage } from '@/utils/helpers';
import styles from './ClientApiKeysPage.module.scss';

interface KeyForm {
  name: string;
  key: string;
  concurrency: string;
  expiresAt: string;
}

const emptyForm = (): KeyForm => ({
  name: '',
  key: '',
  concurrency: '0',
  expiresAt: '',
});

const formatDate = (value?: string) => {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
};

const formatNumber = (value: number) => (Number.isFinite(value) ? value.toLocaleString() : '0');

const toDatetimeLocal = (value?: string) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const isExpired = (value?: string) => {
  if (!value) return false;
  const date = new Date(value);
  return !Number.isNaN(date.getTime()) && date.getTime() < Date.now();
};

export function ClientApiKeysPage() {
  const { t } = useTranslation();
  const connectionStatus = useAuthStore((state) => state.connectionStatus);
  const showNotification = useNotificationStore((state) => state.showNotification);
  const showConfirmation = useNotificationStore((state) => state.showConfirmation);
  const [keys, setKeys] = useState<ClientApiKey[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [modalOpen, setModalOpen] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [form, setForm] = useState<KeyForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [createdRaw, setCreatedRaw] = useState('');

  const load = useCallback(async () => {
    if (connectionStatus !== 'connected') {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await clientApiKeysApi.list();
      setKeys(data.keys ?? []);
    } catch (error) {
      showNotification(getErrorMessage(error), 'error');
    } finally {
      setLoading(false);
    }
  }, [connectionStatus, showNotification]);

  useEffect(() => {
    void load();
  }, [load]);

  useHeaderRefresh(load);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return keys;
    return keys.filter((item) =>
      `${item.name} ${item.key} ${item.masked_key ?? ''} ${item.status}`.toLowerCase().includes(needle)
    );
  }, [keys, query]);

  const summary = useMemo(() => {
    return keys.reduce(
      (acc, item) => {
        acc.total += 1;
        if (item.status === 'active') acc.active += 1;
        acc.inFlight += item.in_flight || 0;
        return acc;
      },
      { total: 0, active: 0, inFlight: 0 }
    );
  }, [keys]);

  const openCreate = () => {
    setEditingKey(null);
    setForm(emptyForm());
    setCreatedRaw('');
    setModalOpen(true);
  };

  const openEdit = (item: ClientApiKey) => {
    setEditingKey(item.key);
    setForm({
      name: item.name,
      key: item.key,
      concurrency: String(item.concurrency ?? 0),
      expiresAt: toDatetimeLocal(item.expires_at),
    });
    setCreatedRaw('');
    setModalOpen(true);
  };

  const save = async () => {
    const name = form.name.trim();
    if (!name) {
      showNotification(t('client_keys.name_required'), 'error');
      return;
    }
    const concurrency = Number(form.concurrency || 0);
    if (!Number.isFinite(concurrency) || concurrency < 0) {
      showNotification(t('client_keys.concurrency_invalid'), 'error');
      return;
    }
    setSaving(true);
    try {
      if (editingKey) {
        await clientApiKeysApi.update({
          key: editingKey,
          name,
          concurrency,
          expires_at: form.expiresAt ? new Date(form.expiresAt).toISOString() : '',
        });
        showNotification(t('client_keys.updated'), 'success');
        setModalOpen(false);
        await load();
      } else {
        const created = await clientApiKeysApi.create({
          name,
          key: form.key.trim() || undefined,
          concurrency,
          expires_at: form.expiresAt ? new Date(form.expiresAt).toISOString() : undefined,
        });
        setCreatedRaw(created.key.raw_key || created.key.key || '');
        showNotification(t('client_keys.created'), 'success');
        await load();
      }
    } catch (error) {
      showNotification(getErrorMessage(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleDisabled = async (item: ClientApiKey, disabled: boolean) => {
    try {
      await clientApiKeysApi.update({ key: item.key, disabled });
      await load();
    } catch (error) {
      showNotification(getErrorMessage(error), 'error');
    }
  };

  const remove = (item: ClientApiKey) => {
    showConfirmation({
      title: t('client_keys.delete_title'),
      message: t('client_keys.delete_message', { name: item.name || item.key }),
      variant: 'danger',
      onConfirm: async () => {
        await clientApiKeysApi.remove(item.key);
        showNotification(t('client_keys.deleted'), 'success');
        await load();
      },
    });
  };

  const resetUsage = (item: ClientApiKey) => {
    showConfirmation({
      title: t('client_keys.reset_usage_title'),
      message: t('client_keys.reset_usage_message', { name: item.name || item.key }),
      onConfirm: async () => {
        await clientApiKeysApi.update({ key: item.key, reset_usage: true });
        showNotification(t('client_keys.reset_usage_done'), 'success');
        await load();
      },
    });
  };

  const copyKey = async (value: string) => {
    const ok = await copyToClipboard(value);
    showNotification(ok ? t('client_keys.copied') : t('client_keys.copy_failed'), ok ? 'success' : 'error');
  };

  const statusLabel = (status: string) => {
    if (status === 'disabled') return t('client_keys.status_disabled');
    if (status === 'expired') return t('client_keys.status_expired');
    return t('client_keys.status_active');
  };

  return (
    <div className={styles.page}>
      <header className={styles.heading}>
        <div>
          <p className={styles.eyebrow}>{t('client_keys.eyebrow')}</p>
          <h1>{t('client_keys.title')}</h1>
          <p className={styles.subtitle}>{t('client_keys.subtitle')}</p>
        </div>
        <div className={styles.headerActions}>
          <Button variant="secondary" size="sm" onClick={() => void load()}>
            <IconRefreshCw size={15} /> {t('common.refresh')}
          </Button>
          <Button size="sm" onClick={openCreate}>
            <IconPlus size={15} /> {t('client_keys.create')}
          </Button>
        </div>
      </header>

      <div className={styles.summary}>
        <div className={styles.summaryCard}>
          <span className={styles.summaryLabel}>{t('client_keys.stat_total')}</span>
          <strong className={styles.summaryValue}>{formatNumber(summary.total)}</strong>
        </div>
        <div className={styles.summaryCard}>
          <span className={styles.summaryLabel}>{t('client_keys.stat_active')}</span>
          <strong className={styles.summaryValue}>{formatNumber(summary.active)}</strong>
        </div>
        <div className={styles.summaryCard}>
          <span className={styles.summaryLabel}>{t('client_keys.stat_inflight')}</span>
          <strong className={styles.summaryValue}>{formatNumber(summary.inFlight)}</strong>
        </div>
      </div>

      <div className={styles.toolbar}>
        <Input
          aria-label={t('client_keys.search')}
          placeholder={t('client_keys.search')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          rightElement={<IconSearch size={15} />}
        />
      </div>

      {loading ? <div className={styles.loading}>{t('common.loading')}</div> : null}
      {!loading && filtered.length === 0 ? (
        <EmptyState
          title={t('client_keys.empty')}
          description={t('client_keys.empty_description')}
          action={
            <Button size="sm" onClick={openCreate}>
              <IconPlus size={15} /> {t('client_keys.create')}
            </Button>
          }
        />
      ) : null}
      {!loading && filtered.length > 0 ? (
        <Table className={styles.table}>
          <TableHeader>
            <TableRow>
              <TableHead>{t('client_keys.name')}</TableHead>
              <TableHead>{t('client_keys.key')}</TableHead>
              <TableHead>{t('client_keys.concurrency')}</TableHead>
              <TableHead>{t('client_keys.usage')}</TableHead>
              <TableHead>{t('client_keys.expires')}</TableHead>
              <TableHead>{t('client_keys.status')}</TableHead>
              <TableHead>{t('client_keys.actions')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((item) => {
              const shown = displayClientApiKey(item, Boolean(revealed[item.key]));
              const expired = isExpired(item.expires_at);
              return (
                <TableRow key={item.key}>
                  <TableCell>
                    <div className={styles.primary}>
                      <span className={styles.primaryName}>{item.name || t('client_keys.unnamed')}</span>
                      {item.created_at ? <small>{formatDate(item.created_at)}</small> : null}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className={styles.keyCell}>
                      <code title={shown}>{shown}</code>
                      <button
                        type="button"
                        className={styles.iconButton}
                        onClick={() =>
                          setRevealed((current) => ({
                            ...current,
                            [item.key]: !current[item.key],
                          }))
                        }
                        aria-label={t('client_keys.reveal')}
                      >
                        {revealed[item.key] ? <IconEyeOff size={14} /> : <IconEye size={14} />}
                      </button>
                      <button
                        type="button"
                        className={styles.iconButton}
                        onClick={() => void copyKey(item.key)}
                        aria-label={t('client_keys.copy')}
                      >
                        <IconCopy size={14} />
                      </button>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className={styles.concurrency}>
                      <span
                        className={`${styles.concurrencyNow} ${item.in_flight > 0 ? styles.concurrencyLive : ''}`}
                      >
                        {item.in_flight}
                      </span>
                      <span className={styles.muted}>
                        / {item.concurrency > 0 ? item.concurrency : t('client_keys.unlimited')}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className={styles.usage}>
                      <div className={styles.pills}>
                        <span className={`${styles.pill} ${styles.pillSuccess}`}>
                          {t('client_keys.usage_success')} {formatNumber(item.success)}
                        </span>
                        <span className={`${styles.pill} ${styles.pillFailure}`}>
                          {t('client_keys.usage_failed')} {formatNumber(item.failed)}
                        </span>
                      </div>
                      <span className={styles.muted}>
                        {t('client_keys.usage_tokens')} {formatNumber(item.input_tokens)} →{' '}
                        {formatNumber(item.output_tokens)}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>
                    {item.expires_at ? (
                      <span className={expired ? styles.expired : undefined}>{formatDate(item.expires_at)}</span>
                    ) : (
                      <span className={styles.muted}>{t('client_keys.never')}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <span className={`${styles.status} ${styles[`status-${item.status}`] || ''}`}>
                      {statusLabel(item.status)}
                    </span>
                  </TableCell>
                  <TableCell>
                    <div className={styles.rowActions}>
                      <ToggleSwitch
                        checked={!item.disabled && item.status !== 'expired'}
                        disabled={item.status === 'expired'}
                        onChange={(checked) => void toggleDisabled(item, !checked)}
                        ariaLabel={t('client_keys.status')}
                      />
                      <button
                        type="button"
                        className={styles.iconButton}
                        onClick={() => resetUsage(item)}
                        aria-label={t('client_keys.reset_usage')}
                        title={t('client_keys.reset_usage')}
                      >
                        <IconRefreshCw size={14} />
                      </button>
                      <button
                        type="button"
                        className={styles.iconButton}
                        onClick={() => openEdit(item)}
                        aria-label={t('common.edit')}
                      >
                        <IconPencil size={14} />
                      </button>
                      <button
                        type="button"
                        className={styles.iconButton}
                        onClick={() => remove(item)}
                        aria-label={t('common.delete')}
                      >
                        <IconTrash2 size={14} />
                      </button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      ) : null}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingKey ? t('client_keys.edit_title') : t('client_keys.create_title')}
        footer={
          createdRaw ? (
            <Button onClick={() => setModalOpen(false)}>{t('common.close')}</Button>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setModalOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button loading={saving} onClick={() => void save()}>
                {t('common.save')}
              </Button>
            </>
          )
        }
      >
        {createdRaw ? (
          <div className={styles.created}>
            <p>{t('client_keys.created_hint')}</p>
            <div className={styles.createdKey}>
              <code>{createdRaw}</code>
              <Button size="sm" variant="secondary" onClick={() => void copyKey(createdRaw)}>
                <IconCopy size={14} /> {t('client_keys.copy')}
              </Button>
            </div>
          </div>
        ) : (
          <div className={styles.form}>
            <Input
              label={t('client_keys.name')}
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
            {editingKey ? null : (
              <Input
                label={t('client_keys.custom_key')}
                value={form.key}
                placeholder={t('client_keys.custom_key_hint')}
                hint={t('client_keys.custom_key_hint')}
                onChange={(event) => setForm({ ...form, key: event.target.value })}
              />
            )}
            <Input
              label={t('client_keys.concurrency_limit')}
              type="number"
              min={0}
              value={form.concurrency}
              hint={t('client_keys.concurrency_hint')}
              onChange={(event) => setForm({ ...form, concurrency: event.target.value })}
            />
            <Input
              label={t('client_keys.expires')}
              type="datetime-local"
              value={form.expiresAt}
              hint={t('client_keys.expires_hint')}
              onChange={(event) => setForm({ ...form, expiresAt: event.target.value })}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
