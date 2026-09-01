import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { IconSearch, IconX } from '@/components/ui/icons';
import styles from './TraceRequestFilters.module.scss';

interface TraceRequestFiltersProps {
  query: string;
  model: string;
  provider: string;
  source: string;
  outcome: string;
  models: string[];
  providers: string[];
  sources: string[];
  onQueryChange: (value: string) => void;
  onModelChange: (value: string) => void;
  onProviderChange: (value: string) => void;
  onSourceChange: (value: string) => void;
  onOutcomeChange: (value: string) => void;
  onClear: () => void;
}

const optionList = (allLabel: string, values: string[]) => [
  { value: '', label: allLabel },
  ...values.map((value) => ({ value, label: value })),
];

export function TraceRequestFilters({
  query,
  model,
  provider,
  source,
  outcome,
  models,
  providers,
  sources,
  onQueryChange,
  onModelChange,
  onProviderChange,
  onSourceChange,
  onOutcomeChange,
  onClear,
}: TraceRequestFiltersProps) {
  const { t } = useTranslation();
  const hasFilters = Boolean(query || model || provider || source || outcome);

  return (
    <div className={styles.filters}>
      <div className={styles.search}>
        <Input
          aria-label={t('trace.search_requests')}
          placeholder={t('trace.search_requests')}
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          rightElement={<IconSearch size={15} />}
        />
      </div>
      <div className={styles.select}>
        <Select
          value={model}
          options={optionList(t('trace.all_models'), models)}
          onChange={onModelChange}
          ariaLabel={t('trace.filter_model')}
          size="sm"
        />
      </div>
      <div className={styles.select}>
        <Select
          value={provider}
          options={optionList(t('trace.all_providers'), providers)}
          onChange={onProviderChange}
          ariaLabel={t('trace.provider')}
          size="sm"
        />
      </div>
      <div className={styles.select}>
        <Select
          value={source}
          options={optionList(t('trace.all_sources'), sources)}
          onChange={onSourceChange}
          ariaLabel={t('trace.filter_source')}
          size="sm"
        />
      </div>
      <div className={styles.select}>
        <Select
          value={outcome}
          options={[
            { value: '', label: t('trace.all_statuses') },
            { value: 'complete', label: t('trace.complete') },
            { value: 'failed', label: t('trace.failed') },
            { value: 'incomplete', label: t('trace.incomplete') },
          ]}
          onChange={onOutcomeChange}
          ariaLabel={t('trace.status')}
          size="sm"
        />
      </div>
      <Button
        variant="ghost"
        size="sm"
        className={styles.clear}
        disabled={!hasFilters}
        onClick={onClear}
        aria-label={t('trace.clear_filters')}
      >
        <IconX size={15} /> {t('trace.clear_filters')}
      </Button>
    </div>
  );
}
