// ログ（JSONL）のスキーマそのもの。フィールド名は snake_case のまま。
// 回答不可フラグ（仮名）は意図的にここへ宣言しない。キー名・型が未確定のため、
// 読み取りは unanswered.ts の readUnansweredFlag だけが行う（型は unknown 扱い）。
// turn の任意属性 claude（claudeFlag.ts）・expected_answer（expectedAnswer.ts）・resolved（resolvedFlag.ts）もここには宣言しない。
// どんな型の値が入っていてもパースは通し、各ファイルが unknown として型を検証して読む。

export interface RawSession {
  record_type: 'session';
  doc_path: string;
  schema_version: number;
  session_id: string;
  mode: string;
  output_mode: string;
  session_class: string;
  gemini_model: string;
  started_at: string;
}

export interface RawModeration {
  applied: boolean;
  judged: boolean;
  unsafe: boolean;
  category: string;
  label: string;
  score: number;
  replaced: boolean;
}

export interface RawTurn {
  record_type: 'turn';
  doc_path: string;
  schema_version: number;
  session_id: string;
  turn_index: number;
  created_at: string;
  mode: string;
  user_text: string;
  answer: string;
  speech: string;
  moderation: RawModeration;
}

export interface RawSessionEnd {
  record_type: 'session_end';
  doc_path: string;
  ended_at: string;
  turn_count: number;
  end_reason: string;
}

export type RawRecord = RawSession | RawTurn | RawSessionEnd;
