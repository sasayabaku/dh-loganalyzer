import { formatClockSeconds } from '../../lib/format';
import { PATTERN_LABELS, highlightSegments, type ErrorQa } from '../../lib/errorAnalysis';
import styles from './ErrorQaCard.module.css';

/** 一覧ではセッションIDの末尾 8 文字だけを出す（全体は title で見られる） */
const SHORT_ID_LENGTH = 8;

/** エラーの Q&A 1 件 */
export function ErrorQaCard({ qa }: { qa: ErrorQa }) {
  return (
    <article className={styles.card} aria-label={`${qa.sessionId} のターン ${qa.index}`}>
      <div className={styles.meta}>
        <span className={styles.sessionId} title={qa.sessionId}>
          {qa.sessionId.slice(-SHORT_ID_LENGTH)}
        </span>
        <span className={styles.index}>#{qa.index}</span>
        <time className={styles.time} dateTime={qa.createdAt}>
          {formatClockSeconds(qa.createdAt)}
        </time>
        <span className={styles.tags}>
          {qa.estimated && (
            <span className={styles.estimated} title="ログに判定フラグが無いため、本文パターンから推定">
              推定
            </span>
          )}
          {qa.patterns.map((p) => (
            <span key={p} className={styles.tag}>
              {PATTERN_LABELS[p]}
            </span>
          ))}
        </span>
      </div>
      <dl className={styles.qa}>
        <dt className={styles.qLabel}>Q</dt>
        <dd className={styles.question}>
          <Text text={qa.question} />
        </dd>
        <dt className={styles.aLabel}>A</dt>
        <dd className={styles.answer}>
          {qa.answer.trim() === '' ? (
            <Text text={qa.answer} />
          ) : (
            highlightSegments(qa.answer).map((seg, i) =>
              seg.highlight ? (
                <mark key={i} className={styles.highlight}>
                  {seg.text}
                </mark>
              ) : (
                seg.text
              ),
            )
          )}
        </dd>
      </dl>
    </article>
  );
}

function Text({ text }: { text: string }) {
  return text.trim() === '' ? <span className={styles.empty}>（なし）</span> : <>{text}</>;
}
