import { describe, expect, it } from 'vitest';
import { fixtureText } from './__fixtures__/fixtures';
import { parseJsonl } from './parseJsonl';

const recordTypes = (text: string, name: string) => parseJsonl(text, name).records.map((r) => r.record_type);

describe('parseJsonl: fixture', () => {
  it('normal.jsonl: 5 レコード・issue なし', () => {
    const { records, issues } = parseJsonl(fixtureText('normal'), 'normal.jsonl');
    expect(records.map((r) => r.record_type)).toEqual(['session', 'turn', 'turn', 'turn', 'session_end']);
    expect(issues).toEqual([]);
  });

  it('empty-turns.jsonl: 2 レコード・issue なし', () => {
    const { records, issues } = parseJsonl(fixtureText('empty-turns'), 'empty-turns.jsonl');
    expect(records.map((r) => r.record_type)).toEqual(['session', 'session_end']);
    expect(issues).toEqual([]);
  });

  it('no-session-end.jsonl: 3 レコード・issue なし', () => {
    const { records, issues } = parseJsonl(fixtureText('no-session-end'), 'no-session-end.jsonl');
    expect(records.map((r) => r.record_type)).toEqual(['session', 'turn', 'turn']);
    expect(issues).toEqual([]);
  });

  it('broken.jsonl: BOM を除去し、不正行をスキップして物理行番号付きの issue を出す', () => {
    const text = fixtureText('broken');
    expect(text.startsWith('﻿')).toBe(true); // fixture 自体が BOM 付きであることの前提確認
    const { records, issues } = parseJsonl(text, 'broken.jsonl');
    expect(records.map((r) => r.record_type)).toEqual(['session', 'turn', 'turn']);
    expect(issues).toEqual([
      { file: 'broken.jsonl', line: 3, severity: 'error', code: 'invalid_json' },
      { file: 'broken.jsonl', line: 5, severity: 'warn', code: 'unknown_record_type' },
      { file: 'broken.jsonl', line: 7, severity: 'warn', code: 'truncated_last_line' },
    ]);
  });

  it('flag-all.jsonl: 5 レコード・issue なし・未知フィールド（フラグ）を削らない', () => {
    const { records, issues } = parseJsonl(fixtureText('flag-all'), 'flag-all.jsonl');
    expect(records).toHaveLength(5);
    expect(issues).toEqual([]);
    const turns = records.filter((r) => r.record_type === 'turn');
    expect(turns.map((t) => (t as unknown as Record<string, unknown>)['unanswered'])).toEqual([true, false, true]);
  });

  it('flag-mixed.jsonl: 6 レコード・issue なし', () => {
    const { records, issues } = parseJsonl(fixtureText('flag-mixed'), 'flag-mixed.jsonl');
    expect(records).toHaveLength(6);
    expect(issues).toEqual([]);
  });

  it('flag-invalid.jsonl: 6 レコード・issue なし（パーサはフラグを検証しない）', () => {
    const { records, issues } = parseJsonl(fixtureText('flag-invalid'), 'flag-invalid.jsonl');
    expect(records).toHaveLength(6);
    expect(issues).toEqual([]);
    const turns = records.filter((r) => r.record_type === 'turn');
    expect(turns.map((t) => (t as unknown as Record<string, unknown>)['unanswered'])).toEqual(['yes', 1, null, true]);
  });
});

describe('parseJsonl: 個別ケース', () => {
  const session = {
    record_type: 'session',
    doc_path: 'sessions/x',
    schema_version: 1,
    session_id: 'x',
    mode: 'm',
    output_mode: 'text',
    session_class: 'c',
    gemini_model: 'g',
    started_at: '2026-12-01T00:00:00.000000+00:00',
  };

  it('CRLF 改行と末尾の空行を扱える', () => {
    const text = `${JSON.stringify(session)}\r\n\r\n`;
    expect(recordTypes(text, 'a.jsonl')).toEqual(['session']);
    expect(parseJsonl(text, 'a.jsonl').issues).toEqual([]);
  });

  it('必須フィールドの型が不正・日時が不正なら invalid_record（error）でスキップ', () => {
    const text = [
      JSON.stringify({ ...session, schema_version: '1' }),
      JSON.stringify({ ...session, started_at: 'not-a-date' }),
      JSON.stringify({ record_type: 'session_end', doc_path: 'sessions/x', ended_at: '2026-12-01T00:00:00Z' }),
      JSON.stringify(session),
    ].join('\n');
    const { records, issues } = parseJsonl(text, 'a.jsonl');
    expect(records).toHaveLength(1);
    expect(issues).toEqual([
      { file: 'a.jsonl', line: 1, severity: 'error', code: 'invalid_record' },
      { file: 'a.jsonl', line: 2, severity: 'error', code: 'invalid_record' },
      { file: 'a.jsonl', line: 3, severity: 'error', code: 'invalid_record' },
    ]);
  });

  it('オブジェクト以外・record_type が文字列でない行は invalid_record', () => {
    const text = ['[]', '42', JSON.stringify({ record_type: 1 }), JSON.stringify(session)].join('\n');
    const { issues } = parseJsonl(text, 'a.jsonl');
    expect(issues.map((i) => [i.line, i.code])).toEqual([
      [1, 'invalid_record'],
      [2, 'invalid_record'],
      [3, 'invalid_record'],
    ]);
  });

  it('最終行だけが壊れていれば truncated_last_line（warn）、途中なら invalid_json（error）', () => {
    expect(parseJsonl(`${JSON.stringify(session)}\n{"a":`, 'a.jsonl').issues).toEqual([
      { file: 'a.jsonl', line: 2, severity: 'warn', code: 'truncated_last_line' },
    ]);
    expect(parseJsonl(`{"a":\n${JSON.stringify(session)}\n`, 'a.jsonl').issues).toEqual([
      { file: 'a.jsonl', line: 1, severity: 'error', code: 'invalid_json' },
    ]);
  });

  it('空テキストは records・issues とも空', () => {
    expect(parseJsonl('', 'a.jsonl')).toEqual({ records: [], issues: [] });
  });
});
