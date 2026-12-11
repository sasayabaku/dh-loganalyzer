import { describe, expect, it } from 'vitest';
import { fixtureText } from './__fixtures__/fixtures';
import { setExpectedAnswerInJsonl } from './expectedAnswerEdit';
import { normalizeSession } from './normalizeSession';
import { parseJsonl } from './parseJsonl';

// expected-answer.jsonl（合成）: 1 行目 session、2〜5 行目 turn 1〜4、6 行目 session_end。LF・末尾改行あり。
// turn 1: キーなし。answer 本文に "expected_answer":"x" という文字列、ネストした meta.expected_answer を含む
// turn 2: 途中のキーに expected_answer: "既存の期待"
// turn 3: expected_answer: null / turn 4: expected_answer: 123（不正な型）
const ID = '20261201T060000Z-0000e0a1';
const TEXT = fixtureText('expected-answer');
const lines = (text: string): string[] => text.split('\n');

function edit(text: string, turnIndex: number, value: string) {
  const result = setExpectedAnswerInJsonl(text, { sessionId: ID, turnIndex }, value);
  if (!result.ok) throw new Error(`編集に失敗: ${result.error}`);
  return result;
}

/** 対象行以外が 1 文字も変わっていないこと */
function expectOnlyLineChanged(before: string, after: string, lineNo: number): void {
  const b = lines(before);
  const a = lines(after);
  expect(a).toHaveLength(b.length);
  a.forEach((l, i) => {
    if (i !== lineNo - 1) expect(l).toBe(b[i]);
  });
}

