import type { ReactNode } from 'react';
import type { SessionsState } from '../features/sessions/useSessions';
import styles from './LogStateGate.module.css';

type ReadyState = Extract<SessionsState, { status: 'ready' }>;

interface LogStateGateProps {
  /** 読み込み中・失敗・空状態のときに出す画面タイトル */
  title: string;
  state: SessionsState;
  /** ログが 1 ファイル以上読めたときの画面 */
  children: (state: ReadyState) => ReactNode;
}

function StatusPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <h1 className={styles.title}>{title}</h1>
      {children}
    </>
  );
}

/**
 * ログの読み込み状態に応じて、読み込み中・失敗・空状態を出し分け、読めたときだけ children を描く。
 * ファイル 0 件のときは空状態を出し、モックデータへはフォールバックしない。
 */
export function LogStateGate({ title, state, children }: LogStateGateProps) {
  switch (state.status) {
    case 'loading':
      return (
        <StatusPage title={title}>
          <p className={styles.panel} role="status">
            読み込み中…
          </p>
        </StatusPage>
      );
    case 'error':
      return (
        <StatusPage title={title}>
          <div className={`${styles.panel} ${styles.error}`} role="alert">
            <p className={styles.heading}>ログの読み込みに失敗しました</p>
            <p className={styles.detail}>{state.error.message}</p>
          </div>
        </StatusPage>
      );
    case 'ready':
      if (state.source.fileCount === 0) {
        return (
          <StatusPage title={title}>
            <div className={styles.panel}>
              <p className={styles.heading}>ログファイルが見つかりません</p>
              <p className={styles.detail}>
                読込対象: <code className={styles.pattern}>{state.source.pattern}</code>
              </p>
            </div>
          </StatusPage>
        );
      }
      return children(state);
  }
}
