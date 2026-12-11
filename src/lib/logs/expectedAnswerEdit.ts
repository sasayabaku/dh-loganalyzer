// JSONL テキストの 1 turn 行の属性（expected_answer・resolved など）を書き換える純関数（開発サーバの保存 API から呼ぶ）。
// 行を JSON.parse → JSON.stringify で書き直すと、0.0 が 0 になる・エスケープが変わる等の差分が出るため、
// 元の文字列は対象行の「その属性の値」「閉じ括弧の直前」または「その属性のメンバー」だけを差し替え、ほかは 1 文字も変えない。
import { EXPECTED_ANSWER_FIELD, type ExpectedAnswerAction, type TurnEditAction } from './expectedAnswer.ts';

export type EditErrorCode =
  /** record_type: "turn" かつ turn_index が一致する行が無い */
  | 'turn_not_found'
  /** 該当する行が複数ある（どれを書き換えるか決められない） */
  | 'turn_ambiguous'
  /** 該当行の session_id が指定と違う（ファイル名と中身の不一致） */
  | 'session_id_mismatch'
  /** 該当行のトップレベルに対象の属性が複数ある */
  | 'duplicate_key'
  /** 書き換え後の行の検証に失敗した（書き込まない） */
  | 'verification_failed';

export type EditResult<A extends TurnEditAction = TurnEditAction> =
  | { ok: true; text: string; action: A; line: number }
  | { ok: false; error: EditErrorCode };

/** 書き込める値。undefined はキーの削除 */
export type TurnFieldValue = string | boolean | undefined;

export interface EditTarget {
  sessionId: string;
  turnIndex: number;
}

type JsonObject = Record<string, unknown>;

const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

/** 行の中身の範囲（改行コードを含まない）。[start, end) */
interface LineSpan {
  start: number;
  end: number;
}

/** 改行コード（LF / CRLF）を除いた各行の範囲。最終行が改行で終わらない場合も 1 行として返す */
function splitLines(text: string): LineSpan[] {
  const lines: LineSpan[] = [];
  let start = text.startsWith('﻿') ? 1 : 0;
  while (start <= text.length) {
    const nl = text.indexOf('\n', start);
    if (nl === -1) {
      if (start < text.length) lines.push({ start, end: text.length });
      break;
    }
    lines.push({ start, end: nl > start && text[nl - 1] === '\r' ? nl - 1 : nl });
    start = nl + 1;
  }
  return lines;
}

/** 行を JSON として読む。JSON でない行（壊れた行・空行）は null（書き換え対象にしない） */
function parseLine(line: string): unknown {
  if (line.trim() === '') return null;
  try {
    return JSON.parse(line);
  } catch (e) {
    if (e instanceof SyntaxError) return null;
    throw e;
  }
}

// ---------------------------------------------------------------------------
// トップレベルのメンバーの位置を求める（JSON.parse に通った行だけを対象にする）
// ---------------------------------------------------------------------------

interface Member {
  key: string;
  /** キーの開始位置（"） */
  keyStart: number;
  /** 値の範囲 [valueStart, valueEnd) */
  valueStart: number;
  valueEnd: number;
}

interface ObjectLayout {
  members: Member[];
  /** トップレベルの閉じ括弧 } の位置 */
  close: number;
}

const isJsonWhitespace = (c: string | undefined): boolean => c === ' ' || c === '\t' || c === '\n' || c === '\r';

function skipWhitespace(s: string, i: number): number {
  while (isJsonWhitespace(s[i])) i++;
  return i;
}

/** s[i] が " の文字列リテラルの直後の位置 */
function skipString(s: string, i: number): number {
  let j = i + 1;
  while (j < s.length && s[j] !== '"') j += s[j] === '\\' ? 2 : 1;
  return j + 1;
}

/** s[i] から始まる JSON 値の直後の位置 */
function skipValue(s: string, i: number): number {
  const c = s[i];
  if (c === '"') return skipString(s, i);
  if (c === '{' || c === '[') {
    let depth = 0;
    let j = i;
    while (j < s.length) {
      const d = s[j];
      if (d === '"') {
        j = skipString(s, j);
        continue;
      }
      if (d === '{' || d === '[') depth++;
      else if (d === '}' || d === ']') {
        depth--;
        if (depth === 0) return j + 1;
      }
      j++;
    }
    return j;
  }
  // 数値・true・false・null
  let j = i;
  while (j < s.length && s[j] !== ',' && s[j] !== '}' && s[j] !== ']' && !isJsonWhitespace(s[j])) j++;
  return j;
}

/**
 * トップレベルのオブジェクトのメンバー（キーと値の位置）を求める。
 * 入力は JSON.parse 済みのオブジェクト行である前提。想定外の構造なら null。
 * 文字列の中身（answer 本文など）やネストしたオブジェクトのキーは対象にしない。
 */
function scanTopLevel(s: string): ObjectLayout | null {
  let i = skipWhitespace(s, 0);
  if (s[i] !== '{') return null;
  i = skipWhitespace(s, i + 1);
  const members: Member[] = [];
  if (s[i] === '}') return { members, close: i };
  for (;;) {
    if (s[i] !== '"') return null;
    const keyStart = i;
    const keyEnd = skipString(s, i);
    const key: unknown = JSON.parse(s.slice(i, keyEnd));
    if (typeof key !== 'string') return null;
    i = skipWhitespace(s, keyEnd);
    if (s[i] !== ':') return null;
    const valueStart = skipWhitespace(s, i + 1);
    const valueEnd = skipValue(s, valueStart);
    members.push({ key, keyStart, valueStart, valueEnd });
    i = skipWhitespace(s, valueEnd);
    if (s[i] === ',') {
      i = skipWhitespace(s, i + 1);
      continue;
    }
    return s[i] === '}' ? { members, close: i } : null;
  }
}

