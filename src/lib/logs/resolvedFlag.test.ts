import { describe, expect, it } from 'vitest';
import type { Session, Turn } from '../../types/session';
import { setTurnFieldInJsonl } from './expectedAnswerEdit';
import { normalizeSession } from './normalizeSession';
import { parseJsonl } from './parseJsonl';
import { applyResolvedFlags, parseResolvedRequest } from './resolvedFlag';

// 合成データ（実データは使わない）。turn 行の書式は実ログと同じく 1 行 1 オブジェクト・区切りの空白なし
const ID = '20261201T070000Z-0000f1a9';
const FILE = `${ID}.jsonl`;

const turnLine = (index: number, extra = ''): string =>
  `{"record_type":"turn","doc_path":"sessions/${ID}/turns/${index}","schema_version":1,"session_id":"${ID}",` +
  `"turn_index":${index},"created_at":"2026-12-01T07:00:0${index}.000000+00:00","mode":"デパート",` +
  `"user_text":"質問${index}","answer":"回答 \\"resolved\\":true を含む","speech":"","moderation":{"applied":false,"judged":false,` +
  `"unsafe":false,"category":"","label":"unknown","score":0.0,"replaced":false},"meta":{"resolved":"nested"}${extra}}`;

// turn 1: キーなし / turn 2: resolved: true / turn 3: resolved: "yes"（不正な型）
const TEXT = [
  `{"record_type":"session","doc_path":"sessions/${ID}","schema_version":1,"session_id":"${ID}","mode":"デパート","output_mode":"text","session_class":"x","gemini_model":"m","started_at":"2026-12-01T07:00:00.000000+00:00"}`,
  turnLine(1),
  turnLine(2, ',"resolved":true'),
  turnLine(3, ',"resolved":"yes"'),
  `{"record_type":"session_end","doc_path":"sessions/${ID}","ended_at":"2026-12-01T07:01:00.000000+00:00","turn_count":3,"end_reason":"closed"}`,
  '',
].join('\n');

const lines = (text: string): string[] => text.split('\n');

function set(text: string, turnIndex: number, value: boolean | undefined) {
  const result = setTurnFieldInJsonl(text, { sessionId: ID, turnIndex }, 'resolved', value);
  if (!result.ok) throw new Error(`編集に失敗: ${result.error}`);
  return result;
}

describe('setTurnFieldInJsonl: resolved', () => {
  it('キーが無い行に true を追加する。対象行以外・answer 本文・ネストした同名キーは変えない', () => {
    const result = set(TEXT, 1, true);
    expect(result.action).toBe('added');
    expect(lines(result.text)[1]).toBe(`${turnLine(1)}`.replace(/}$/, ',"resolved":true}'));
    expect(lines(result.text).filter((_, i) => i !== 1)).toEqual(lines(TEXT).filter((_, i) => i !== 1));
    expect(lines(result.text)[1]).toContain('"score":0.0');
    expect(lines(result.text)[1]).toContain('"meta":{"resolved":"nested"}');
  });

  it('既に true なら unchanged、不正な型は true で置き換える', () => {
    expect(set(TEXT, 2, true)).toMatchObject({ action: 'unchanged', text: TEXT });
    const r3 = set(TEXT, 3, true);
    expect(r3.action).toBe('replaced');
    expect(lines(r3.text)[3]).toBe(turnLine(3, ',"resolved":true'));
  });

  it('undefined でキーを削除する（元から無ければ unchanged）', () => {
    const r2 = set(TEXT, 2, undefined);
    expect(r2.action).toBe('removed');
    expect(r2.text).toBe(TEXT.replace(turnLine(2, ',"resolved":true'), turnLine(2)));
    expect(set(TEXT, 1, undefined)).toMatchObject({ action: 'unchanged', text: TEXT });
  });

  it('追加 → 削除で元のテキストに戻る（CRLF・BOM も保持）', () => {
    const crlf = `﻿${TEXT.replace(/\n/g, '\r\n')}`;
    expect(set(set(crlf, 1, true).text, 1, undefined).text).toBe(crlf);
  });

  it('先頭・途中・唯一のメンバーの削除でもカンマが崩れない', () => {
    const line = (body: string) => `{${body}}\n`;
    const base = `"record_type":"turn","session_id":"${ID}","turn_index":5`;
    expect(set(line(`"resolved":true, ${base}`), 5, undefined).text).toBe(line(base));
    expect(set(line(`"record_type":"turn", "resolved" : true ,"session_id":"${ID}","turn_index":5`), 5, undefined).text).toBe(
      line(`"record_type":"turn" ,"session_id":"${ID}","turn_index":5`),
    );
    expect(set(line(`${base},"resolved":true`), 5, undefined).text).toBe(line(base));
  });

  it('トップレベルに resolved が複数ある行は duplicate_key で、テキストを返さない', () => {
    const text = `{"record_type":"turn","session_id":"${ID}","turn_index":5,"resolved":true,"resolved":true}\n`;
    expect(setTurnFieldInJsonl(text, { sessionId: ID, turnIndex: 5 }, 'resolved', undefined)).toEqual({
      ok: false,
      error: 'duplicate_key',
    });
  });
});

