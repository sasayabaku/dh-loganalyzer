import type { IssueCode } from '../../types/session';

/** LogIssue.code → 表示文言。Record にしているため IssueCode の追加漏れは型エラーになる */
export const ISSUE_MESSAGES: Record<IssueCode, string> = {
  truncated_last_line: '最終行が途中で切れています（書き込み中の可能性があります）',
  invalid_json: 'JSON として解析できない行をスキップしました',
  invalid_record: '必須項目の型または日時が不正な行をスキップしました',
  unknown_record_type: '未対応の record_type の行を無視しました',
  missing_session: 'session 行が無いため一覧から除外しました',
  duplicate_session: 'session 行が複数あるため先頭を採用しました',
  duplicate_session_end: 'session_end 行が複数あるため最後の行を採用しました',
  duplicate_turn_index: 'turn_index が重複しているため後の行を採用しました',
  turn_count_mismatch: 'session_end の turn_count が実際のターン数と一致しません',
  negative_duration: '終了時刻が開始時刻より前のため継続時間を 0 秒としました',
  session_id_mismatch: 'session_id がファイル名と一致しません',
  unsupported_schema_version: '未対応の schema_version です（読み込みは継続しました）',
  invalid_unanswered_flag: '回答不可フラグの型が不正なため本文から推定しました',
  invalid_claude_flag: 'claude 属性の型が不正なため無視しました',
  invalid_expected_answer: 'expected_answer（期待する回答）が文字列でないため無視しました',
  invalid_resolved_flag: 'resolved（解決済み）属性の型が不正なため無視しました',
};