// ---------------------------------------------------------------------------
// 検証
// ---------------------------------------------------------------------------

function jsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v, i) => jsonEqual(v, b[i]));
  if (isObject(a)) {
    if (!isObject(b)) return false;
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k, i) => k === kb[i] && jsonEqual(a[k], b[k]));
  }
  return false;
}

/** 書き換え後の行が JSON として読め、対象以外のフィールドが元と同値で、値が指定どおり（削除ならキーが無い）か */
function verifyEditedLine(before: JsonObject, editedLine: string, field: string, value: TurnFieldValue): boolean {
  const after = parseLine(editedLine);
  if (!isObject(after)) return false;
  if (value === undefined ? Object.hasOwn(after, field) : after[field] !== value) return false;
  const omit = (o: JsonObject): JsonObject => Object.fromEntries(Object.entries(o).filter(([k]) => k !== field));
  return jsonEqual(omit(before), omit(after));
}

/**
 * line から members[index] のメンバー（キー・値と、区切りのカンマ 1 つ）を取り除く。
 * 前にメンバーがあれば「前の値の直後〜この値の直後」、先頭なら「このキー〜次のキーの直前」、唯一なら「キー〜値」を消す。
 */
function removeMember(line: string, members: readonly Member[], index: number): string {
  const m = members[index]!;
  const prev = members[index - 1];
  if (prev !== undefined) return line.slice(0, prev.valueEnd) + line.slice(m.valueEnd);
  const next = members[index + 1];
  if (next !== undefined) return line.slice(0, m.keyStart) + line.slice(next.keyStart);
  return line.slice(0, m.keyStart) + line.slice(m.valueEnd);
}

// ---------------------------------------------------------------------------
// 本体
// ---------------------------------------------------------------------------

/**
 * JSONL テキストの、record_type: "turn" かつ turn_index が一致する行のトップレベルの属性 field を書き換える。
 * - value が undefined ならキーを削除する（元から無ければ unchanged）
 * - キーが無ければ、トップレベルの閉じ括弧の直前に `,"<field>":<JSON 値>` を挿入する
 * - キーがあれば、トップレベルの値だけを置換する（文字列の中やネストしたオブジェクトの同名キーは触らない）
 * - 対象行以外・改行コード（LF / CRLF）・末尾改行・BOM はそのまま
 * - 対象が無い / 複数ある、session_id が違う、書き換え後の行の検証に失敗した場合はエラー（text を返さない）
 * 値の検証は呼び出し側（parseExpectedAnswerRequest・parseResolvedRequest）で済ませておくこと。
 */
export function setTurnFieldInJsonl(
  text: string,
  target: EditTarget,
  field: string,
  value: TurnFieldValue,
): EditResult {
  const candidates: Array<{ span: LineSpan; lineNo: number; record: JsonObject }> = [];
  splitLines(text).forEach((span, i) => {
    const record = parseLine(text.slice(span.start, span.end));
    if (isObject(record) && record.record_type === 'turn' && record.turn_index === target.turnIndex) {
      candidates.push({ span, lineNo: i + 1, record });
    }
  });

  const found = candidates[0];
  if (found === undefined) return { ok: false, error: 'turn_not_found' };
  if (candidates.length > 1) return { ok: false, error: 'turn_ambiguous' };
  if (found.record.session_id !== target.sessionId) return { ok: false, error: 'session_id_mismatch' };

  const line = text.slice(found.span.start, found.span.end);
  const layout = scanTopLevel(line);
  if (layout === null) return { ok: false, error: 'verification_failed' };

  const existing = layout.members.filter((m) => m.key === field);
  if (existing.length > 1) return { ok: false, error: 'duplicate_key' };

  const current = existing[0];
  let edited: string;
  let action: TurnEditAction;
  if (value === undefined) {
    edited = current === undefined ? line : removeMember(line, layout.members, layout.members.indexOf(current));
    action = current === undefined ? 'unchanged' : 'removed';
  } else if (current !== undefined) {
    edited = line.slice(0, current.valueStart) + JSON.stringify(value) + line.slice(current.valueEnd);
    action = edited === line ? 'unchanged' : 'replaced';
  } else {
    const separator = layout.members.length > 0 ? ',' : '';
    edited = `${line.slice(0, layout.close)}${separator}${JSON.stringify(field)}:${JSON.stringify(value)}${line.slice(layout.close)}`;
    action = 'added';
  }

  if (!verifyEditedLine(found.record, edited, field, value)) return { ok: false, error: 'verification_failed' };

  return {
    ok: true,
    text: text.slice(0, found.span.start) + edited + text.slice(found.span.end),
    action,
    line: found.lineNo,
  };
}

/**
 * 該当 turn 行に expected_answer を書き込む（setTurnFieldInJsonl の expected_answer 版）。
 * 値の検証（空・長さ）は呼び出し側（parseExpectedAnswerRequest）で済ませておくこと。
 */
export function setExpectedAnswerInJsonl(
  text: string,
  target: EditTarget,
  value: string,
): EditResult<ExpectedAnswerAction> {
  const result = setTurnFieldInJsonl(text, target, EXPECTED_ANSWER_FIELD, value);
  if (!result.ok) return result;
  // 値を指定した書き込みは removed にならない
  if (result.action === 'removed') return { ok: false, error: 'verification_failed' };
  return { ...result, action: result.action };
}
