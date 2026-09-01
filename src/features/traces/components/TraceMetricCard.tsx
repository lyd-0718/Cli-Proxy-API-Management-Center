import type { ReactNode } from 'react';
import styles from './TraceMetricCard.module.scss';

export type TraceMetricTone = 'blue' | 'green' | 'amber' | 'violet' | 'cyan' | 'slate';

interface TraceMetricCardProps {
  label: string;
  value: string;
  icon: ReactNode;
  tone?: TraceMetricTone;
  detail?: string;
}

export function TraceMetricCard({
  label,
  value,
  icon,
  tone = 'blue',
  detail,
}: TraceMetricCardProps) {
  return (
    <article className={styles.card}>
      <span className={`${styles.icon} ${styles[tone]}`} aria-hidden="true">
        {icon}
      </span>
      <div className={styles.content}>
        <span className={styles.label}>{label}</span>
        <strong className={styles.value}>{value}</strong>
        {detail ? <span className={styles.detail}>{detail}</span> : null}
      </div>
    </article>
  );
}
