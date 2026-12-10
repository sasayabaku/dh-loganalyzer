// ログの任意の boolean 属性（turn に付く判定フラグ）の読み取り。型は unknown として扱い、ここで解釈する。

export type FlagRead =
  | { kind: 'absent' } // キー欠落 / undefined / null
  | { kind: 'value'; value: boolean } // boolean（現時点で唯一の有効な型）
  | { kind: 'invalid' }; // 上記以外の型（string / number / object / array 等）

export function readBooleanField(raw: object, field: string): FlagRead {
  const value: unknown = (raw as Record<string, unknown>)[field];
  // null は「ログ側が未判定で出力した」可能性があるため欠落と同じ扱い（issue なし）
  if (value === undefined || value === null) return { kind: 'absent' };
  if (typeof value === 'boolean') return { kind: 'value', value };
  return { kind: 'invalid' };
}
