// エラー解析画面からの保存（開発サーバの POST /api/expected-answer・POST /api/resolved を呼ぶ）。
// エンドポイントは dev サーバ専用（src/devServer/expectedAnswerPlugin.ts）。本番ビルドでは呼ばない（App.tsx で DEV に限定）。
import {
  EXPECTED_ANSWER_ENDPOINT,
  isExpectedAnswerErrorCode,
  type ExpectedAnswerErrorCode,
} from '../../lib/logs/expectedAnswer';
import { RESOLVED_ENDPOINT } from '../../lib/logs/resolvedFlag';

/** 保存失敗の理由。サーバのエラーコードに、通信できなかった・想定外の応答の 2 つを加えたもの */
export type SaveErrorCode = ExpectedAnswerErrorCode | 'network_error' | 'unexpected_response';

/** 保存の失敗（期待する回答・解決済みの両方で使う） */
export class ExpectedAnswerSaveError extends Error {
  readonly code: SaveErrorCode;

  constructor(code: SaveErrorCode, options?: ErrorOptions) {
    super(`保存できませんでした: ${code}`, options);
    this.name = 'ExpectedAnswerSaveError';
    this.code = code;
  }
}

export interface ExpectedAnswerTarget {
  sessionId: string;
  turnIndex: number;
}

/** 保存する関数。失敗したら ExpectedAnswerSaveError で reject する */
export type SaveExpectedAnswer = (target: ExpectedAnswerTarget, value: string) => Promise<void>;

/** 解決済みのチェックを保存する関数（true で resolved: true を付け、false でキーを削除）。失敗したら ExpectedAnswerSaveError で reject する */
export type SaveResolved = (target: ExpectedAnswerTarget, resolved: boolean) => Promise<void>;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** 開発サーバに期待する回答の保存を依頼する。fetchImpl はテスト用の差し替え口 */
export function postExpectedAnswer(
  target: ExpectedAnswerTarget,
  value: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  return postJson(
    EXPECTED_ANSWER_ENDPOINT,
    { sessionId: target.sessionId, turnIndex: target.turnIndex, expectedAnswer: value },
    fetchImpl,
  );
}

/** 開発サーバに解決済みのチェックの保存を依頼する。fetchImpl はテスト用の差し替え口 */
export function postResolved(
  target: ExpectedAnswerTarget,
  resolved: boolean,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  return postJson(RESOLVED_ENDPOINT, { sessionId: target.sessionId, turnIndex: target.turnIndex, resolved }, fetchImpl);
}

async function postJson(endpoint: string, payload: object, fetchImpl: typeof fetch): Promise<void> {
  let res: Response;
  try {
    res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (e) {
    // fetch は通信の失敗を TypeError で reject する
    if (e instanceof TypeError) throw new ExpectedAnswerSaveError('network_error', { cause: e });
    throw e;
  }

  // エンドポイントが無い（本番・プレビュー）と HTML や空の応答が返るため、JSON でなければ想定外として扱う
  if (!(res.headers.get('Content-Type') ?? '').includes('application/json')) {
    throw new ExpectedAnswerSaveError('unexpected_response');
  }
  let body: unknown;
  try {
    body = await res.json();
  } catch (e) {
    if (e instanceof SyntaxError) throw new ExpectedAnswerSaveError('unexpected_response', { cause: e });
    throw e;
  }
  if (!isObject(body)) throw new ExpectedAnswerSaveError('unexpected_response');
  if (res.ok && body.ok === true) return;
  throw new ExpectedAnswerSaveError(isExpectedAnswerErrorCode(body.error) ? body.error : 'unexpected_response');
}
