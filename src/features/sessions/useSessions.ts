import { useEffect, useState } from 'react';
import type { LogSource } from '../../lib/logs/logSource';
import { loadSessions } from '../../lib/logs/sessionRepository';
import type { LogIssue, LogSourceInfo, Session } from '../../types/session';

export type SessionsState =
  | { status: 'loading' }
  | { status: 'error'; error: Error }
  | { status: 'ready'; sessions: Session[]; source: LogSourceInfo; issues: LogIssue[] };

const LOADING: SessionsState = { status: 'loading' };

/**
 * LogSource からセッション一覧を読み込む。ロジックは loadSessions に寄せ、ここは状態の受け渡しだけ。
 * source は参照が変わると再読込になるため、呼び出し側は安定した参照を渡すこと。
 * 再読込（reload）は Phase 1 では持たない。
 */
export function useSessions(source: LogSource): SessionsState {
  const [state, setState] = useState<SessionsState>(LOADING);

  useEffect(() => {
    let cancelled = false;
    setState(LOADING);
    loadSessions(source).then(
      (result) => {
        if (!cancelled) setState({ status: 'ready', ...result });
      },
      (e: unknown) => {
        if (cancelled) return;
        console.error('ログの読み込みに失敗しました', e);
        setState({ status: 'error', error: e instanceof Error ? e : new Error(String(e)) });
      },
    );
    // アンマウント・source 変更・StrictMode の二重実行時は古い結果を捨てる
    return () => {
      cancelled = true;
    };
  }, [source]);

  return state;
}
