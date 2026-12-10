import { AppShell } from './components/AppShell';
import { SessionsContent } from './features/sessions/SessionsContent';
import { useSessions, type SessionsState } from './features/sessions/useSessions';
import type { LogSource } from './lib/logs/logSource';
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

export function App() {
  const state = useSessions(logSource);
  return (
    <AppShell activeNav="sessions" logSource={sourceInfo(state)}>
      <SessionsContent state={state} />
    </AppShell>
  );
}
