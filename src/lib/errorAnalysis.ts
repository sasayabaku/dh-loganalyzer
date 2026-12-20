// エラー解析画面（エラー Q&A の抽出・分類・集計）の純関数。
// エラー = 回答不可（lib/logs/unanswered.ts の判定 Turn.unanswered。ここでは再判定しない）
//        または ログの claude 属性が false（lib/logs/claudeFlag.ts）。
// 「判定パターン」は、エラーの Q&A を回答文の言い回しと claude 属性で分類するためのもの。
import type { Session, Turn, UnansweredSource } from '../types/session';
import { formatClockSeconds, formatPercent, toDateKey } from './format';
import { turnKey } from './logs/expectedAnswer';

// ---------------------------------------------------------------------------
// 分類パターン
// ---------------------------------------------------------------------------

export type ErrorPatternKey = 'cannot_confirm' | 'not_handled' | 'refer_staff' | 'claude_false' | 'other';

/** 回答文の語句による分類パターン */
export interface ErrorPattern {
  key: Exclude<ErrorPatternKey, 'claude_false' | 'other'>;
  label: string;
  /** 回答文にいずれかを含めばこのパターンに該当 */
  words: readonly string[];
}

export const ERROR_PATTERNS: readonly ErrorPattern[] = [
  { key: 'cannot_confirm', label: '確認できない', words: ['いたしかねます'] },
  { key: 'not_handled', label: '取扱いなし', words: ['お取り扱いがございません'] },
  { key: 'refer_staff', label: '係員へ誘導', words: ['係員にお尋ね', '係員にお問い合わせ'] },
];

/** claude 属性が false の Q&A */
export const CLAUDE_FALSE_LABEL = 'claude: false';

/** 語句パターンにも claude: false にも該当しない Q&A（回答不可フラグや、推定語句のみ一致したもの） */
export const OTHER_PATTERN_LABEL = 'その他';

export const PATTERN_LABELS = {
  ...Object.fromEntries(ERROR_PATTERNS.map((p) => [p.key, p.label])),
  claude_false: CLAUDE_FALSE_LABEL,
  other: OTHER_PATTERN_LABEL,
} as Record<ErrorPatternKey, string>;

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const PATTERN_RES: ReadonlyArray<{ key: ErrorPattern['key']; re: RegExp }> = ERROR_PATTERNS.map((p) => ({
  key: p.key,
  re: new RegExp(p.words.map(escapeRegExp).join('|')),
}));

/** 回答文の語句パターンと claude 属性で分類する。どれにも該当しなければ ['other'] */
export function classifyQa(answer: string, claudeFalse: boolean): ErrorPatternKey[] {
  const keys: ErrorPatternKey[] = PATTERN_RES.filter(({ re }) => re.test(answer)).map(({ key }) => key);
  if (claudeFalse) keys.push('claude_false');
  return keys.length > 0 ? keys : ['other'];
}

// ---------------------------------------------------------------------------
// 抽出
// ---------------------------------------------------------------------------

/** エラー解析の対象か: 回答不可、または claude 属性が false */
export function isErrorTurn(t: Turn): boolean {
  return t.unanswered || t.claude === false;
}

/** エラーと判定された 1 Q&A */
export interface ErrorQa {
  /** 一意キー `${sessionId}#${index}`（lib/logs/expectedAnswer.ts の turnKey） */
  key: string;
  sessionId: string;
  /** turn_index */
  index: number;
  /** ターン作成時刻（ISO 8601, UTC） */
  createdAt: string;
  question: string;
  answer: string;
  /** 回答不可と判定されたか */
  unanswered: boolean;
  /** 回答不可の判定の出所（unanswered のときだけ意味を持つ） */
  unansweredSource: UnansweredSource;
  /** claude 属性が false か */
  claudeFalse: boolean;
  /** 本文パターンからの推定だけでエラーになったか（フラグ・claude 属性の裏付けが無い） */
  estimated: boolean;
  /** 該当する分類パターン（1 件以上） */
  patterns: ErrorPatternKey[];
  /** ログの expected_answer（本来返すべき回答）。未入力なら未指定 */
  expectedAnswer?: string;
  /** ログの resolved 属性が true か（エラー解析画面で解決済みとチェックしたもの） */
  resolved: boolean;
}

/** 全セッションからエラーの turn だけを取り出す。新しい順（同時刻はセッションID・turn_index の降順） */
export function collectErrors(sessions: readonly Session[]): ErrorQa[] {
  const out: ErrorQa[] = [];
  for (const s of sessions) {
    for (const t of s.turns) {
      if (!isErrorTurn(t)) continue;
      const claudeFalse = t.claude === false;
      out.push({
        key: turnKey(s.id, t.index),
        sessionId: s.id,
        index: t.index,
        createdAt: t.createdAt,
        question: t.userText,
        answer: t.answer,
        unanswered: t.unanswered,
        unansweredSource: t.unansweredSource,
        claudeFalse,
        estimated: t.unanswered && t.unansweredSource === 'inferred' && !claudeFalse,
        patterns: classifyQa(t.answer, claudeFalse),
        ...(t.expectedAnswer !== undefined && { expectedAnswer: t.expectedAnswer }),
        resolved: t.resolved === true,
      });
    }
  }
  return out.sort(
    (a, b) =>
      Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
      (a.sessionId < b.sessionId ? 1 : a.sessionId > b.sessionId ? -1 : 0) ||
      b.index - a.index,
  );
}

