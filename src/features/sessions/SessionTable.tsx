import { ChevronDownIcon, ChevronRightIcon } from '../../components/icons';
import { formatClock, formatDuration } from '../../lib/format';
import type { SessionGroup } from '../../lib/sessionStats';
import type { SessionSummary } from '../../types/session';
import { EndReasonBadge } from './EndReasonBadge';
import styles from './SessionTable.module.css';

interface SessionTableProps {
  groups: SessionGroup[];
  collapsed: ReadonlySet<string>;
  onToggleGroup: (key: string) => void;
  /** 選択中（詳細パネルに表示中）のセッションID */
  selectedId?: string;
  onSelect: (id: string) => void;
}

const UNANSWERED_HEADER_TITLE = 'ログの判定フラグがあればそれを使用し、無い場合は本文から推定';

export function SessionTable({ groups, collapsed, onToggleGroup, selectedId, onSelect }: SessionTableProps) {
  return (
    <div className={styles.scroller}>
      <div className={styles.table}>
        <div className={`${styles.grid} ${styles.head}`}>
          <span>終了理由</span>
          <span>セッションID</span>
          <span>モード</span>
          <span>モデル</span>
          <span>開始</span>
          <span>時間</span>
          <span className={styles.right}>Q&amp;A</span>
          <span className={styles.right} title={UNANSWERED_HEADER_TITLE}>
            回答不可
          </span>
          <span />
        </div>

        {groups.map((g) => {
          const open = !collapsed.has(g.key);
          const bodyId = `session-group-${g.key}`;
          return (
            <div key={g.key}>
              <button
                type="button"
                className={styles.groupHeader}
                aria-expanded={open}
                aria-controls={bodyId}
                onClick={() => onToggleGroup(g.key)}
              >
                {open ? <ChevronDownIcon size={14} /> : <ChevronRightIcon size={14} strokeWidth={2.4} />}
                <span>{g.label}</span>
                <span className={styles.groupDate}>{g.dateLabel}</span>
                <span className={styles.groupCount}>{g.sessions.length}</span>
              </button>
              {open && (
                <div id={bodyId}>
                  {g.sessions.map((s) => (
                    <SessionRow key={s.id} session={s} selected={s.id === selectedId} onSelect={onSelect} />
                  ))}
                </div>
              )}
            </div>
          );
        })}

        {groups.length === 0 && <p className={styles.empty}>該当するセッションはありません</p>}
      </div>
    </div>
  );
}

interface SessionRowProps {
  session: SessionSummary;
  selected: boolean;
  onSelect: (id: string) => void;
}

function SessionRow({ session: s, selected, onSelect }: SessionRowProps) {
  const inProgress = s.endReason === 'in_progress';
  return (
    <button
      type="button"
      className={`${styles.grid} ${styles.row} ${selected ? styles.selected : ''}`}
      aria-current={selected ? 'true' : undefined}
      onClick={() => onSelect(s.id)}
    >
      <span>
        <EndReasonBadge reason={s.endReason} />
      </span>
      <span className={styles.id}>{s.id}</span>
      <span className={styles.secondary}>{s.mode}</span>
      <span className={`${styles.secondary} ${styles.model}`}>{s.model}</span>
      <span className={`${styles.secondary} ${styles.num}`}>{formatClock(s.startedAt)}</span>
      <span
        className={`${styles.secondary} ${styles.num}`}
        title={inProgress ? '未終了のため最後のターンまでの暫定値' : undefined}
      >
        {inProgress && '~'}
        {formatDuration(s.durationSec)}
      </span>
      <span className={`${styles.right} ${styles.num} ${styles.turns} ${s.turnCount === 0 ? styles.warning : ''}`}>
        {s.turnCount}
      </span>
      <span
        className={`${styles.right} ${styles.num} ${s.unansweredCount > 0 ? `${styles.warning} ${styles.strong}` : styles.faint}`}
      >
        {s.unansweredCount > 0 ? (
          <>
            {s.unansweredCount}
            {s.unansweredEstimated === true && (
              <span className={styles.estimated} title="本文パターンからの推定を含みます">
                推定
              </span>
            )}
          </>
        ) : (
          '–'
        )}
      </span>
      <ChevronRightIcon className={styles.chevron} />
    </button>
  );
}