describe('resolved の読み込み（normalizeSession）', () => {
  it('boolean だけを Turn.resolved にし、不正な型は警告して無視する。書き込み後は警告が消える', () => {
    const before = normalizeSession(FILE, parseJsonl(TEXT, FILE).records);
    expect(before.session?.turns.map((t) => t.resolved)).toEqual([undefined, true, undefined]);
    expect(before.issues).toEqual([{ file: FILE, turnIndex: 3, severity: 'warn', code: 'invalid_resolved_flag' }]);

    const text = set(set(set(TEXT, 1, true).text, 2, undefined).text, 3, true).text;
    const after = normalizeSession(FILE, parseJsonl(text, FILE).records);
    expect(after.session?.turns.map((t) => t.resolved)).toEqual([true, undefined, true]);
    expect(after.issues).toEqual([]);
  });
});

describe('parseResolvedRequest', () => {
  it('正しい本文を受け付ける', () => {
    expect(parseResolvedRequest({ sessionId: ID, turnIndex: 2, resolved: false })).toEqual({
      ok: true,
      request: { sessionId: ID, turnIndex: 2, resolved: false },
    });
  });

  it('session_id・turnIndex・resolved の型を検証する', () => {
    expect(parseResolvedRequest(null)).toEqual({ ok: false, error: 'invalid_request' });
    expect(parseResolvedRequest({ sessionId: '../x', turnIndex: 1, resolved: true })).toEqual({
      ok: false,
      error: 'invalid_session_id',
    });
    expect(parseResolvedRequest({ sessionId: ID, turnIndex: 1.5, resolved: true })).toEqual({
      ok: false,
      error: 'invalid_turn_index',
    });
    expect(parseResolvedRequest({ sessionId: ID, turnIndex: 1, resolved: 'true' })).toEqual({
      ok: false,
      error: 'invalid_request',
    });
  });
});

describe('applyResolvedFlags', () => {
  const turn = (index: number, over: Partial<Turn> = {}): Turn => ({
    index,
    createdAt: '2026-12-01T07:00:00.000Z',
    userText: '',
    answer: '',
    unsafe: false,
    unanswered: true,
    unansweredSource: 'flag',
    ...over,
  });
  const session = (id: string, turns: Turn[]): Session => ({
    id,
    startedAt: '2026-12-01T07:00:00.000Z',
    durationSec: 0,
    turnCount: turns.length,
    unansweredCount: 0,
    unsafeCount: 0,
    endReason: 'closed',
    mode: '',
    model: '',
    turns,
  });

  it('保存した値を該当 turn に重ね、関係のないセッションは同じ参照のまま', () => {
    const other = session('20261201T080000Z-00000000', [turn(1)]);
    const sessions = [session(ID, [turn(1), turn(2, { resolved: true })]), other];
    const saved = new Map([
      [`${ID}#1`, true],
      [`${ID}#2`, false],
    ]);
    const result = applyResolvedFlags(sessions, saved);
    expect(result[0]?.turns.map((t) => t.resolved)).toEqual([true, false]);
    expect(result[1]).toBe(other);
    expect(applyResolvedFlags(sessions, new Map())).toBe(sessions);
  });
});
