import { useId, useState } from 'react';
import { ChevronDownIcon, ChevronRightIcon } from '../../components/icons';
import type { LogIssue } from '../../types/session';
import { ISSUE_MESSAGES } from './issueMessages';
import styles from './IssueBar.module.css';

/** issue の位置表示: file[:line] [turn #n]（本文・フラグの値は出さない） */
function location(issue: LogIssue): string {
  const line = issue.line !== undefined ? `:${issue.line}` : '';
  const turn = issue.turnIndex !== undefined ? ` turn #${issue.turnIndex}` : '';
  return `${issue.file}${line}${turn}`;
}

/** 読み込み時の警告バー（非ブロッキング）。issues が空なら何も描画しない */
export function IssueBar({ issues }: { issues: readonly LogIssue[] }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  if (issues.length === 0) return null;

  return (
    <section aria-label="読み込み時の警告" className={styles.bar}>
      <button
        type="button"
        className={styles.toggle}
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <ChevronDownIcon size={14} /> : <ChevronRightIcon size={14} strokeWidth={2.4} />}
        {issues.length} 件の警告
      </button>
      {open && (
        <ul id={listId} className={styles.list}>
          {issues.map((issue, i) => (
            <li key={`${location(issue)}-${issue.code}-${i}`} className={styles.item}>
              <span className={issue.severity === 'error' ? `${styles.severity} ${styles.error}` : styles.severity}>
                {issue.severity === 'error' ? 'エラー' : '警告'}
              </span>
              <span className={styles.location}>{location(issue)}</span>
              <span>{ISSUE_MESSAGES[issue.code]}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
