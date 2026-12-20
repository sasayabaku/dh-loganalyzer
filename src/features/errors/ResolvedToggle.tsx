import { useState } from 'react';
import type { ErrorQa } from '../../lib/errorAnalysis';
import { ExpectedAnswerSaveError, type SaveErrorCode, type SaveResolved } from './expectedAnswerApi';
import { SAVE_ERROR_MESSAGES } from './expectedAnswerMessages';
import styles from './ResolvedToggle.module.css';

const UNKNOWN_ERROR_MESSAGE = '保存できませんでした（予期しないエラー。ブラウザのコンソールを確認してください）';

interface ResolvedToggleProps {
  qa: ErrorQa;
  onSave: SaveResolved;
}

/**
 * エラーカードの「解決済み」チェックボックス。チェックするとログの該当 turn 行に resolved: true を書き込み、
 * 外すとキーを削除する。保存が終わるまでは操作できず、表示は保存に成功してから切り替わる。
 */
export function ResolvedToggle({ qa, onSave }: ResolvedToggleProps) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<SaveErrorCode | 'unknown' | null>(null);

  const change = async (resolved: boolean) => {
    setSaving(true);
    setError(null);
    try {
      await onSave({ sessionId: qa.sessionId, turnIndex: qa.index }, resolved);
    } catch (err) {
      if (err instanceof ExpectedAnswerSaveError) {
        setError(err.code);
      } else {
        console.error('解決済みの保存で予期しないエラーが発生しました', err);
        setError('unknown');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <span className={styles.wrap}>
      <label className={qa.resolved ? `${styles.toggle} ${styles.checked}` : styles.toggle}>
        <input
          type="checkbox"
          className={styles.input}
          checked={qa.resolved}
          disabled={saving}
          aria-busy={saving}
          onChange={(e) => void change(e.target.checked)}
        />
        解決済み
      </label>
      {error !== null && (
        <span role="alert" className={styles.error}>
          {error === 'unknown' ? UNKNOWN_ERROR_MESSAGE : SAVE_ERROR_MESSAGES[error]}
        </span>
      )}
    </span>
  );
}
