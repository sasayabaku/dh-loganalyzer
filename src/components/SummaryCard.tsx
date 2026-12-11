import styles from './SummaryCard.module.css';

interface SummaryCardProps {
  label: string;
  value: string | number;
  note: string;
  tone?: 'default' | 'warning';
}

/** KPI カード 1 枚（ラベル・大きな値・補足） */
export function SummaryCard({ label, value, note, tone = 'default' }: SummaryCardProps) {
  return (
    <div className={styles.card}>
      <span className={styles.label}>{label}</span>
      <span className={tone === 'warning' ? `${styles.value} ${styles.warning}` : styles.value}>{value}</span>
      <span className={styles.note}>{note}</span>
    </div>
  );
}