describe('setExpectedAnswerInJsonl: キーが無い行', () => {
  it('閉じ括弧の直前に ,"expected_answer":<JSON 文字列> を挿入し、ほかのバイトは変えない', () => {
    const result = edit(TEXT, 1, '正しい回答');
    expect(result.action).toBe('added');
    expect(result.line).toBe(2);
    const before = lines(TEXT)[1]!;
    const after = lines(result.text)[1]!;
    expect(after).toBe(`${before.slice(0, -1)},"expected_answer":"正しい回答"}`);
    expectOnlyLineChanged(TEXT, result.text, 2);
    // 0.0 が 0 に変わっていない・answer 本文中の同名文字列やネストしたキーは触らない
    expect(after).toContain('"score":0.0');
    expect(after).toContain('"answer":"本文に \\"expected_answer\\":\\"x\\" を含む回答"');
    expect(after).toContain('"meta":{"expected_answer":"nested"}');
    expect(result.text.endsWith('\n')).toBe(true);
  });

  it('引用符・改行・バックスラッシュ・絵文字は JSON としてエスケープされ、読み戻すと同じ値', () => {
    const value = '「"引用"」\n2 行目\\ 😀 </script>';
    const result = edit(TEXT, 1, value);
    const parsed = JSON.parse(lines(result.text)[1]!) as Record<string, unknown>;
    expect(parsed.expected_answer).toBe(value);
    expect(lines(result.text)).toHaveLength(lines(TEXT).length); // 値の改行で行が増えない
  });

  it('CRLF・末尾改行なし・BOM 付きのファイルでも改行コードと BOM を保持する', () => {
    const crlf = `﻿${TEXT.replace(/\n/g, '\r\n').replace(/\r\n$/, '')}`;
    const result = edit(crlf, 1, '値');
    expect(result.text.startsWith('﻿')).toBe(true);
    expect(result.text.endsWith('}')).toBe(true);
    expect(result.text.match(/\r\n/g)).toHaveLength(5);
    expect(result.text.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    const before = crlf.split('\r\n');
    const after = result.text.split('\r\n');
    expect(after[1]).toBe(`${before[1]!.slice(0, -1)},"expected_answer":"値"}`);
    expect(after.filter((_, i) => i !== 1)).toEqual(before.filter((_, i) => i !== 1));
  });

  it('キーの後ろに空白がある行でもトップレベルの閉じ括弧の直前に入れる', () => {
    const text = `{"record_type":"turn","session_id":"${ID}","turn_index":7,"answer":"a" }  \n`;
    const result = edit(text, 7, 'v');
    expect(result.text).toBe(`{"record_type":"turn","session_id":"${ID}","turn_index":7,"answer":"a" ,"expected_answer":"v"}  \n`);
  });
});

describe('setExpectedAnswerInJsonl: キーがある行', () => {
  it('トップレベルの値だけを置換し、キーの位置・ほかのフィールドは変えない', () => {
    const result = edit(TEXT, 2, '新しい期待');
    expect(result.action).toBe('replaced');
    expect(lines(result.text)[2]).toBe(lines(TEXT)[2]!.replace('"expected_answer":"既存の期待"', '"expected_answer":"新しい期待"'));
    expectOnlyLineChanged(TEXT, result.text, 3);
  });

  it('null や不正な型の値も文字列で置き換える', () => {
    const r3 = edit(TEXT, 3, 'x');
    expect(lines(r3.text)[3]!.endsWith('"expected_answer":"x"}')).toBe(true);
    const r4 = edit(TEXT, 4, 'y');
    expect(lines(r4.text)[4]!.endsWith('"expected_answer":"y"}')).toBe(true);
  });

  it('answer 本文に同じ文字列がある行に追加してから置換しても、本文は変わらない', () => {
    const added = edit(TEXT, 1, '一回目');
    const replaced = edit(added.text, 1, '二回目');
    expect(replaced.action).toBe('replaced');
    expect(lines(replaced.text)[1]).toBe(lines(added.text)[1]!.replace('"一回目"', '"二回目"'));
    const parsed = JSON.parse(lines(replaced.text)[1]!) as Record<string, unknown>;
    expect(parsed.answer).toBe('本文に "expected_answer":"x" を含む回答');
    expect(parsed.meta).toEqual({ expected_answer: 'nested' });
  });

  it('同じ値なら unchanged でテキストも同一', () => {
    const result = edit(TEXT, 2, '既存の期待');
    expect(result.action).toBe('unchanged');
    expect(result.text).toBe(TEXT);
  });
});

describe('setExpectedAnswerInJsonl: エラー（テキストを返さない）', () => {
  const turn = (index: number, extra = '') =>
    `{"record_type":"turn","session_id":"${ID}","turn_index":${index},"answer":"a"${extra}}`;

  it('該当 turn が無い', () => {
    expect(setExpectedAnswerInJsonl(TEXT, { sessionId: ID, turnIndex: 9 }, 'v')).toEqual({
      ok: false,
      error: 'turn_not_found',
    });
  });

  it('session 行や session_end 行は対象にしない（record_type: "turn" のみ）', () => {
    const text = `{"record_type":"session","session_id":"${ID}","turn_index":1}\n`;
    expect(setExpectedAnswerInJsonl(text, { sessionId: ID, turnIndex: 1 }, 'v')).toEqual({
      ok: false,
      error: 'turn_not_found',
    });
  });

  it('同じ turn_index の行が複数ある', () => {
    const text = `${turn(1)}\n${turn(1)}\n`;
    expect(setExpectedAnswerInJsonl(text, { sessionId: ID, turnIndex: 1 }, 'v')).toEqual({
      ok: false,
      error: 'turn_ambiguous',
    });
  });

  it('該当行の session_id が違う', () => {
    expect(setExpectedAnswerInJsonl(TEXT, { sessionId: '20261201T060000Z-ffffffff', turnIndex: 1 }, 'v')).toEqual({
      ok: false,
      error: 'session_id_mismatch',
    });
  });

  it('トップレベルに expected_answer が 2 つある', () => {
    const text = `${turn(1, ',"expected_answer":"a","expected_answer":"b"')}\n`;
    expect(setExpectedAnswerInJsonl(text, { sessionId: ID, turnIndex: 1 }, 'v')).toEqual({
      ok: false,
      error: 'duplicate_key',
    });
  });

  it('壊れた行（JSON でない行）は対象にせず、そのまま残す', () => {
    const text = `{"record_type":"turn","turn_index":1,\n${turn(1)}\n`;
    const result = edit(text, 1, 'v');
    expect(result.line).toBe(2);
    expect(lines(result.text)[0]).toBe('{"record_type":"turn","turn_index":1,');
  });
});

describe('setExpectedAnswerInJsonl: 読込側との往復', () => {
  it('書き込んだ値が parseJsonl → normalizeSession で Turn.expectedAnswer として読め、警告は増えない', () => {
    const fileName = `${ID}.jsonl`;
    const before = normalizeSession(fileName, parseJsonl(TEXT, fileName).records);
    const text = edit(edit(TEXT, 1, '追加した期待').text, 4, '型を直した期待').text;
    const parsed = parseJsonl(text, fileName);
    expect(parsed.issues).toEqual([]);
    const after = normalizeSession(fileName, parsed.records);
    expect(after.session?.turns.map((t) => t.expectedAnswer)).toEqual([
      '追加した期待',
      '既存の期待',
      undefined,
      '型を直した期待',
    ]);
    // turn 4 の不正な型の警告は解消され、それ以外は同じ
    expect(before.issues.map((i) => i.code)).toEqual(['invalid_expected_answer']);
    expect(after.issues).toEqual([]);
    expect(after.session?.turns.map(({ expectedAnswer: _, ...rest }) => rest)).toEqual(
      before.session?.turns.map(({ expectedAnswer: _, ...rest }) => rest),
    );
  });
});
