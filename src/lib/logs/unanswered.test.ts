import { describe, expect, it } from 'vitest';
import type { RawTurn } from './rawTypes';
import { inferUnanswered, readUnansweredFlag, resolveUnanswered } from './unanswered';

const rawTurn = (answer: string, extra: Record<string, unknown> = {}): RawTurn =>
  ({
    record_type: 'turn',
    doc_path: 'sessions/x/turns/000001',
    schema_version: 1,
    session_id: 'x',
    turn_index: 1,
    created_at: '2026-12-01T00:00:00Z',
    mode: 'm',
    user_text: 'q',
    answer,
    speech: answer,
    moderation: { applied: false, judged: false, unsafe: false, category: '', label: 'unknown', score: 0, replaced: false },
    ...extra,
  }) as RawTurn;

describe('inferUnanswered', () => {
  it.each(['その件はお答えいたしかねます。', '分かりかねます。', 'そちらのご案内はございません。'])(
    '回答不可の文言を含む: %s',
    (answer) => {
      expect(inferUnanswered(answer)).toBe(true);
    },
  );

  it.each(['ほかにご用件はございますでしょうか。', 'お探しの売場はございますか。'])('「ございます」系は非該当: %s', (answer) => {
    expect(inferUnanswered(answer)).toBe(false);
  });
});

describe('readUnansweredFlag', () => {
  it('boolean はその値', () => {
    expect(readUnansweredFlag({ unanswered: true })).toEqual({ kind: 'value', value: true });
    expect(readUnansweredFlag({ unanswered: false })).toEqual({ kind: 'value', value: false });
  });

  it('キー無し / undefined / null は absent', () => {
    expect(readUnansweredFlag({})).toEqual({ kind: 'absent' });
    expect(readUnansweredFlag({ unanswered: undefined })).toEqual({ kind: 'absent' });
    expect(readUnansweredFlag({ unanswered: null })).toEqual({ kind: 'absent' });
  });

  it.each([['true'], ['yes'], [1], [0], [{}], [[]]])('boolean 以外は invalid: %j', (value) => {
    expect(readUnansweredFlag({ unanswered: value })).toEqual({ kind: 'invalid' });
  });
});

describe('resolveUnanswered', () => {
  it('フラグ false は本文が該当してもフラグが勝つ', () => {
    expect(resolveUnanswered(rawTurn('申し訳ございません。', { unanswered: false }))).toEqual({
      unanswered: false,
      source: 'flag',
      flagInvalid: false,
    });
  });

  it('フラグ "yes"（不正な型）は本文推定に倒し flagInvalid', () => {
    expect(resolveUnanswered(rawTurn('申し訳ございません。', { unanswered: 'yes' }))).toEqual({
      unanswered: true,
      source: 'inferred',
      flagInvalid: true,
    });
  });

  it('フラグなしは本文推定（flagInvalid なし）', () => {
    expect(resolveUnanswered(rawTurn('3階にございます。'))).toEqual({
      unanswered: false,
      source: 'inferred',
      flagInvalid: false,
    });
  });
});
