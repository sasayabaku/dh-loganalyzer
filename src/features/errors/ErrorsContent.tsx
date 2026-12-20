import { LogStateGate } from '../../components/LogStateGate';
import type { SessionsState } from '../sessions/useSessions';
import { ErrorAnalysisPage } from './ErrorAnalysisPage';
import type { SaveExpectedAnswer, SaveResolved } from './expectedAnswerApi';

interface ErrorsContentProps {
  state: SessionsState;
  /** 日付グループの基準時刻（テスト・プレビュー用に差し替え可能） */
  now?: Date;
  /** 期待する回答の保存（開発サーバのときだけ。未指定なら入力欄を出さない） */
  onSaveExpectedAnswer?: SaveExpectedAnswer;
  /** 解決済みのチェックの保存（開発サーバのときだけ。未指定ならチェックボックスを出さない） */
  onSaveResolved?: SaveResolved;
}

/** 読み込み状態に応じてエラー解析画面を出し分ける */
export function ErrorsContent({ state, now, onSaveExpectedAnswer, onSaveResolved }: ErrorsContentProps) {
  return (
    <LogStateGate title="エラー解析" state={state}>
      {(ready) => (
        <ErrorAnalysisPage
          sessions={ready.sessions}
          now={now}
          onSaveExpectedAnswer={onSaveExpectedAnswer}
          onSaveResolved={onSaveResolved}
        />
      )}
    </LogStateGate>
  );
}
