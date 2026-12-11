import { describe, expect, it } from 'vitest';
import type { Session, Turn } from '../types/session';
import {
  classifyQa,
  collectErrors,
  computeErrorKpis,
  countByPattern,
  highlightSegments,
  matchesErrorFilter,
  matchesErrorQuery,
  toCsv,
} from './errorAnalysis';

const turn = (index: number, over: Partial<Turn> = {}): Turn => ({
  index,
  createdAt: `2026-12-09T01:00:0${index}.000Z`,
  userText: `質問${index}`,
  answer: '回答します',
  unsafe: false,
  unanswered: false,
  unansweredSource: 'inferred',
  ...over,
});

const session = (id: string, turns: Turn[]): Session => ({
  id,
  startedAt: '2026-12-09T01:00:00.000Z',
  durationSec: 30,
  turnCount: turns.length,
  unansweredCount: turns.filter((t) => t.unanswered).length,
  unsafeCount: 0,
  endReason: 'closed',
  mode: 'デパート',
  model: 'model-x',
  turns,
});

describe('classifyQa', () => {
  it('分類語句ごとにパターンを返し、複数該当もある', () => {
    expect(classifyQa('確認いたしかねます。お近くの係員にお尋ねください', false)).toEqual([
      'cannot_confirm',
      'refer_staff',
    ]);
    expect(classifyQa('当店でお取り扱いがございませんでした', false)).toEqual(['not_handled']);
    expect(classifyQa('係員にお問い合わせください', false)).toEqual(['refer_staff']);
  });

  it('どれにも該当しなければ other', () => {
    expect(classifyQa('申し訳ございません', false)).toEqual(['other']);
    expect(classifyQa('', false)).toEqual(['other']);
  });

  it('claude: false は claude_false に分類し、other にはしない。語句パターンとは併存する', () => {
    expect(classifyQa('ご案内します', true)).toEqual(['claude_false']);
    expect(classifyQa('係員にお尋ねください', true)).toEqual(['refer_staff', 'claude_false']);
  });
});

describe('collectErrors', () => {
  const sessions = [
    session('S-A', [
      turn(1, { unanswered: true, answer: '確認いたしかねます' }),
      turn(2),
      turn(3, { unanswered: true, unansweredSource: 'flag', answer: '別の回答' }),
    ]),
    session('S-B', [turn(1), turn(2, { unanswered: true, createdAt: '2026-12-10T00:00:00.000Z' })]),
    session('S-C', []),
  ];

  it('回答不可の turn だけを新しい順に取り出す（再判定はしない）', () => {
    const items = collectErrors(sessions);
    expect(items.map((qa) => qa.key)).toEqual(['S-B#2', 'S-A#3', 'S-A#1']);
    expect(items[1]).toMatchObject({ unansweredSource: 'flag', estimated: false, patterns: ['other'], question: '質問3' });
    expect(items[2]).toMatchObject({ unansweredSource: 'inferred', estimated: true, patterns: ['cannot_confirm'] });
  });

  it('同時刻はセッションID・turn_index の降順', () => {
    const at = '2026-12-09T05:00:00.000Z';
    const items = collectErrors([
      session('S-1', [turn(1, { unanswered: true, createdAt: at }), turn(2, { unanswered: true, createdAt: at })]),
      session('S-2', [turn(1, { unanswered: true, createdAt: at })]),
    ]);
    expect(items.map((qa) => qa.key)).toEqual(['S-2#1', 'S-1#2', 'S-1#1']);
  });

  it('KPI: 件数・率・該当セッション・推定件数', () => {
    const items = collectErrors(sessions);
    expect(computeErrorKpis(sessions, items)).toEqual({
      count: 3,
      totalTurns: 5,
      rate: '60%',
      sessions: 2,
      totalSessions: 3,
      staff: 0,
      staffRate: '0%',
      claudeFalse: 0,
      claudeFalseRate: '0%',
      estimated: 2,
    });
  });

  it('KPI: 回答不可 0 件なら係員誘導率は –', () => {
    expect(computeErrorKpis([], []).staffRate).toBe('–');
    expect(computeErrorKpis([], []).rate).toBe('–');
  });
});

