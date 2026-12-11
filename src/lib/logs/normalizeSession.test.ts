import { describe, expect, it } from 'vitest';
import { fixtureText, type FixtureName } from './__fixtures__/fixtures';
import { normalizeSession } from './normalizeSession';
import { parseJsonl } from './parseJsonl';
import type { RawRecord, RawSession, RawSessionEnd, RawTurn } from './rawTypes';

function normalizeFixture(name: FixtureName) {
  const fileName = `${name}.jsonl`;
  const parsed = parseJsonl(fixtureText(name), fileName);
  expect(parsed.issues).toEqual([]);
  return normalizeSession(fileName, parsed.records);
}

// ---- 個別ケース用の合成レコード ----
const ID = '20261201T000000Z-0000beef';
const FILE = `${ID}.jsonl`;
const MOD = { applied: false, judged: false, unsafe: false, category: '', label: 'unknown', score: 0, replaced: false };

const rawSession = (over: Partial<RawSession> = {}): RawSession => ({
  record_type: 'session',
  doc_path: `sessions/${ID}`,
  schema_version: 1,
  session_id: ID,
  mode: 'デパート',
  output_mode: 'text',
  session_class: 'C',
  gemini_model: 'model-x',
  started_at: '2026-12-01T00:00:00.000000+00:00',
  ...over,
});
const rawTurn = (index: number, createdAt: string, over: Partial<RawTurn> = {}): RawTurn => ({
  record_type: 'turn',
  doc_path: `sessions/${ID}/turns/${String(index).padStart(6, '0')}`,
  schema_version: 1,
  session_id: ID,
  turn_index: index,
  created_at: createdAt,
  mode: 'デパート',
  user_text: `q${index}`,
  answer: `a${index}`,
  speech: `a${index}`,
  moderation: MOD,
  ...over,
});
const rawEnd = (over: Partial<RawSessionEnd> = {}): RawSessionEnd => ({
  record_type: 'session_end',
  doc_path: `sessions/${ID}`,
  ended_at: '2026-12-01T00:01:00.000000+00:00',
  turn_count: 0,
  end_reason: 'closed',
  ...over,
});

