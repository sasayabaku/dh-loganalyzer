import { describe, expect, it } from 'vitest';
import type { Session, Turn } from '../../types/session';
import {
  EXPECTED_ANSWER_MAX_LENGTH,
  applyExpectedAnswers,
  isExpectedAnswerErrorCode,
  parseExpectedAnswerRequest,
  readExpectedAnswer,
  turnKey,
} from './expectedAnswer';

const ID = '20261201T060000Z-0000e0a1';

describe('readExpectedAnswer', () => {
  it('文字列だけを値として読む。欠落・null は absent、それ以外の型は invalid', () => {
    expect(readExpectedAnswer({ expected_answer: '期待' })).toEqual({ kind: 'value', value: '期待' });
    expect(readExpectedAnswer({ expected_answer: '' })).toEqual({ kind: 'value', value: '' });
    expect(readExpectedAnswer({})).toEqual({ kind: 'absent' });
    expect(readExpectedAnswer({ expected_answer: null })).toEqual({ kind: 'absent' });
    for (const v of [1, true, {}, ['a']]) expect(readExpectedAnswer({ expected_answer: v })).toEqual({ kind: 'invalid' });
  });

  it('ボットの回答 answer は読まない', () => {
    expect(readExpectedAnswer({ answer: 'ボットの回答' })).toEqual({ kind: 'absent' });
  });
});

describe('parseExpectedAnswerRequest', () => {
  const body = (over: Record<string, unknown> = {}) => ({ sessionId: ID, turnIndex: 1, expectedAnswer: '期待', ...over });

  it('正しい本文はそのまま通す（値の前後の空白も加工しない）', () => {
    expect(parseExpectedAnswerRequest(body({ expectedAnswer: ' 期待\n' }))).toEqual({
      ok: true,
      request: { sessionId: ID, turnIndex: 1, expectedAnswer: ' 期待\n' },
    });
  });

  it('オブジェクトでない本文は invalid_request', () => {
    for (const b of [null, 'x', 1, [body()]]) expect(parseExpectedAnswerRequest(b)).toEqual({ ok: false, error: 'invalid_request' });
  });

  it('session_id は形式どおりのものだけ（パス区切り・相対パスを含むものは拒否）', () => {
    for (const sessionId of ['../x', '..\\x', `${ID}/../a`, `${ID}.jsonl`, ID.toUpperCase(), '', 1, undefined]) {
      expect(parseExpectedAnswerRequest(body({ sessionId }))).toEqual({ ok: false, error: 'invalid_session_id' });
    }
  });

  it('turnIndex は正の整数だけ', () => {
    for (const turnIndex of [0, -1, 1.5, '1', Number.NaN, Number.MAX_SAFE_INTEGER + 1, undefined]) {
      expect(parseExpectedAnswerRequest(body({ turnIndex }))).toEqual({ ok: false, error: 'invalid_turn_index' });
    }
  });

  it('値は文字列のみ。空・空白だけ・上限超えは拒否、上限ちょうどは通す', () => {
    expect(parseExpectedAnswerRequest(body({ expectedAnswer: 1 }))).toEqual({ ok: false, error: 'invalid_request' });
    expect(parseExpectedAnswerRequest(body({ expectedAnswer: '' }))).toEqual({ ok: false, error: 'empty_value' });
    expect(parseExpectedAnswerRequest(body({ expectedAnswer: ' \n\t' }))).toEqual({ ok: false, error: 'empty_value' });
    expect(parseExpectedAnswerRequest(body({ expectedAnswer: 'あ'.repeat(EXPECTED_ANSWER_MAX_LENGTH + 1) }))).toEqual({
      ok: false,
      error: 'value_too_long',
    });
    expect(parseExpectedAnswerRequest(body({ expectedAnswer: 'あ'.repeat(EXPECTED_ANSWER_MAX_LENGTH) })).ok).toBe(true);
  });
});

describe('isExpectedAnswerErrorCode', () => {
  it('既知のコードだけ true', () => {
    expect(isExpectedAnswerErrorCode('turn_not_found')).toBe(true);
    expect(isExpectedAnswerErrorCode('nope')).toBe(false);
    expect(isExpectedAnswerErrorCode(undefined)).toBe(false);
  });
});

describe('applyExpectedAnswers', () => {
  const turn = (index: number): Turn => ({
    index,
    createdAt: '2026-12-01T06:00:00.000Z',
    userText: 'q',
    answer: 'a',
    unsafe: false,
    unanswered: true,
    unansweredSource: 'flag',
  });
  const session = (id: string): Session => ({
    id,
    startedAt: '2026-12-01T06:00:00.000Z',
    durationSec: 1,
    turnCount: 2,
    unansweredCount: 2,
    unsafeCount: 0,
    endReason: 'closed',
    mode: 'm',
    model: 'x',
    turns: [turn(1), turn(2)],
  });

  it('保存した turn だけに値を重ね、関係ないセッション・turn は同じ参照のまま', () => {
    const sessions = [session('A'), session('B')];
    const out = applyExpectedAnswers(sessions, new Map([[turnKey('B', 2), '期待']]));
    expect(out[0]).toBe(sessions[0]);
    expect(out[1]).not.toBe(sessions[1]);
    expect(out[1]!.turns[0]).toBe(sessions[1]!.turns[0]);
    expect(out[1]!.turns[1]!.expectedAnswer).toBe('期待');
    expect(sessions[1]!.turns[1]!.expectedAnswer).toBeUndefined(); // 元のデータは変えない
  });

  it('保存した値が無ければ配列ごと同じ参照', () => {
    const sessions = [session('A')];
    expect(applyExpectedAnswers(sessions, new Map())).toBe(sessions);
  });
});