describe('claude 属性', () => {
  const sessions = [
    session('S-C', [
      turn(1, { claude: false, answer: 'ご案内します' }),
      turn(2, { claude: false, unanswered: true, answer: '確認いたしかねます' }),
      turn(3, { claude: true }),
      turn(4, { claude: true, unanswered: true, answer: '確認いたしかねます' }),
      turn(5),
    ]),
  ];
  const items = collectErrors(sessions);
  const byIndex = (i: number) => items.find((qa) => qa.index === i);

  it('claude: false は回答不可でなくてもエラー。true・欠落は回答不可の判定に従う', () => {
    expect(items.map((qa) => qa.index)).toEqual([4, 2, 1]);
    expect(byIndex(1)).toMatchObject({ unanswered: false, claudeFalse: true, estimated: false, patterns: ['claude_false'] });
  });

  it('claude: false の裏付けがあれば本文推定でも estimated にしない', () => {
    expect(byIndex(2)).toMatchObject({ unanswered: true, claudeFalse: true, estimated: false });
    expect(byIndex(4)).toMatchObject({ claudeFalse: false, estimated: true });
  });

  it('KPI・フィルタ・CSV の判定元', () => {
    const k = computeErrorKpis(sessions, items);
    expect(k).toMatchObject({ count: 3, totalTurns: 5, rate: '60%', claudeFalse: 2, claudeFalseRate: '67%', estimated: 1 });
    expect(items.filter((qa) => matchesErrorFilter(qa, 'claude_false')).map((qa) => qa.index)).toEqual([2, 1]);
    const lines = toCsv(items).split('\r\n');
    expect(lines[1]).toMatch(/"確認できない","本文推定"$/);
    expect(lines[2]).toMatch(/"確認できない \/ claude: false","claude: false \/ 本文推定"$/);
    expect(lines[3]).toMatch(/"claude: false","claude: false"$/);
  });
});

describe('フィルタ・検索・件数', () => {
  const items = collectErrors([
    session('S-X', [
      turn(1, { unanswered: true, answer: '確認いたしかねます。係員にお尋ねください' }),
      turn(2, { unanswered: true, userText: 'Parking?', answer: 'お取り扱いがございません' }),
      turn(3, { unanswered: true, answer: 'できかねます' }),
    ]),
  ]);

  it('countByPattern は複数該当を重複して数える', () => {
    expect(countByPattern(items)).toEqual({ cannot_confirm: 1, not_handled: 1, refer_staff: 1, claude_false: 0, other: 1 });
  });

  it('matchesErrorFilter', () => {
    expect(items.filter((qa) => matchesErrorFilter(qa, 'all'))).toHaveLength(3);
    expect(items.filter((qa) => matchesErrorFilter(qa, 'refer_staff')).map((qa) => qa.index)).toEqual([1]);
    expect(items.filter((qa) => matchesErrorFilter(qa, 'other')).map((qa) => qa.index)).toEqual([3]);
  });

  it('matchesErrorQuery は質問・回答・セッションIDを大文字小文字無視で探す', () => {
    expect(items.filter((qa) => matchesErrorQuery(qa, 'parking')).map((qa) => qa.index)).toEqual([2]);
    expect(items.filter((qa) => matchesErrorQuery(qa, '係員')).map((qa) => qa.index)).toEqual([1]);
    expect(items.filter((qa) => matchesErrorQuery(qa, 's-x'))).toHaveLength(3);
    expect(items.filter((qa) => matchesErrorQuery(qa, '  '))).toHaveLength(3);
  });
});

describe('highlightSegments', () => {
  it('分類語句だけをハイライトし、連結すると元の文に戻る', () => {
    const text = '確認いたしかねます。お近くの係員にお問い合わせください。';
    const segs = highlightSegments(text);
    expect(segs.filter((s) => s.highlight).map((s) => s.text)).toEqual(['いたしかねます', '係員にお問い合わせ']);
    expect(segs.map((s) => s.text).join('')).toBe(text);
  });

  it('一致なし・空文字', () => {
    expect(highlightSegments('ご案内します')).toEqual([{ text: 'ご案内します', highlight: false }]);
    expect(highlightSegments('')).toEqual([]);
  });
});

describe('toCsv', () => {
  it('ヘッダ + 行。全セルを引用し、" を二重化、日時は JST、CRLF 区切り', () => {
    const items = collectErrors([
      session('S-1', [
        turn(2, {
          unanswered: true,
          unansweredSource: 'flag',
          createdAt: '2026-12-09T15:30:05.000Z',
          userText: 'He said "hi", ok?',
          answer: '確認いたしかねます\n係員にお尋ねください',
        }),
      ]),
    ]);
    expect(toCsv(items)).toBe(
      '"セッションID","ターン","日付","時刻","質問","回答","判定パターン","判定元"\r\n' +
        '"S-1","2","2026-12-10","00:30:05","He said ""hi"", ok?","確認いたしかねます\n係員にお尋ねください","確認できない / 係員へ誘導","回答不可フラグ"\r\n',
    );
  });

  it('式として解釈されうる先頭文字には \' を付ける', () => {
    const items = collectErrors([
      session('S-1', [turn(1, { unanswered: true, userText: '=SUM(A1)', answer: '-1' })]),
    ]);
    const line = toCsv(items).split('\r\n')[1];
    expect(line).toContain(`"'=SUM(A1)"`);
    expect(line).toContain(`"'-1"`);
    expect(line).toContain('"本文推定"');
  });
});
