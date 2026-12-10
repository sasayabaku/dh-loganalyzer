// 回答不可フラグのキー名・型の解釈・本文推定規則の唯一の置き場所。
// フラグ名・型が確定したら、このファイルの UNANSWERED_FLAG_FIELD と readUnansweredFlag だけを直す。
import type { UnansweredSource } from '../../types/session';
import type { RawTurn } from './rawTypes';

/** ログ側の回答不可フラグのキー名（仮名。確定したらここだけ変更する） */
export const UNANSWERED_FLAG_FIELD = 'unanswered';

export type FlagRead =
  | { kind: 'absent' } // キー欠落 / undefined / null
  | { kind: 'value'; value: boolean } // boolean（現時点で唯一の有効な型）
  | { kind: 'invalid' }; // 上記以外の型（string / number / object / array 等）

/** 生 turn からフラグを読む。型の解釈（将来 enum 等になった場合の変更点）はこの関数だけに置く */
export function readUnansweredFlag(rawTurn: object): FlagRead {
  const value: unknown = (rawTurn as Record<string, unknown>)[UNANSWERED_FLAG_FIELD];
  // null は「ログ側が未判定で出力した」可能性があるため欠落と同じ扱い（issue なし）
  if (value === undefined || value === null) return { kind: 'absent' };
  if (typeof value === 'boolean') return { kind: 'value', value };
  return { kind: 'invalid' };
}

const UNANSWERED_PATTERN = /いたしかね|かねます|ございません/;

/**
 * 本文パターンによる推定。フラグが無い turn のフォールバック。
 * 部分回答や「申し訳ございません」単独の謝罪でも true になりうる（精度は保証しない）。
 */
export function inferUnanswered(answer: string): boolean {
  return UNANSWERED_PATTERN.test(answer);
}

export interface UnansweredResolution {
  unanswered: boolean;
  source: UnansweredSource;
  /** フラグはあるが型が不正だった（呼び出し側で invalid_unanswered_flag を出す） */
  flagInvalid: boolean;
}

/** turn 単位の判定: フラグ（boolean）があればそれを採用、無い・不正なら本文から推定 */
export function resolveUnanswered(rawTurn: RawTurn): UnansweredResolution {
  const flag = readUnansweredFlag(rawTurn);
  switch (flag.kind) {
    case 'value':
      return { unanswered: flag.value, source: 'flag', flagInvalid: false };
    case 'absent':
      return { unanswered: inferUnanswered(rawTurn.answer), source: 'inferred', flagInvalid: false };
    case 'invalid':
      return { unanswered: inferUnanswered(rawTurn.answer), source: 'inferred', flagInvalid: true };
  }
}
