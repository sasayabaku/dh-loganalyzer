/**
 * セッション終了理由（session_end レコードの end_reason）。
 * - in_progress: session_end が無い（進行中・異常終了）
 * - unknown: 既知 2 値以外の end_reason（原文は Session.endReasonRaw）
 */
export type EndReason = 'closed' | 'idle_timeout' | 'in_progress' | 'unknown';

/**
 * 1 ファイル（= 1 セッション）の JSONL を集計した一覧表示用サマリ。
 * session → turn × N → session_end の流れを 1 レコードに要約したもの。
 */
export interface SessionSummary {
  /** セッションID（例: 20261209T072500Z-d8786dc3） */
  id: string;
  /** セッション開始時刻（ISO 8601, UTC） */
  startedAt: string;
  /** セッション継続時間（秒・整数） */
  durationSec: number;
  /** Q&A ターン数 */
  turnCount: number;
  /** 回答不可のターン数（ログのフラグ、または本文からの推定） */
  unansweredCount: number;
  /** 回答不可数に本文推定由来の turn を含むか（推定 turn が 1 件でもあれば true。未指定 = false） */
  unansweredEstimated?: boolean;
  /** unsafe と判定されたターン数（モデレーション） */
  unsafeCount: number;
  endReason: EndReason;
  /** 運用モード（例: デパート） */
  mode: string;
  /** 応答に使われたモデル名 */
  model: string;
}

/** 回答不可の判定の出所。flag = ログのフラグ、inferred = 本文パターンからの推定 */
export type UnansweredSource = 'flag' | 'inferred';

/** 1 ターン（質問 1 件と回答 1 件） */
export interface Turn {
  /** turn_index（1 始まり） */
  index: number;
  /** 作成時刻（ISO 8601, UTC） */
  createdAt: string;
  userText: string;
  answer: string;
  unsafe: boolean;
  unanswered: boolean;
  unansweredSource: UnansweredSource;
  /** ログの claude 属性。false はエラー扱い（エラー解析の対象）。欠落・null・不正な型は未指定 */
  claude?: boolean;
  /** ログの expected_answer 属性（エラー解析画面で書き足す、本来返すべき回答）。欠落・null・不正な型は未指定 */
  expectedAnswer?: string;
  /** ログの resolved 属性（エラー解析画面で「解決済み」とチェックしたもの）。欠落・null・不正な型は未指定 */
  resolved?: boolean;
}

/** 詳細表示用のセッション。一覧用 SessionSummary に turn 本文を加えたもの */
export interface Session extends SessionSummary {
  turns: Turn[];
  /** 終了時刻（ISO 8601, UTC）。session_end が無いときは未指定 */
  endedAt?: string;
  /** endReason === 'unknown' のときの end_reason 原文 */
  endReasonRaw?: string;
}

/** 読み込み時に検出した問題のコード。表示文言は UI 側（issueMessages.ts）で引く */
export type IssueCode =
  | 'truncated_last_line'
  | 'invalid_json'
  | 'invalid_record'
  | 'unknown_record_type'
  | 'missing_session'
  | 'duplicate_session'
  | 'duplicate_session_end'
  | 'duplicate_turn_index'
  | 'turn_count_mismatch'
  | 'negative_duration'
  | 'session_id_mismatch'
  | 'unsupported_schema_version'
  | 'invalid_unanswered_flag'
  | 'invalid_claude_flag'
  | 'invalid_expected_answer'
  | 'invalid_resolved_flag';

/**
 * 読み込み時の問題。本文（user_text / answer）やフラグの値は持たせない
 * （個人情報や不正値が UI・ログに漏れるのを構造的に防ぐ）。
 */
export interface LogIssue {
  /** ファイル名（拡張子付き） */
  file: string;
  /** 物理行番号（1 始まり）。行単位の issue のみ */
  line?: number;
  /** turn_index。turn 単位の issue のみ */
  turnIndex?: number;
  severity: 'warn' | 'error';
  code: IssueCode;
}

/** サイドバーに表示する読込元ログの情報 */
export interface LogSourceInfo {
  pattern: string;
  fileCount: number;
  /** 最終読込時刻（ISO 8601）。読み込み中・失敗時は未指定 */
  loadedAt?: string;
}
