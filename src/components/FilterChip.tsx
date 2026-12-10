import styles from './FilterChip.module.css';

interface FilterChipProps {
  label: string;
  count: number;
  pressed: boolean;
  onClick: () => void;
}

/** 一覧ツールバーの絞り込みチップ（トグルボタン） */
export function FilterChip({ label, count, pressed, onClick }: FilterChipProps) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={pressed ? `${styles.chip} ${styles.active}` : styles.chip}
      onClick={onClick}
    >
      {label}
      <span className={styles.count}>{count}</span>
    </button>
  );
}
