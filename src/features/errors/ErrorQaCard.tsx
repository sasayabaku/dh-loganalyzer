import { formatClockSeconds } from '../../lib/format';
import { PATTERN_LABELS, highlightSegments, type ErrorQa } from '../../lib/errorAnalysis';
import type { SaveExpectedAnswer, SaveResolved } from './expectedAnswerApi';
import { ExpectedAnswerForm } from './ExpectedAnswerForm';
import { ResolvedToggle } from './ResolvedToggle';
import styles from './ErrorQaCard.module.css';

/** 一覧ではセッションIDの末尾 8 文字だけを出す（全体は title で見られる） */
const SHORT_ID_LENGTH = 8;

interface ErrorQaCardProps {
  qa: ErrorQa;
  /**
   * 期待する回答の保存。指定したときだけ入力欄を出す（開発サーバでのみ保存できるため、App.tsx が DEV のときだけ渡す）。
   * 未指定のときは、保存済みの値があれば読み取り専用で表示する。
   */
  onSaveExpectedAnswer?: SaveExpectedAnswer;
  /**
   * 解決済みのチェックの保存。指定したときだけチェックボックスを出す（App.tsx が DEV のときだけ渡す）。
   * 未指定のときは、解決済みならラベルだけを出す。
   */
  onSaveResolved?: SaveResolved;
}

/** エラーの Q&A 1 件 */
export function ErrorQaCard({ qa, onSaveExpectedAnswer, onSaveResolved }: ErrorQaCardProps) {
  return (
    <article
      className={qa.resolved ? `${styles.card} ${styles.resolved}` : styles.card}
      aria-label={`${qa.sessionId} のターン ${qa.index}`}
    >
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
        {onSaveResolved !== undefined ? (
          <ResolvedToggle qa={qa} onSave={onSaveResolved} />
        ) : (
          qa.resolved && <span className={styles.resolvedLabel}>解決済み</span>
        )}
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
        {onSaveExpectedAnswer === undefined && qa.expectedAnswer !== undefined && (
          <>
            <dt className={styles.eLabel}>期待</dt>
            <dd className={styles.expected}>
              <Text text={qa.expectedAnswer} />
            </dd>
          </>
        )}
      </dl>
      {onSaveExpectedAnswer !== undefined && <ExpectedAnswerForm qa={qa} onSave={onSaveExpectedAnswer} />}
    </article>
  );
}

function Text({ text }: { text: string }) {
  return text.trim() === '' ? <span className={styles.empty}>（なし）</span> : <>{text}</>;
}
