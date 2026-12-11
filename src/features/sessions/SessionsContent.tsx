import { LogStateGate } from '../../components/LogStateGate';
import { SessionListPage } from './SessionListPage';
import type { SessionsState } from './useSessions';

interface SessionsContentProps {
  state: SessionsState;
  /** 日付グループの基準時刻（テスト・プレビュー用に差し替え可能） */
  now?: Date;
}

/** 読み込み状態に応じて一覧画面を出し分ける */
export function SessionsContent({ state, now }: SessionsContentProps) {
  return (
    <LogStateGate title="セッション / Q&A" state={state}>
      {(ready) => <SessionListPage sessions={ready.sessions} issues={ready.issues} now={now} />}
    </LogStateGate>
  );
}
