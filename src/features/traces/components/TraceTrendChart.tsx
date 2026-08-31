import { useMemo, useState } from 'react';
import type { TraceTimelineBucket } from '@/services/api';
import { compactTimeline } from '../traceViewModel';
import styles from './TraceTrendChart.module.scss';

interface TraceTrendChartProps {
  timeline: TraceTimelineBucket[];
  emptyLabel: string;
  requestsLabel: string;
  failedLabel: string;
  tokensLabel: string;
}

const formatBucketTime = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export function TraceTrendChart({
  timeline,
  emptyLabel,
  requestsLabel,
  failedLabel,
  tokensLabel,
}: TraceTrendChartProps) {
  const buckets = useMemo(() => compactTimeline(timeline), [timeline]);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const maxTurns = Math.max(1, ...buckets.map((bucket) => bucket.turns));
  const maxTokens = Math.max(1, ...buckets.map((bucket) => bucket.total_tokens));
  const tokenPoints = buckets
    .map((bucket, index) => {
      const x = buckets.length <= 1 ? 50 : (index / (buckets.length - 1)) * 100;
      const y = 94 - (bucket.total_tokens / maxTokens) * 82;
      return `${x},${y}`;
    })
    .join(' ');
  const active = activeIndex === null ? null : buckets[activeIndex];

  if (buckets.length === 0) {
    return <div className={styles.empty}>{emptyLabel}</div>;
  }

  return (
    <div className={styles.chart} onMouseLeave={() => setActiveIndex(null)}>
      <div className={styles.legend} aria-hidden="true">
        <span>
          <i className={styles.requestSwatch} />
          {requestsLabel}
        </span>
        <span>
          <i className={styles.failureSwatch} />
          {failedLabel}
        </span>
        <span>
          <i className={styles.tokenSwatch} />
          {tokensLabel}
        </span>
      </div>

      <div className={styles.plot}>
        <div className={styles.grid} aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        <svg
          className={styles.tokenLine}
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <polyline points={tokenPoints} vectorEffect="non-scaling-stroke" />
        </svg>
        <div
          className={styles.columns}
          style={{ gridTemplateColumns: `repeat(${buckets.length}, minmax(4px, 1fr))` }}
        >
          {buckets.map((bucket, index) => {
            const failureHeight = (bucket.failed / maxTurns) * 86;
            const successHeight = ((bucket.turns - bucket.failed) / maxTurns) * 86;
            return (
              <button
                key={`${bucket.at}-${index}`}
                type="button"
                className={`${styles.column} ${activeIndex === index ? styles.active : ''}`}
                aria-label={`${formatBucketTime(bucket.at)}, ${requestsLabel} ${bucket.turns}, ${failedLabel} ${bucket.failed}, ${tokensLabel} ${bucket.total_tokens}`}
                onMouseEnter={() => setActiveIndex(index)}
                onFocus={() => setActiveIndex(index)}
                onClick={() => setActiveIndex((current) => (current === index ? null : index))}
              >
                <span className={styles.bar}>
                  {bucket.failed > 0 ? (
                    <i className={styles.failureBar} style={{ height: `${failureHeight}%` }} />
                  ) : null}
                  {bucket.turns - bucket.failed > 0 ? (
                    <i className={styles.requestBar} style={{ height: `${successHeight}%` }} />
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>

        {active && activeIndex !== null ? (
          <div
            className={styles.tooltip}
            style={{
              left: `${((activeIndex + 0.5) / buckets.length) * 100}%`,
              transform:
                activeIndex < buckets.length * 0.18
                  ? 'translateX(-8%)'
                  : activeIndex > buckets.length * 0.82
                    ? 'translateX(-92%)'
                    : 'translateX(-50%)',
            }}
            role="status"
          >
            <strong>{formatBucketTime(active.at)}</strong>
            <span>
              {requestsLabel}
              <b>{active.turns.toLocaleString()}</b>
            </span>
            <span>
              {failedLabel}
              <b>{active.failed.toLocaleString()}</b>
            </span>
            <span>
              {tokensLabel}
              <b>{active.total_tokens.toLocaleString()}</b>
            </span>
          </div>
        ) : null}
      </div>

      <div className={styles.axis} aria-hidden="true">
        <span>{formatBucketTime(buckets[0].at)}</span>
        {buckets.length > 2 ? (
          <span>{formatBucketTime(buckets[Math.floor(buckets.length / 2)].at)}</span>
        ) : null}
        {buckets.length > 1 ? (
          <span>{formatBucketTime(buckets[buckets.length - 1].at)}</span>
        ) : null}
      </div>
    </div>
  );
}
