import { LogStateGate } from '../../components/LogStateGate';
import type { SessionsState } from '../sessions/useSessions';
import { ErrorAnalysisPage } from './ErrorAnalysisPage';

interface ErrorsContentProps {
  state: SessionsState;
  /** 日付グループの基準時刻（テスト・プレビュー用に差し替え可能） */
  now?: Date;
}

/** 読み込み状態に応じてエラー解析画面を出し分ける */
export function ErrorsContent({ state, now }: ErrorsContentProps) {
  return (
    <LogStateGate title="エラー解析" state={state}>
      {(ready) => <ErrorAnalysisPage sessions={ready.sessions} now={now} />}
    </LogStateGate>
  );
}
