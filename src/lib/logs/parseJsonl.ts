import type { LogIssue } from '../../types/session';
import type { RawRecord } from './rawTypes';

export interface ParseResult {
  records: RawRecord[];
  issues: LogIssue[];
}

type JsonObject = Record<string, unknown>;

const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === 'string';
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isInteger = (v: unknown): v is number => Number.isInteger(v);
const isBoolean = (v: unknown): v is boolean => typeof v === 'boolean';
const isDateString = (v: unknown): v is string => isString(v) && !Number.isNaN(Date.parse(v));

function isValidModeration(v: unknown): boolean {
  return (
    isObject(v) &&
    isBoolean(v.applied) &&
    isBoolean(v.judged) &&
    isBoolean(v.unsafe) &&
    isBoolean(v.replaced) &&
    isString(v.category) &&
    isString(v.label) &&
    isNumber(v.score)
  );
}

function isValidSession(o: JsonObject): boolean {
  return (
    isString(o.doc_path) &&
    isNumber(o.schema_version) &&
    isString(o.session_id) &&
    isString(o.mode) &&
    isString(o.output_mode) &&
    isString(o.session_class) &&
    isString(o.gemini_model) &&
    isDateString(o.started_at)
  );
}

// 回答不可フラグ・claude 属性（任意）はここでは検証しない。検証は unanswered.ts / claudeFlag.ts が行う。
function isValidTurn(o: JsonObject): boolean {
  return (
    isString(o.doc_path) &&
    isNumber(o.schema_version) &&
    isString(o.session_id) &&
    isInteger(o.turn_index) &&
    isDateString(o.created_at) &&
    isString(o.mode) &&
    isString(o.user_text) &&
    isString(o.answer) &&
    isString(o.speech) &&
    isValidModeration(o.moderation)
  );
}

function isValidSessionEnd(o: JsonObject): boolean {
  return (
    isString(o.doc_path) && isDateString(o.ended_at) && isInteger(o.turn_count) && isString(o.end_reason)
  );
}

const VALIDATORS: Record<RawRecord['record_type'], (o: JsonObject) => boolean> = {
  session: isValidSession,
  turn: isValidTurn,
  session_end: isValidSessionEnd,
};

const isKnownRecordType = (v: string): v is RawRecord['record_type'] => Object.hasOwn(VALIDATORS, v);

/**
 * JSONL テキストを行単位でパースし、型の整った RawRecord だけを返す。
 * 不正な行はスキップして LogIssue に記録する（1 行の不具合でファイル全体を止めない）。
 * 未知フィールドは削らず、パースした元オブジェクトをそのまま返す。
 */
export function parseJsonl(text: string, fileName: string): ParseResult {
  const records: RawRecord[] = [];
  const issues: LogIssue[] = [];
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);

  let lastContentIndex = -1;
  lines.forEach((l, i) => {
    if (l.trim() !== '') lastContentIndex = i;
  });

  lines.forEach((line, i) => {
    if (line.trim() === '') return;
    const lineNo = i + 1;

    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch (e) {
      if (!(e instanceof SyntaxError)) throw e;
      issues.push(
        i === lastContentIndex
          ? { file: fileName, line: lineNo, severity: 'warn', code: 'truncated_last_line' }
          : { file: fileName, line: lineNo, severity: 'error', code: 'invalid_json' },
      );
      return;
    }

    if (!isObject(value) || !isString(value.record_type)) {
      issues.push({ file: fileName, line: lineNo, severity: 'error', code: 'invalid_record' });
      return;
    }
    const recordType = value.record_type;
    if (!isKnownRecordType(recordType)) {
      issues.push({ file: fileName, line: lineNo, severity: 'warn', code: 'unknown_record_type' });
      return;
    }
    if (!VALIDATORS[recordType](value)) {
      issues.push({ file: fileName, line: lineNo, severity: 'error', code: 'invalid_record' });
      return;
    }
    // 必須フィールドは上の型ガードで検証済み。未知フィールドを保持するため元オブジェクトを返す
    records.push(value as unknown as RawRecord);
  });

  return { records, issues };
}
