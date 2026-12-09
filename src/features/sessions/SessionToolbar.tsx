import { PanelIcon } from '../../components/icons';
import { SESSION_FILTERS, type SessionFilterKey } from '../../lib/sessionStats';
import styles from './SessionToolbar.module.css';

interface SessionToolbarProps {
  active: SessionFilterKey;
  counts: Record<SessionFilterKey, number>;
  onChange: (key: SessionFilterKey) => void;
  detailHref: string;
}

export function SessionToolbar({ active, counts, onChange, detailHref }: SessionToolbarProps) {
  return (
    <div className={styles.toolbar}>
      {SESSION_FILTERS.map(({ key, label }) => {
        const pressed = key === active;
        return (
          <button
            key={key}
            type="button"
            aria-pressed={pressed}
            className={pressed ? `${styles.chip} ${styles.chipActive}` : styles.chip}
            onClick={() => onChange(key)}
          >
            {label}
            <span className={styles.chipCount}>{counts[key]}</span>
          </button>
        );
      })}
      <span className={styles.hint}>行をクリックで会話を表示</span>
      <a href={detailHref} className={styles.detailLink}>
        <PanelIcon />
        詳細パネル
      </a>
    </div>
  );
}
