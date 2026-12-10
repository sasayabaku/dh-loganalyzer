/** ログファイル 1 件分の生テキスト */
export interface RawLogFile {
  /** ファイル名（拡張子付き）。session_id との照合に使う */
  name: string;
  text: string;
}

export interface LogSourceResult {
  /** Sidebar の「ログフォルダ」表示用（例: "/data/sessions/*.jsonl"） */
  label: string;
  files: RawLogFile[];
}

/**
 * ログの列挙・読込を担う差し替え点。パース・正規化は純関数側で共通に行う。
 * Phase 1 は globLogSource（Vite の import.meta.glob）のみ。将来 Tauri / File System Access API 版を足す。
 */
export interface LogSource {
  load(): Promise<LogSourceResult>;
}
