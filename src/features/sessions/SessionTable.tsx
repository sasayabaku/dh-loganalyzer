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
  sessionHref: (id: string) => string;
}

export function SessionTable({ groups, collapsed, onToggleGroup, sessionHref }: SessionTableProps) {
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
          <span className={styles.right}>回答不可</span>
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
                    <SessionRow key={s.id} session={s} href={sessionHref(s.id)} />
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

function SessionRow({ session: s, href }: { session: SessionSummary; href: string }) {
  return (
    <a href={href} className={`${styles.grid} ${styles.row}`}>
      <span>
        <EndReasonBadge reason={s.endReason} />
      </span>
      <span className={styles.id}>{s.id}</span>
      <span className={styles.secondary}>{s.mode}</span>
      <span className={`${styles.secondary} ${styles.model}`}>{s.model}</span>
      <span className={`${styles.secondary} ${styles.num}`}>{formatClock(s.startedAt)}</span>
      <span className={`${styles.secondary} ${styles.num}`}>{formatDuration(s.durationSec)}</span>
      <span className={`${styles.right} ${styles.num} ${styles.turns} ${s.turnCount === 0 ? styles.warning : ''}`}>
        {s.turnCount}
      </span>
      <span
        className={`${styles.right} ${styles.num} ${s.unansweredCount > 0 ? `${styles.warning} ${styles.strong}` : styles.faint}`}
      >
        {s.unansweredCount > 0 ? s.unansweredCount : '–'}
      </span>
      <ChevronRightIcon className={styles.chevron} />
    </a>
  );
}
