import type { EndReason } from '../../types/session';
import styles from './EndReasonBadge.module.css';

const LABELS: Record<EndReason, string> = {
  closed: '正常終了',
  idle_timeout: 'アイドル終了',
};

export function EndReasonBadge({ reason }: { reason: EndReason }) {
  return <span className={`${styles.badge} ${styles[reason]}`}>{LABELS[reason]}</span>;
}
