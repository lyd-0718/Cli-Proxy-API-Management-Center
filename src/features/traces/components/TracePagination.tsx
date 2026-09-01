import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Select } from '@/components/ui/Select';
import { IconChevronLeft } from '@/components/ui/icons';
import styles from './TracePagination.module.scss';

interface TracePaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
}

export function TracePagination({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
}: TracePaginationProps) {
  const { t } = useTranslation();
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);

  const pages = useMemo(() => {
    if (totalPages <= 7) return Array.from({ length: totalPages }, (_, index) => index + 1);
    const values: Array<number | 'ellipsis'> = [1];
    const start = Math.max(2, page - 1);
    const end = Math.min(totalPages - 1, page + 1);
    if (start > 2) values.push('ellipsis');
    for (let value = start; value <= end; value += 1) values.push(value);
    if (end < totalPages - 1) values.push('ellipsis');
    values.push(totalPages);
    return values;
  }, [page, totalPages]);

  return (
    <footer className={styles.pagination} aria-label={t('trace.pagination')}>
      <div className={styles.summary}>
        <span>{t('trace.pagination_summary', { first, last, total })}</span>
        <label>
          <span>{t('trace.page_size')}</span>
          <Select
            value={String(pageSize)}
            options={[20, 50, 100].map((value) => ({
              value: String(value),
              label: String(value),
            }))}
            onChange={(value) => onPageSizeChange(Number(value))}
            ariaLabel={t('trace.page_size')}
            size="sm"
          />
        </label>
      </div>

      <nav className={styles.pages} aria-label={t('trace.pagination')}>
        <button
          type="button"
          className={styles.arrow}
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label={t('trace.previous_page')}
        >
          <IconChevronLeft size={16} />
        </button>
        {pages.map((value, index) =>
          value === 'ellipsis' ? (
            <span className={styles.ellipsis} key={`ellipsis-${index}`} aria-hidden="true">
              ...
            </span>
          ) : (
            <button
              type="button"
              className={value === page ? styles.current : undefined}
              key={value}
              aria-current={value === page ? 'page' : undefined}
              aria-label={t('trace.go_to_page', { page: value })}
              onClick={() => onPageChange(value)}
            >
              {value}
            </button>
          )
        )}
        <button
          type="button"
          className={`${styles.arrow} ${styles.next}`}
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          aria-label={t('trace.next_page')}
        >
          <IconChevronLeft size={16} />
        </button>
      </nav>
    </footer>
  );
}
