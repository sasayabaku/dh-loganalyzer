// 期待する回答（turn の expected_answer 属性）: エラー解析画面で、ボットが本来返すべきだった回答を書き足したもの。
// ボットの回答（answer）とは別のキー。キー名・値の制約・保存 API の入出力形式はこのファイルに閉じ込める。
// ブラウザ（読み取り・送信）と開発サーバ（src/devServer/ の書き込み）の両方から使うため、純関数と型だけを置く。
import type { Session } from '../../types/session';

/** ログ側の属性名。ボットの回答 answer とは別のキー */
export const EXPECTED_ANSWER_FIELD = 'expected_answer';

/** 値の長さの上限（UTF-16 コード単位。textarea の maxLength と同じ数え方） */
export const EXPECTED_ANSWER_MAX_LENGTH = 2000;

/** 保存 API（開発サーバ専用。src/devServer/expectedAnswerPlugin.ts） */
export const EXPECTED_ANSWER_ENDPOINT = '/api/expected-answer';

/** session_id（= ファイル名）の形式。開始時刻の UTC + 8 桁の 16 進 */
export const SESSION_ID_PATTERN = /^\d{8}T\d{6}Z-[0-9a-f]{8}$/;

// ---------------------------------------------------------------------------
// 読み取り
// ---------------------------------------------------------------------------

export type ExpectedAnswerRead =
  | { kind: 'absent' } // キー欠落 / undefined / null
  | { kind: 'value'; value: string }
  | { kind: 'invalid' }; // 文字列以外（呼び出し側で invalid_expected_answer を出して無視する）

/** 生 turn から期待する回答を読む */
export function readExpectedAnswer(rawTurn: object): ExpectedAnswerRead {
  const value: unknown = (rawTurn as Record<string, unknown>)[EXPECTED_ANSWER_FIELD];
  if (value === undefined || value === null) return { kind: 'absent' };
  if (typeof value === 'string') return { kind: 'value', value };
  return { kind: 'invalid' };
}

// ---------------------------------------------------------------------------
// 保存 API の入出力
// ---------------------------------------------------------------------------

/** 保存 API のリクエスト本文（JSON） */
export interface ExpectedAnswerRequest {
  sessionId: string;
  /** turn_index（1 始まりの正の整数） */
  turnIndex: number;
  expectedAnswer: string;
}

/**
 * 保存 API が返すエラーコード。応答にはファイルの中身を含めない。
 * turn の属性を書き換える保存 API（expected_answer・resolved）で共通に使う（resolved では empty_value・value_too_long は出ない）
 */
export const EXPECTED_ANSWER_ERROR_CODES = [
  'method_not_allowed',
  'unsupported_media_type',
  'forbidden_origin',
  'payload_too_large',
  'invalid_request',
  'invalid_session_id',
  'invalid_turn_index',
  'empty_value',
  'value_too_long',
  'session_not_found',
  'invalid_encoding',
  'turn_not_found',
  'turn_ambiguous',
  'session_id_mismatch',
  'duplicate_key',
  'file_changed',
  'verification_failed',
  'write_failed',
] as const;

export type ExpectedAnswerErrorCode = (typeof EXPECTED_ANSWER_ERROR_CODES)[number];

const ERROR_CODE_SET: ReadonlySet<string> = new Set(EXPECTED_ANSWER_ERROR_CODES);

export const isExpectedAnswerErrorCode = (v: unknown): v is ExpectedAnswerErrorCode =>
  typeof v === 'string' && ERROR_CODE_SET.has(v);

/**
 * turn の属性の書き込み結果。added = キーを追加、replaced = 既存の値を置換、removed = キーを削除、
 * unchanged = 同じ値（削除ならキーが元から無い）のため書き込まなかった
 */
export type TurnEditAction = 'added' | 'replaced' | 'removed' | 'unchanged';

/** 期待する回答の書き込み結果（値は必ず指定するため removed は無い） */
export type ExpectedAnswerAction = Exclude<TurnEditAction, 'removed'>;

export type ExpectedAnswerResponse =
  | { ok: true; sessionId: string; turnIndex: number; expectedAnswer: string; action: ExpectedAnswerAction }
  | { ok: false; error: ExpectedAnswerErrorCode };

/** 値の検証（空・空白だけ・長すぎるものは保存しない）。問題なければ null */
export function validateExpectedAnswerValue(value: string): 'empty_value' | 'value_too_long' | null {
  if (value.trim() === '') return 'empty_value';
  if (value.length > EXPECTED_ANSWER_MAX_LENGTH) return 'value_too_long';
  return null;
}

export type ParsedRequest =
  | { ok: true; request: ExpectedAnswerRequest }
  | { ok: false; error: ExpectedAnswerErrorCode };

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** JSON.parse 済みのリクエスト本文を検証する。値は加工しない（前後の空白も保持） */
export function parseExpectedAnswerRequest(body: unknown): ParsedRequest {
  if (!isObject(body)) return { ok: false, error: 'invalid_request' };
  const { sessionId, turnIndex, expectedAnswer } = body;
  if (typeof sessionId !== 'string' || !SESSION_ID_PATTERN.test(sessionId)) {
    return { ok: false, error: 'invalid_session_id' };
  }
  if (typeof turnIndex !== 'number' || !Number.isSafeInteger(turnIndex) || turnIndex < 1) {
    return { ok: false, error: 'invalid_turn_index' };
  }
  if (typeof expectedAnswer !== 'string') return { ok: false, error: 'invalid_request' };
  const invalid = validateExpectedAnswerValue(expectedAnswer);
  if (invalid !== null) return { ok: false, error: invalid };
  return { ok: true, request: { sessionId, turnIndex, expectedAnswer } };
}

// ---------------------------------------------------------------------------
// 保存済みの値を画面のデータに反映する
// ---------------------------------------------------------------------------

/** turn を一意に指すキー `${sessionId}#${turnIndex}` */
export const turnKey = (sessionId: string, turnIndex: number): string => `${sessionId}#${turnIndex}`;

/**
 * 保存した値（キーは turnKey）を sessions に重ねる。該当する turn を含むセッションだけ作り直し、
 * それ以外は同じ参照を返す（保存した値が無ければ配列ごと同じ参照）。
 */
export function applyExpectedAnswers(sessions: Session[], saved: ReadonlyMap<string, string>): Session[] {
  if (saved.size === 0) return sessions;
  return sessions.map((s) => {
    if (!s.turns.some((t) => saved.has(turnKey(s.id, t.index)))) return s;
    return {
      ...s,
      turns: s.turns.map((t) => {
        const value = saved.get(turnKey(s.id, t.index));
        return value === undefined ? t : { ...t, expectedAnswer: value };
      }),
    };
  });
}
