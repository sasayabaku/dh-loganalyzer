import { ChevronDownIcon, ChevronRightIcon } from './icons';
import styles from './DayGroupHeader.module.css';

interface DayGroupHeaderProps {
  /** 今日 / 昨日 / 今週 / それ以前 */
  label: string;
  /** 12月9日（水） */
  dateLabel: string;
  count: number;
  open: boolean;
  /** 開閉するグループ本体の id（aria-controls 用） */
  controls: string;
  onToggle: () => void;
}

/** 日付グループの見出し（クリックで開閉） */
export function DayGroupHeader({ label, dateLabel, count, open, controls, onToggle }: DayGroupHeaderProps) {
  return (
    <button type="button" className={styles.header} aria-expanded={open} aria-controls={controls} onClick={onToggle}>
      {open ? <ChevronDownIcon size={14} /> : <ChevronRightIcon size={14} strokeWidth={2.4} />}
      <span>{label}</span>
      <span className={styles.date}>{dateLabel}</span>
      <span className={styles.count}>{count}</span>
    </button>
  );
}
