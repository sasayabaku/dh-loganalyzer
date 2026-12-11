import { useCallback, useMemo, useState } from 'react';
import { applyExpectedAnswers, turnKey } from '../../lib/logs/expectedAnswer';
import type { SessionsState } from '../sessions/useSessions';
import type { SaveExpectedAnswer } from './expectedAnswerApi';

export interface ExpectedAnswersResult {
  /** 保存した値を重ねた状態（保存していなければ引数の state と同じ参照） */
  state: SessionsState;
  /** 保存して、成功したら画面のデータにも反映する。save が未指定（本番）なら未指定 */
  save?: SaveExpectedAnswer;
}

/**
 * 期待する回答の保存と、保存した値の画面への反映。
 * 保存時の HMR は開発サーバのプラグインが抑止するため（ログの全件読み直しで入力中の内容が消えないように）、
 * 読み込み済みのデータは古いまま残る。保存した値はここで覚えておき、state に重ねて返す。
 * 値はページを再読込するまで保持する（再読込すればファイルから読んだ値と同じになる）。
 */
export function useExpectedAnswers(state: SessionsState, save: SaveExpectedAnswer | undefined): ExpectedAnswersResult {
  const [saved, setSaved] = useState<ReadonlyMap<string, string>>(() => new Map());

  const patched = useMemo<SessionsState>(
    () =>
      state.status === 'ready' && saved.size > 0
        ? { ...state, sessions: applyExpectedAnswers(state.sessions, saved) }
        : state,
    [state, saved],
  );

  const saveAndApply = useCallback<SaveExpectedAnswer>(
    async (target, value) => {
      if (save === undefined) throw new Error('期待する回答の保存先がありません');
      await save(target, value);
      setSaved((prev) => new Map(prev).set(turnKey(target.sessionId, target.turnIndex), value));
    },
    [save],
  );

  return save === undefined ? { state: patched } : { state: patched, save: saveAndApply };
}