// ---------------------------------------------------------------------------
// フィルタ・検索
// ---------------------------------------------------------------------------

export type ErrorFilterKey = 'all' | ErrorPatternKey;

export function matchesErrorFilter(qa: ErrorQa, key: ErrorFilterKey): boolean {
  return key === 'all' || qa.patterns.includes(key);
}

/** 解決状況の絞り込み。all = すべて、unresolved = 未解決のみ、resolved = 解決済みのみ */
export type ResolvedFilterKey = 'all' | 'unresolved' | 'resolved';

export function matchesResolvedFilter(qa: ErrorQa, key: ResolvedFilterKey): boolean {
  if (key === 'all') return true;
  return key === 'resolved' ? qa.resolved : !qa.resolved;
}

/** 解決状況ごとの件数 */
export function countByResolved(items: readonly ErrorQa[]): Record<ResolvedFilterKey, number> {
  const resolved = items.filter((qa) => qa.resolved).length;
  return { all: items.length, unresolved: items.length - resolved, resolved };
}

/** 質問・回答本文とセッションIDの部分一致（大文字小文字を区別しない） */
export function matchesErrorQuery(qa: ErrorQa, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (q === '') return true;
  return [qa.question, qa.answer, qa.sessionId].some((v) => v.toLowerCase().includes(q));
}

/** パターンごとの件数（1 件が複数パターンに数えられることがある） */
export function countByPattern(items: readonly ErrorQa[]): Record<ErrorPatternKey, number> {
  const counts: Record<ErrorPatternKey, number> = {
    cannot_confirm: 0,
    not_handled: 0,
    refer_staff: 0,
    claude_false: 0,
    other: 0,
  };
  for (const qa of items) for (const p of qa.patterns) counts[p] += 1;
  return counts;
}

// ---------------------------------------------------------------------------
// KPI
// ---------------------------------------------------------------------------

export interface ErrorKpis {
  count: number;
  totalTurns: number;
  /** エラー率（全ターン比） */
  rate: string;
  /** 1 件以上のエラーを含むセッション数 */
  sessions: number;
  totalSessions: number;
  /** 係員へ誘導 */
  staff: number;
  /** エラーのうち係員へ誘導の割合 */
  staffRate: string;
  /** claude 属性が false の件数 */
  claudeFalse: number;
  /** エラーのうち claude: false の割合 */
  claudeFalseRate: string;
  /** 本文推定だけでエラーになった件数 */
  estimated: number;
}

export function computeErrorKpis(sessions: readonly Session[], items: readonly ErrorQa[]): ErrorKpis {
  const totalTurns = sessions.reduce((a, s) => a + s.turns.length, 0);
  const staff = items.filter((qa) => qa.patterns.includes('refer_staff')).length;
  const claudeFalse = items.filter((qa) => qa.claudeFalse).length;
  return {
    count: items.length,
    totalTurns,
    rate: formatPercent(items.length, totalTurns),
    sessions: new Set(items.map((qa) => qa.sessionId)).size,
    totalSessions: sessions.length,
    staff,
    staffRate: formatPercent(staff, items.length),
    claudeFalse,
    claudeFalseRate: formatPercent(claudeFalse, items.length),
    estimated: items.filter((qa) => qa.estimated).length,
  };
}

// ---------------------------------------------------------------------------
// ハイライト
// ---------------------------------------------------------------------------

export interface TextSegment {
  text: string;
  highlight: boolean;
}

// 長い語句を先に並べ、重なる語句では長い方が採用されるようにする
const HIGHLIGHT_RE = new RegExp(
  ERROR_PATTERNS.flatMap((p) => p.words)
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp)
    .join('|'),
  'g',
);

/** 回答文を、語句パターンに一致する部分とそれ以外に分割する */
export function highlightSegments(text: string): TextSegment[] {
  const out: TextSegment[] = [];
  let last = 0;
  for (const m of text.matchAll(HIGHLIGHT_RE)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), highlight: false });
    out.push({ text: m[0], highlight: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), highlight: false });
  return out;
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

const CSV_HEADER = ['セッションID', 'ターン', '日付', '時刻', '質問', '回答', '判定パターン', '判定元'];

/** エラーと判定した根拠。CSV の「判定元」列 */
function basisLabel(qa: ErrorQa): string {
  const basis: string[] = [];
  if (qa.claudeFalse) basis.push(CLAUDE_FALSE_LABEL);
  if (qa.unanswered) basis.push(qa.unansweredSource === 'flag' ? '回答不可フラグ' : '本文推定');
  return basis.join(' / ');
}

/**
 * 表計算ソフトで式として解釈されうる先頭文字（CSV インジェクション対策）。
 * 該当するセルは先頭に ' を付けて文字列として扱わせる。
 */
const FORMULA_PREFIX = /^[=+\-@\t\r]/;

function csvCell(value: string | number): string {
  let s = String(value);
  if (FORMULA_PREFIX.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/** エラー Q&A を CSV（RFC 4180、CRLF 区切り、BOM なし）にする。日時は JST */
export function toCsv(items: readonly ErrorQa[]): string {
  const rows = items.map((qa) => [
    qa.sessionId,
    qa.index,
    toDateKey(qa.createdAt),
    formatClockSeconds(qa.createdAt),
    qa.question,
    qa.answer,
    qa.patterns.map((p) => PATTERN_LABELS[p]).join(' / '),
    basisLabel(qa),
  ]);
  return [CSV_HEADER, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
