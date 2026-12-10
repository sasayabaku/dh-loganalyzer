import { PanelIcon } from '../../components/icons';
import { SESSION_FILTERS, type SessionFilterKey } from '../../lib/sessionStats';
import styles from './SessionToolbar.module.css';

interface SessionToolbarProps {
  active: SessionFilterKey;
  counts: Record<SessionFilterKey, number>;
  onChange: (key: SessionFilterKey) => void;
  /** 詳細パネルが開いているか */
  detailOpen: boolean;
  /** 詳細パネルの id（aria-controls 用） */
  detailPanelId: string;
  onToggleDetail: () => void;
}

export function SessionToolbar({
  active,
  counts,
  onChange,
  detailOpen,
  detailPanelId,
  onToggleDetail,
}: SessionToolbarProps) {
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
      <button
        type="button"
        className={detailOpen ? `${styles.detailLink} ${styles.detailLinkActive}` : styles.detailLink}
        aria-expanded={detailOpen}
        aria-controls={detailPanelId}
        onClick={onToggleDetail}
      >
        <PanelIcon />
        詳細パネル
      </button>
    </div>
  );
}
