import type { ReactNode } from 'react';
import styles from './TracePanelHeading.module.scss';

type TracePanelTone = 'blue' | 'green' | 'amber' | 'violet';
type TracePanelMetaVariant = 'default' | 'flush';

interface TracePanelHeadingProps {
  icon: ReactNode;
  title: string;
  description?: string;
  meta?: ReactNode;
  tone?: TracePanelTone;
  metaVariant?: TracePanelMetaVariant;
}

export function TracePanelHeading({
  icon,
  title,
  description,
  meta,
  tone = 'blue',
  metaVariant = 'default',
}: TracePanelHeadingProps) {
  return (
    <div className={styles.heading}>
      <div className={styles.identity}>
        <span className={`${styles.icon} ${styles[tone]}`} aria-hidden="true">
          {icon}
        </span>
        <div>
          <h2>{title}</h2>
          {description ? <p>{description}</p> : null}
        </div>
      </div>
      {meta ? <div className={`${styles.meta} ${styles[metaVariant]}`}>{meta}</div> : null}
    </div>
  );
}
