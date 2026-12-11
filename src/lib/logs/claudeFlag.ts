// ログの claude 属性（turn 単位）。false のターンはエラー解析の対象にする（lib/errorAnalysis.ts）。
// true・欠落は何もしない（回答不可の判定には影響しない）。
import { readBooleanField, type FlagRead } from './booleanFlag';

/** ログ側の属性名 */
export const CLAUDE_FLAG_FIELD = 'claude';

/** 生 turn から claude 属性を読む。不正な型は呼び出し側で invalid_claude_flag を出して無視する */
export function readClaudeFlag(rawTurn: object): FlagRead {
  return readBooleanField(rawTurn, CLAUDE_FLAG_FIELD);
}
