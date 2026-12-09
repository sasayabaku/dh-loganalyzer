/** セッション終了理由（session_end イベントの reason） */
export type EndReason = 'closed' | 'idle_timeout';

/**
 * 1 ファイル（= 1 セッション）の JSONL を集計した一覧表示用サマリ。
 * session → turn × N → session_end の流れを 1 レコードに要約したもの。
 */
export interface SessionSummary {
  /** セッションID（例: 20261209T072500Z-d8786dc3） */
  id: string;
  /** セッション開始時刻（ISO 8601, UTC） */
  startedAt: string;
  /** セッション継続時間（秒） */
  durationSec: number;
  /** Q&A ターン数 */
  turnCount: number;
  /** 回答不可と推定されたターン数 */
  unansweredCount: number;
  /** unsafe と判定されたターン数（モデレーション） */
  unsafeCount: number;
  endReason: EndReason;
  /** 運用モード（例: デパート） */
  mode: string;
  /** 応答に使われたモデル名 */
  model: string;
}

/** サイドバーに表示する読込元ログの情報 */
export interface LogSourceInfo {
  pattern: string;
  fileCount: number;
  /** 最終読込時刻（ISO 8601） */
  loadedAt: string;
}
