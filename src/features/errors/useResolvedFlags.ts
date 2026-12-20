import { useCallback, useMemo, useState } from 'react';
import { turnKey } from '../../lib/logs/expectedAnswer';
import { applyResolvedFlags } from '../../lib/logs/resolvedFlag';
import type { SessionsState } from '../sessions/useSessions';
import type { SaveResolved } from './expectedAnswerApi';

export interface ResolvedFlagsResult {
  /** 保存した値を重ねた状態（保存していなければ引数の state と同じ参照） */
  state: SessionsState;
  /** 保存して、成功したら画面のデータにも反映する。save が未指定（本番）なら未指定 */
  save?: SaveResolved;
}

/**
 * 解決済みのチェックの保存と、保存した値の画面への反映（useExpectedAnswers と同じ仕組み）。
 * 保存時の HMR は開発サーバのプラグインが抑止するため、読み込み済みのデータは古いまま残る。
 * 保存した値はここで覚えておき、state に重ねて返す（ページを再読込すればファイルから読んだ値と同じになる）。
 */
export function useResolvedFlags(state: SessionsState, save: SaveResolved | undefined): ResolvedFlagsResult {
  const [saved, setSaved] = useState<ReadonlyMap<string, boolean>>(() => new Map());

  const patched = useMemo<SessionsState>(
    () =>
      state.status === 'ready' && saved.size > 0
        ? { ...state, sessions: applyResolvedFlags(state.sessions, saved) }
        : state,
    [state, saved],
  );

  const saveAndApply = useCallback<SaveResolved>(
    async (target, resolved) => {
      if (save === undefined) throw new Error('解決済みの保存先がありません');
      await save(target, resolved);
      setSaved((prev) => new Map(prev).set(turnKey(target.sessionId, target.turnIndex), resolved));
    },
    [save],
  );

  return save === undefined ? { state: patched } : { state: patched, save: saveAndApply };
}