describe('normalizeSession: fixture', () => {
  it('idle_timeout・turn 7（フラグなし、うち 3 件が回答不可文言）', () => {
    const { session, issues } = normalizeFixture('idle-timeout-7turns');
    expect(session).toMatchObject({
      turnCount: 7,
      unansweredCount: 3,
      unansweredEstimated: true,
      durationSec: 203,
      endReason: 'idle_timeout',
      unsafeCount: 0,
      mode: 'デパート',
      model: 'gemini-3.8-live',
    });
    expect(session?.turns.map((t) => t.unanswered)).toEqual([false, false, false, false, true, true, true]);
    expect(issues).toEqual([]);
  });

  it('closed・turn 1（フラグなし、非該当）', () => {
    const { session, issues } = normalizeFixture('closed-1turn');
    expect(session).toMatchObject({
      turnCount: 1,
      unansweredCount: 0,
      unansweredEstimated: true,
      durationSec: 21,
      endReason: 'closed',
    });
    expect(issues).toEqual([]);
  });

  it('turn 0: 推定 turn が無いので unansweredEstimated は false', () => {
    const { session, issues } = normalizeFixture('empty-turns');
    expect(session).toMatchObject({
      turnCount: 0,
      unansweredCount: 0,
      unansweredEstimated: false,
      durationSec: 22,
      endReason: 'closed',
    });
    expect(session?.turns).toEqual([]);
    expect(issues).toEqual([]);
  });

  it('normal.jsonl（フラグなし、answer 1 件が該当）', () => {
    const { session, issues } = normalizeFixture('normal');
    expect(session).toMatchObject({ turnCount: 3, unansweredCount: 1, unansweredEstimated: true });
    expect(issues).toEqual([]);
  });

  it('flag-all.jsonl: フラグが本文推定より優先される', () => {
    const { session, issues } = normalizeFixture('flag-all');
    expect(session).toMatchObject({ turnCount: 3, unansweredCount: 2, unansweredEstimated: false });
    expect(session?.turns.map((t) => [t.unanswered, t.unansweredSource])).toEqual([
      [true, 'flag'],
      [false, 'flag'],
      [true, 'flag'],
    ]);
    expect(issues).toEqual([]);
  });

  it('flag-mixed.jsonl: turn ごとにフラグ / 推定を切り替える', () => {
    const { session, issues } = normalizeFixture('flag-mixed');
    expect(session).toMatchObject({ turnCount: 4, unansweredCount: 2, unansweredEstimated: true });
    expect(session?.turns.map((t) => [t.unanswered, t.unansweredSource])).toEqual([
      [true, 'flag'],
      [true, 'inferred'],
      [false, 'flag'],
      [false, 'inferred'],
    ]);
    expect(issues).toEqual([]);
  });

  it('flag-invalid.jsonl: 不正な型は警告して推定に倒す。null は issue なし', () => {
    const { session, issues } = normalizeFixture('flag-invalid');
    expect(session).toMatchObject({ turnCount: 4, unansweredCount: 2, unansweredEstimated: true });
    expect(session?.turns.map((t) => [t.unanswered, t.unansweredSource])).toEqual([
      [true, 'inferred'],
      [false, 'inferred'],
      [false, 'inferred'],
      [true, 'flag'],
    ]);
    expect(issues).toEqual([
      { file: 'flag-invalid.jsonl', turnIndex: 1, severity: 'warn', code: 'invalid_unanswered_flag' },
      { file: 'flag-invalid.jsonl', turnIndex: 2, severity: 'warn', code: 'invalid_unanswered_flag' },
    ]);
    // issue にフラグの値（"yes" / 1）が含まれない
    expect(JSON.stringify(issues)).not.toMatch(/yes|"value"/);
  });

  it('claude-flag.jsonl: boolean だけを採用し、null は未指定、不正な型は警告して無視する（回答不可には影響しない）', () => {
    const { session, issues } = normalizeFixture('claude-flag');
    expect(session?.turns.map((t) => t.claude)).toEqual([false, true, undefined, undefined, undefined]);
    expect(session?.turns.map((t) => 'claude' in t)).toEqual([true, true, false, false, false]);
    expect(session).toMatchObject({ unansweredCount: 0 });
    expect(issues).toEqual([{ file: 'claude-flag.jsonl', turnIndex: 5, severity: 'warn', code: 'invalid_claude_flag' }]);
    expect(JSON.stringify(issues)).not.toContain('"false"');
  });

  it('expected-answer.jsonl: 文字列だけを expectedAnswer にし、null は未指定、不正な型は警告して無視する', () => {
    const { session, issues } = normalizeFixture('expected-answer');
    expect(session?.turns.map((t) => t.expectedAnswer)).toEqual([undefined, '既存の期待', undefined, undefined]);
    expect(session?.turns.map((t) => 'expectedAnswer' in t)).toEqual([false, true, false, false]);
    // ボットの回答（answer）は期待する回答と別に保持される
    expect(session?.turns[1]?.answer).toBe('回答2');
    // 保存 API のテストにも使うため session_id は実形式（ファイル名と違うので session_id_mismatch が出る）
    expect(issues).toEqual([
      { file: 'expected-answer.jsonl', severity: 'warn', code: 'session_id_mismatch' },
      { file: 'expected-answer.jsonl', turnIndex: 4, severity: 'warn', code: 'invalid_expected_answer' },
    ]);
    expect(JSON.stringify(issues)).not.toContain('123');
  });

  it('session_end なし: in_progress、継続時間は最終 turn − started_at（四捨五入）', () => {
    const { session, issues } = normalizeFixture('no-session-end');
    expect(session).toMatchObject({ turnCount: 2, durationSec: 46, endReason: 'in_progress' });
    expect(session?.endedAt).toBeUndefined();
    expect(issues).toEqual([]);
  });

  it('時刻は toISOString で正規化する', () => {
    const { session } = normalizeFixture('idle-timeout-7turns');
    expect(session?.startedAt).toBe('2026-12-01T08:00:00.100Z');
    expect(session?.endedAt).toBe('2026-12-01T08:03:23.226Z');
    expect(session?.turns[0]?.createdAt).toBe('2026-12-01T08:00:15.000Z');
  });
});

