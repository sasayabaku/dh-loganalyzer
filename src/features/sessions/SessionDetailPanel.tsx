import { CloseIcon } from '../../components/icons';
import { formatClockSeconds, formatDateTime, formatDuration } from '../../lib/format';
import type { Session, Turn } from '../../types/session';
import { EndReasonBadge } from './EndReasonBadge';
import styles from './SessionDetailPanel.module.css';

interface SessionDetailPanelProps {
  /** aria-controls から参照する id */
  id: string;
  /** 表示するセッション。未選択なら undefined（案内文を出す） */
  session: Session | undefined;
  onClose: () => void;
}

/** 一覧の右に出す詳細パネル。選択したセッションのメタ情報と、ターンごとの質問・回答を表示する */
export function SessionDetailPanel({ id, session, onClose }: SessionDetailPanelProps) {
  return (
    <aside id={id} aria-label="セッション詳細" className={styles.panel}>
      <header className={styles.header}>
        <div className={styles.headText}>
          <h2 className={styles.title}>会話詳細</h2>
          {session !== undefined && <p className={styles.sessionId}>{session.id}</p>}
        </div>
        <button type="button" className={styles.close} onClick={onClose} aria-label="詳細パネルを閉じる">
          <CloseIcon />
        </button>
      </header>

      {session === undefined ? (
        <p className={styles.placeholder}>一覧の行をクリックすると、ここに会話が表示されます</p>
      ) : (
        <>
          <SessionMeta session={session} />
          <TurnList turns={session.turns} />
        </>
      )}
    </aside>
  );
}

function SessionMeta({ session: s }: { session: Session }) {
  const inProgress = s.endReason === 'in_progress';
  return (
    <dl className={styles.meta}>
      <dt>終了理由</dt>
      <dd>
        <EndReasonBadge reason={s.endReason} />
        {s.endReasonRaw !== undefined && <code className={styles.raw}>{s.endReasonRaw}</code>}
      </dd>
      <dt>開始</dt>
      <dd className={styles.num}>{formatDateTime(s.startedAt)}</dd>
      <dt>終了</dt>
      <dd className={styles.num}>{s.endedAt !== undefined ? formatDateTime(s.endedAt) : '—（未終了）'}</dd>
      <dt>時間</dt>
      <dd className={styles.num}>
        {inProgress && '~'}
        {formatDuration(s.durationSec)}
      </dd>
      <dt>モード</dt>
      <dd>{s.mode}</dd>
      <dt>モデル</dt>
      <dd className={styles.mono}>{s.model}</dd>
      <dt>Q&amp;A</dt>
      <dd className={styles.num}>{s.turnCount} 件</dd>
      <dt>回答不可</dt>
      <dd className={styles.num}>
        {s.unansweredCount} 件
        {s.unansweredCount > 0 && s.unansweredEstimated === true && (
          <span className={styles.note}>（本文からの推定を含む）</span>
        )}
      </dd>
      <dt>unsafe</dt>
      <dd className={styles.num}>{s.unsafeCount} 件</dd>
    </dl>
  );
}

function TurnList({ turns }: { turns: readonly Turn[] }) {
  if (turns.length === 0) {
    return <p className={styles.placeholder}>このセッションにはターンがありません</p>;
  }
  return (
    <ol className={styles.turns} aria-label="ターン一覧">
      {turns.map((t) => (
        <TurnItem key={t.index} turn={t} />
      ))}
    </ol>
  );
}

function TurnItem({ turn: t }: { turn: Turn }) {
  return (
    <li className={styles.turn}>
      <div className={styles.turnHead}>
        <span className={styles.turnIndex}>#{t.index}</span>
        <time className={styles.turnTime} dateTime={t.createdAt}>
          {formatClockSeconds(t.createdAt)}
        </time>
        {t.unanswered && (
          <span
            className={`${styles.tag} ${styles.tagWarning}`}
            title={t.unansweredSource === 'inferred' ? '本文パターンからの推定' : 'ログの判定フラグ'}
          >
            {t.unansweredSource === 'inferred' ? '回答不可（推定）' : '回答不可'}
          </span>
        )}
        {t.claude === false && (
          <span className={`${styles.tag} ${styles.tagWarning}`} title="ログの claude 属性が false（エラー扱い）">
            claude: false
          </span>
        )}
        {t.unsafe && <span className={`${styles.tag} ${styles.tagWarning}`}>unsafe</span>}
      </div>
      <Message role="質問" text={t.userText} />
      <Message role="回答" text={t.answer} variant="answer" />
    </li>
  );
}

function Message({ role, text, variant }: { role: string; text: string; variant?: 'answer' }) {
  const empty = text.trim() === '';
  return (
    <div className={variant === 'answer' ? `${styles.message} ${styles.answer}` : styles.message}>
      <span className={styles.role}>{role}</span>
      <p className={empty ? `${styles.text} ${styles.empty}` : styles.text}>{empty ? '（なし）' : text}</p>
    </div>
  );
}
