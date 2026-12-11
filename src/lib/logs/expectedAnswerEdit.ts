// JSONL テキストの 1 turn 行に expected_answer を書き込む純関数（開発サーバの保存 API から呼ぶ）。
// 行を JSON.parse → JSON.stringify で書き直すと、0.0 が 0 になる・エスケープが変わる等の差分が出るため、
// 元の文字列は対象行の「expected_answer の値」または「閉じ括弧の直前」だけを差し替え、ほかは 1 文字も変えない。
import { EXPECTED_ANSWER_FIELD, type ExpectedAnswerAction } from './expectedAnswer.ts';

export type EditErrorCode =
  /** record_type: "turn" かつ turn_index が一致する行が無い */
  | 'turn_not_found'
  /** 該当する行が複数ある（どれを書き換えるか決められない） */
  | 'turn_ambiguous'
  /** 該当行の session_id が指定と違う（ファイル名と中身の不一致） */
  | 'session_id_mismatch'
  /** 該当行のトップレベルに expected_answer が複数ある */
  | 'duplicate_key'
  /** 書き換え後の行の検証に失敗した（書き込まない） */
  | 'verification_failed';

export type EditResult =
  | { ok: true; text: string; action: ExpectedAnswerAction; line: number }
  | { ok: false; error: EditErrorCode };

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
    const keyEnd = skipString(s, i);
    const key: unknown = JSON.parse(s.slice(i, keyEnd));
    if (typeof key !== 'string') return null;
    i = skipWhitespace(s, keyEnd);
    if (s[i] !== ':') return null;
    const valueStart = skipWhitespace(s, i + 1);
    const valueEnd = skipValue(s, valueStart);
    members.push({ key, valueStart, valueEnd });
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

/** 書き換え後の行が JSON として読め、expected_answer 以外のフィールドが元と同値で、値が指定どおりか */
function verifyEditedLine(before: JsonObject, editedLine: string, value: string): boolean {
  const after = parseLine(editedLine);
  if (!isObject(after) || after[EXPECTED_ANSWER_FIELD] !== value) return false;
  const omit = (o: JsonObject): JsonObject =>
    Object.fromEntries(Object.entries(o).filter(([k]) => k !== EXPECTED_ANSWER_FIELD));
  return jsonEqual(omit(before), omit(after));
}

// ---------------------------------------------------------------------------
// 本体
// ---------------------------------------------------------------------------

/**
 * JSONL テキストの、record_type: "turn" かつ turn_index が一致する行に expected_answer を書き込む。
 * - キーが無ければ、トップレベルの閉じ括弧の直前に `,"expected_answer":<JSON 文字列>` を挿入する
 * - キーがあれば、トップレベルの値だけを置換する（文字列の中やネストしたオブジェクトの同名キーは触らない）
 * - 対象行以外・改行コード（LF / CRLF）・末尾改行・BOM はそのまま
 * - 対象が無い / 複数ある、session_id が違う、書き換え後の行の検証に失敗した場合はエラー（text を返さない）
 * 値の検証（空・長さ）は呼び出し側（parseExpectedAnswerRequest）で済ませておくこと。
 */
export function setExpectedAnswerInJsonl(text: string, target: EditTarget, value: string): EditResult {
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

  const existing = layout.members.filter((m) => m.key === EXPECTED_ANSWER_FIELD);
  if (existing.length > 1) return { ok: false, error: 'duplicate_key' };

  const encoded = JSON.stringify(value);
  const current = existing[0];
  let edited: string;
  let action: ExpectedAnswerAction;
  if (current !== undefined) {
    edited = line.slice(0, current.valueStart) + encoded + line.slice(current.valueEnd);
    action = edited === line ? 'unchanged' : 'replaced';
  } else {
    const separator = layout.members.length > 0 ? ',' : '';
    edited = `${line.slice(0, layout.close)}${separator}${JSON.stringify(EXPECTED_ANSWER_FIELD)}:${encoded}${line.slice(layout.close)}`;
    action = 'added';
  }

  if (!verifyEditedLine(found.record, edited, value)) return { ok: false, error: 'verification_failed' };

  return {
    ok: true,
    text: text.slice(0, found.span.start) + edited + text.slice(found.span.end),
    action,
    line: found.lineNo,
  };
}