describe('normalizeSession: 個別ケース', () => {
  it('turn_count が実 turn 数と不一致なら turn_count_mismatch（turnCount は実数）', () => {
    const { session, issues } = normalizeSession(FILE, [
      rawSession(),
      rawTurn(1, '2026-12-01T00:00:10Z'),
      rawEnd({ turn_count: 2 }),
    ]);
    expect(session?.turnCount).toBe(1);
    expect(issues).toEqual([{ file: FILE, severity: 'warn', code: 'turn_count_mismatch' }]);
  });

  it('未知の end_reason は unknown + endReasonRaw', () => {
    const { session, issues } = normalizeSession(FILE, [rawSession(), rawEnd({ end_reason: 'x' })]);
    expect(session?.endReason).toBe('unknown');
    expect(session?.endReasonRaw).toBe('x');
    expect(issues).toEqual([]);
  });

  it('既知の end_reason では endReasonRaw を持たない', () => {
    const { session } = normalizeSession(FILE, [rawSession(), rawEnd()]);
    expect(session && 'endReasonRaw' in session).toBe(false);
  });

  it('ended_at < started_at は durationSec 0 + negative_duration', () => {
    const { session, issues } = normalizeSession(FILE, [rawSession(), rawEnd({ ended_at: '2026-11-30T23:59:00Z' })]);
    expect(session?.durationSec).toBe(0);
    expect(issues).toEqual([{ file: FILE, severity: 'warn', code: 'negative_duration' }]);
  });

  it('session 行が無ければ session: null + missing_session（error）', () => {
    const records: RawRecord[] = [rawTurn(1, '2026-12-01T00:00:10Z'), rawEnd({ turn_count: 1 })];
    expect(normalizeSession(FILE, records)).toEqual({
      session: null,
      issues: [{ file: FILE, severity: 'error', code: 'missing_session' }],
    });
  });

  it('session が複数なら先頭を採用し duplicate_session', () => {
    const { session, issues } = normalizeSession(FILE, [rawSession(), rawSession({ mode: '別モード' }), rawEnd()]);
    expect(session?.mode).toBe('デパート');
    expect(issues).toEqual([{ file: FILE, severity: 'warn', code: 'duplicate_session' }]);
  });

  it('session_end が複数なら最後を採用し duplicate_session_end', () => {
    const { session, issues } = normalizeSession(FILE, [
      rawSession(),
      rawEnd({ end_reason: 'idle_timeout', ended_at: '2026-12-01T00:00:30Z' }),
      rawEnd({ end_reason: 'closed', ended_at: '2026-12-01T00:01:00Z' }),
    ]);
    expect(session).toMatchObject({ endReason: 'closed', durationSec: 60, endedAt: '2026-12-01T00:01:00.000Z' });
    expect(issues).toEqual([{ file: FILE, severity: 'warn', code: 'duplicate_session_end' }]);
  });

  it('turn は turn_index 昇順に整列し、重複は後勝ち + duplicate_turn_index', () => {
    const { session, issues } = normalizeSession(FILE, [
      rawSession(),
      rawTurn(2, '2026-12-01T00:00:20Z'),
      rawTurn(1, '2026-12-01T00:00:10Z'),
      rawTurn(2, '2026-12-01T00:00:30Z', { answer: 'later' }),
      rawEnd({ turn_count: 2 }),
    ]);
    expect(session?.turns.map((t) => [t.index, t.answer])).toEqual([
      [1, 'a1'],
      [2, 'later'],
    ]);
    expect(issues).toEqual([{ file: FILE, turnIndex: 2, severity: 'warn', code: 'duplicate_turn_index' }]);
  });

  it('session_id とファイル名の不一致・schema_version ≠ 1 は警告のみで読み込みは継続', () => {
    const { session, issues } = normalizeSession('other.jsonl', [rawSession({ schema_version: 2 }), rawEnd()]);
    expect(session?.id).toBe(ID);
    expect(issues.map((i) => i.code)).toEqual(['session_id_mismatch', 'unsupported_schema_version']);
  });

  it('moderation.unsafe の turn 数を unsafeCount に集計する', () => {
    const { session } = normalizeSession(FILE, [
      rawSession(),
      rawTurn(1, '2026-12-01T00:00:10Z', { moderation: { ...MOD, unsafe: true } }),
      rawTurn(2, '2026-12-01T00:00:20Z'),
      rawEnd({ turn_count: 2 }),
    ]);
    expect(session?.unsafeCount).toBe(1);
    expect(session?.turns.map((t) => t.unsafe)).toEqual([true, false]);
  });

  it('session_end も turn も無ければ in_progress・durationSec 0', () => {
    const { session, issues } = normalizeSession(FILE, [rawSession()]);
    expect(session).toMatchObject({ endReason: 'in_progress', durationSec: 0, turnCount: 0 });
    expect(issues).toEqual([]);
  });
});
