import { useMemo, useSyncExternalStore } from 'react';
import { AppShell } from './components/AppShell';
import { ErrorsContent } from './features/errors/ErrorsContent';
import {
  postExpectedAnswer,
  postResolved,
  type SaveExpectedAnswer,
  type SaveResolved,
} from './features/errors/expectedAnswerApi';
import { useExpectedAnswers } from './features/errors/useExpectedAnswers';
import { useResolvedFlags } from './features/errors/useResolvedFlags';
import { isErrorTurn } from './lib/errorAnalysis';
import { SessionsContent } from './features/sessions/SessionsContent';
import { useSessions, type SessionsState } from './features/sessions/useSessions';
import type { LogSource } from './lib/logs/logSource';
import { routeFromHash, type Route } from './lib/route';
import type { LogSourceInfo } from './types/session';

/** 本番ビルド用: ログの読込元が未設定（空状態を表示する。モックへはフォールバックしない） */
const emptyLogSource: LogSource = {
  load: async () => ({ label: '(ログ未設定)', files: [] }),
};

/**
 * 読込元の選択。globLogSource は import.meta.glob で実データを焼き込むため、
 * DEV 分岐内の動的 import に限定し、本番ビルドではモジュールごと除去されるようにする。
 */
function selectLogSource(): LogSource {
  if (import.meta.env.DEV) {
    return {
      async load() {
        const { globLogSource } = await import('./lib/logs/globLogSource');
        return globLogSource.load();
      },
    };
  }
  return emptyLogSource;
}

// useSessions は参照が変わると再読込するため、モジュールスコープで 1 度だけ作る
const logSource = selectLogSource();

/**
 * 期待する回答の保存先。書き込み API は開発サーバのプラグイン（src/devServer/expectedAnswerPlugin.ts）にしか無いため、
 * 本番ビルドでは未指定にして入力欄を出さない。
 */
const saveExpectedAnswer: SaveExpectedAnswer | undefined = import.meta.env.DEV
  ? (target, value) => postExpectedAnswer(target, value)
  : undefined;

/** 解決済みのチェックの保存先。期待する回答と同じく開発サーバでだけ使える */
const saveResolved: SaveResolved | undefined = import.meta.env.DEV
  ? (target, resolved) => postResolved(target, resolved)
  : undefined;

const LOADING_SOURCE_INFO: LogSourceInfo = { pattern: '読み込み中…', fileCount: 0 };
const ERROR_SOURCE_INFO: LogSourceInfo = { pattern: '(読み込み失敗)', fileCount: 0 };

function sourceInfo(state: SessionsState): LogSourceInfo {
  switch (state.status) {
    case 'loading':
      return LOADING_SOURCE_INFO;
    case 'error':
      return ERROR_SOURCE_INFO;
    case 'ready':
      return state.source;
  }
}

function subscribeHash(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

/** URL ハッシュ（#/errors など）から表示する画面を決める */
function useRoute(): Route {
  return useSyncExternalStore(subscribeHash, () => routeFromHash(window.location.hash));
}

export function App() {
  const loaded = useSessions(logSource);
  const withAnswers = useExpectedAnswers(loaded, saveExpectedAnswer);
  const { state, save: saveResolvedAndApply } = useResolvedFlags(withAnswers.state, saveResolved);
  const route = useRoute();

  // サイドバーの「エラー解析」に出すエラー Q&A の総数
  const errorTotal = useMemo(
    () =>
      state.status === 'ready'
        ? state.sessions.reduce((a, s) => a + s.turns.filter(isErrorTurn).length, 0)
        : 0,
    [state],
  );

  return (
    <AppShell activeNav={route} logSource={sourceInfo(state)} navBadges={{ errors: errorTotal }}>
      {route === 'errors' ? (
        <ErrorsContent
          state={state}
          onSaveExpectedAnswer={withAnswers.save}
          onSaveResolved={saveResolvedAndApply}
        />
      ) : (
        <SessionsContent state={state} />
      )}
    </AppShell>
  );
}
