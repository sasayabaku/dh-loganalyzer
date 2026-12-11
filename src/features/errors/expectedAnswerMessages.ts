import type { SaveErrorCode } from './expectedAnswerApi';

/** 保存失敗の理由 → 表示文言。Record にしているため、コードの追加漏れは型エラーになる */
export const SAVE_ERROR_MESSAGES: Record<SaveErrorCode, string> = {
  method_not_allowed: '保存 API の呼び出し方が不正です',
  unsupported_media_type: '保存 API の呼び出し方が不正です',
  forbidden_origin: 'この画面以外からの保存は受け付けません',
  payload_too_large: '入力が長すぎます',
  invalid_request: '保存内容の形式が不正です',
  invalid_session_id: 'セッションIDの形式が不正なため保存できません',
  invalid_turn_index: 'ターン番号が不正なため保存できません',
  empty_value: '空の回答は保存できません',
  value_too_long: '入力が長すぎます',
  session_not_found: 'セッションのログファイルが見つかりません',
  invalid_encoding: 'ログファイルが UTF-8 として読めないため保存できません',
  turn_not_found: 'ログファイルに該当するターンが見つかりません',
  turn_ambiguous: '同じターン番号の行が複数あるため保存できません',
  session_id_mismatch: 'ログ内の session_id がファイル名と一致しないため保存できません',
  duplicate_key: 'ログの行に expected_answer が複数あるため保存できません',
  file_changed: '保存中にログファイルが更新されました。もう一度保存してください',
  verification_failed: '書き換え結果の検証に失敗したため保存を中止しました',
  write_failed: 'ログファイルに書き込めませんでした（開発サーバのログを確認してください）',
  network_error: '開発サーバに接続できませんでした',
  unexpected_response: '保存できませんでした（開発サーバ以外では保存できません）',
};
