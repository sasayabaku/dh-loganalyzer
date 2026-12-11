import { useId, useState, type FormEvent } from 'react';
import type { ErrorQa } from '../../lib/errorAnalysis';
import { EXPECTED_ANSWER_MAX_LENGTH, validateExpectedAnswerValue } from '../../lib/logs/expectedAnswer';
import { ExpectedAnswerSaveError, type SaveErrorCode, type SaveExpectedAnswer } from './expectedAnswerApi';
import { SAVE_ERROR_MESSAGES } from './expectedAnswerMessages';
import styles from './ExpectedAnswerForm.module.css';

type Status =
  | { kind: 'idle' }
  | { kind: 'saving' }
  | { kind: 'saved' }
  | { kind: 'error'; code: SaveErrorCode | 'unknown' };

const IDLE: Status = { kind: 'idle' };

const UNKNOWN_ERROR_MESSAGE = '保存できませんでした（予期しないエラー。ブラウザのコンソールを確認してください）';

interface ExpectedAnswerFormProps {
  qa: ErrorQa;
  onSave: SaveExpectedAnswer;
}

/**
 * エラーカードの「期待する回答」入力欄。保存すると、ログの該当 turn 行に expected_answer として書き込まれる。
 * 既に保存済みの値があれば初期値にする。空（空白だけ）・未変更のときは保存できない。
 */
export function ExpectedAnswerForm({ qa, onSave }: ExpectedAnswerFormProps) {
  const saved = qa.expectedAnswer ?? '';
  const [draft, setDraft] = useState(saved);
  const [status, setStatus] = useState<Status>(IDLE);
  const id = useId();

  const saving = status.kind === 'saving';
  const canSubmit = !saving && draft !== saved && validateExpectedAnswerValue(draft) === null;

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!canSubmit) return;
    setStatus({ kind: 'saving' });
    try {
      await onSave({ sessionId: qa.sessionId, turnIndex: qa.index }, draft);
      setStatus({ kind: 'saved' });
    } catch (err) {
      if (err instanceof ExpectedAnswerSaveError) {
        setStatus({ kind: 'error', code: err.code });
      } else {
        console.error('期待する回答の保存で予期しないエラーが発生しました', err);
        setStatus({ kind: 'error', code: 'unknown' });
      }
    }
  };

  const change = (value: string) => {
    setDraft(value);
    if (status.kind === 'saved' || status.kind === 'error') setStatus(IDLE);
  };

  return (
    <form className={styles.form} onSubmit={submit}>
      <label htmlFor={id} className={styles.label}>
        期待<span className="visually-hidden">する回答</span>
      </label>
      <textarea
        id={id}
        className={styles.input}
        value={draft}
        onChange={(e) => change(e.target.value)}
        maxLength={EXPECTED_ANSWER_MAX_LENGTH}
        rows={2}
        placeholder="本来返すべき回答を入力"
        disabled={saving}
      />
      <div className={styles.footer}>
        <StatusText status={status} dirty={draft !== saved} hasSaved={saved !== ''} />
        <button type="submit" className={styles.submit} disabled={!canSubmit}>
          保存
        </button>
      </div>
    </form>
  );
}

function StatusText({ status, dirty, hasSaved }: { status: Status; dirty: boolean; hasSaved: boolean }) {
  switch (status.kind) {
    case 'saving':
      return (
        <span role="status" className={styles.status}>
          保存中…
        </span>
      );
    case 'saved':
      return (
        <span role="status" className={`${styles.status} ${styles.ok}`}>
          保存しました
        </span>
      );
    case 'error':
      return (
        <span role="alert" className={`${styles.status} ${styles.error}`}>
          {status.code === 'unknown' ? UNKNOWN_ERROR_MESSAGE : SAVE_ERROR_MESSAGES[status.code]}
        </span>
      );
    case 'idle':
      return (
        <span role="status" className={styles.status}>
          {dirty ? (hasSaved ? '未保存の変更があります' : '') : hasSaved ? '保存済み' : ''}
        </span>
      );
  }
}
