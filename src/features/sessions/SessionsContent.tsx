import type { ReactNode } from 'react';
import { SessionListPage } from './SessionListPage';
import type { SessionsState } from './useSessions';
import styles from './SessionsContent.module.css';

interface SessionsContentProps {
  state: SessionsState;
  /** 日付グループの基準時刻（テスト・プレビュー用に差し替え可能） */
  now?: Date;
}

function StatusPage({ children }: { children: ReactNode }) {
  return (
    <>
      <h1 className={styles.title}>セッション / Q&amp;A</h1>
      {children}
    </>
  );
}

/**
 * 読み込み状態に応じて一覧画面を出し分ける。
 * ファイル 0 件のときは空状態を出し、モックデータへはフォールバックしない。
 */
export function SessionsContent({ state, now }: SessionsContentProps) {
  switch (state.status) {
    case 'loading':
      return (
        <StatusPage>
          <p className={styles.panel} role="status">
            読み込み中…
          </p>
        </StatusPage>
      );
    case 'error':
      return (
        <StatusPage>
          <div className={`${styles.panel} ${styles.error}`} role="alert">
            <p className={styles.heading}>ログの読み込みに失敗しました</p>
            <p className={styles.detail}>{state.error.message}</p>
          </div>
        </StatusPage>
      );
    case 'ready':
      if (state.source.fileCount === 0) {
        return (
          <StatusPage>
            <div className={styles.panel}>
              <p className={styles.heading}>ログファイルが見つかりません</p>
              <p className={styles.detail}>
                読込対象: <code className={styles.pattern}>{state.source.pattern}</code>
              </p>
            </div>
          </StatusPage>
        );
      }
      return <SessionListPage sessions={state.sessions} issues={state.issues} now={now} />;
  }
}
