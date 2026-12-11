// ログの resolved 属性（turn 単位）: エラー解析画面で「解決済み」とチェックした Q&A に resolved: true を付ける。
// チェックを外すとキーごと削除する（ログに残るのは true だけ。false は書かない）。
// ブラウザ（読み取り・送信）と開発サーバ（src/devServer/ の書き込み）の両方から使うため、純関数と型だけを置く。
import type { Session } from '../../types/session';
import { readBooleanField, type FlagRead } from './booleanFlag.ts';
import { SESSION_ID_PATTERN, turnKey, type ExpectedAnswerErrorCode, type TurnEditAction } from './expectedAnswer.ts';

/** ログ側の属性名 */
export const RESOLVED_FIELD = 'resolved';

/** 保存 API（開発サーバ専用。src/devServer/expectedAnswerPlugin.ts） */
export const RESOLVED_ENDPOINT = '/api/resolved';

/** 生 turn から resolved 属性を読む。不正な型は呼び出し側で invalid_resolved_flag を出して無視する */
export function readResolvedFlag(rawTurn: object): FlagRead {
  return readBooleanField(rawTurn, RESOLVED_FIELD);
}

// ---------------------------------------------------------------------------
// 保存 API の入出力
// ---------------------------------------------------------------------------

/** 保存 API のリクエスト本文（JSON）。resolved: true でキーを付け、false でキーを削除する */
export interface ResolvedRequest {
  sessionId: string;
  /** turn_index（1 始まりの正の整数） */
  turnIndex: number;
  resolved: boolean;
}

export type ResolvedResponse =
  | { ok: true; sessionId: string; turnIndex: number; resolved: boolean; action: TurnEditAction }
  | { ok: false; error: ExpectedAnswerErrorCode };

export type ParsedResolvedRequest =
  | { ok: true; request: ResolvedRequest }
  | { ok: false; error: ExpectedAnswerErrorCode };

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** JSON.parse 済みのリクエスト本文を検証する */
export function parseResolvedRequest(body: unknown): ParsedResolvedRequest {
  if (!isObject(body)) return { ok: false, error: 'invalid_request' };
  const { sessionId, turnIndex, resolved } = body;
  if (typeof sessionId !== 'string' || !SESSION_ID_PATTERN.test(sessionId)) {
    return { ok: false, error: 'invalid_session_id' };
  }
  if (typeof turnIndex !== 'number' || !Number.isSafeInteger(turnIndex) || turnIndex < 1) {
    return { ok: false, error: 'invalid_turn_index' };
  }
  if (typeof resolved !== 'boolean') return { ok: false, error: 'invalid_request' };
  return { ok: true, request: { sessionId, turnIndex, resolved } };
}

// ---------------------------------------------------------------------------
// 保存済みの値を画面のデータに反映する
// ---------------------------------------------------------------------------

/**
 * 保存した値（キーは turnKey）を sessions に重ねる。該当する turn を含むセッションだけ作り直し、
 * それ以外は同じ参照を返す（保存した値が無ければ配列ごと同じ参照）。
 */
export function applyResolvedFlags(sessions: Session[], saved: ReadonlyMap<string, boolean>): Session[] {
  if (saved.size === 0) return sessions;
  return sessions.map((s) => {
    if (!s.turns.some((t) => saved.has(turnKey(s.id, t.index)))) return s;
    return {
      ...s,
      turns: s.turns.map((t) => {
        const value = saved.get(turnKey(s.id, t.index));
        return value === undefined ? t : { ...t, resolved: value };
      }),
    };
  });
}
