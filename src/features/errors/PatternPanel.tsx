import {
  CLAUDE_FALSE_LABEL,
  ERROR_PATTERNS,
  OTHER_PATTERN_LABEL,
  PATTERN_LABELS,
  type ErrorPatternKey,
} from '../../lib/errorAnalysis';
import { CLAUDE_FLAG_FIELD } from '../../lib/logs/claudeFlag';
import { UNANSWERED_FLAG_FIELD, UNANSWERED_PATTERN_WORDS } from '../../lib/logs/unanswered';
import styles from './PatternPanel.module.css';

interface PatternPanelProps {
  /** 表示するパターン（件数 0 の「その他」は呼び出し側で除く） */
  patterns: readonly ErrorPatternKey[];
  counts: Record<ErrorPatternKey, number>;
  /** エラーの総数（バーの分母） */
  total: number;
}

/** 右カラム: 判定パターン別の件数と、判定・分類のルール */
export function PatternPanel({ patterns, counts, total }: PatternPanelProps) {
  return (
    <aside aria-label="判定パターン" className={styles.aside}>
      <section className={styles.card}>
        <h2 className={styles.heading}>判定パターン別</h2>
        {patterns.map((key) => {
          const n = counts[key];
          const width = total === 0 ? 0 : Math.round((n / total) * 100);
          return (
            <div key={key} className={styles.bar}>
              <div className={styles.barHead}>
                <span>{PATTERN_LABELS[key]}</span>
                <span className={styles.barCount}>{n} 件</span>
              </div>
              <div
                className={styles.track}
                role="meter"
                aria-label={PATTERN_LABELS[key]}
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={n}
              >
                <div className={styles.fill} style={{ width: `${width}%` }} />
              </div>
            </div>
          );
        })}
        <p className={styles.note}>1件のQ&amp;Aが複数パターンに該当する場合があります</p>
      </section>

      <section className={`${styles.card} ${styles.rulesCard}`}>
        <h2 className={styles.heading}>判定ルール</h2>
        <p className={styles.text}>次のどちらかに当たるQ&amp;Aをエラーとします。</p>
        <div className={styles.rule}>
          <span className={styles.ruleLabel}>回答不可</span>
          <span className={styles.ruleText}>
            ログに回答不可フラグ <code>{UNANSWERED_FLAG_FIELD}</code> があればそれに従い、無いターンは回答文{' '}
            <code>answer</code> が次の語句を含むかで推定
          </span>
          <span className={styles.ruleWords}>{UNANSWERED_PATTERN_WORDS.join(' / ')}</span>
        </div>
        <div className={styles.rule}>
          <span className={styles.ruleLabel}>{CLAUDE_FALSE_LABEL}</span>
          <span className={styles.ruleText}>
            ログの <code>{CLAUDE_FLAG_FIELD}</code> 属性が <code>false</code>（回答文の内容は問わない）
          </span>
        </div>
        <p className={styles.text}>エラーのQ&amp;Aを、回答文の語句で次のパターンに分類します。</p>
        {ERROR_PATTERNS.map((p) => (
          <div key={p.key} className={styles.rule}>
            <span className={styles.ruleLabel}>{p.label}</span>
            <span className={styles.ruleWords}>{p.words.join(' / ')}</span>
          </div>
        ))}
        <p className={styles.note}>
          語句パターンにも {CLAUDE_FALSE_LABEL} にも該当しないものは「{OTHER_PATTERN_LABEL}」に分類します。
        </p>
      </section>
    </aside>
  );
}
