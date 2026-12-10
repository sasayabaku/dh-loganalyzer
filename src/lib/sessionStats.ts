import type { EndReason, SessionSummary } from '../types/session';
import { dateKeyToUtc, formatDateLabel, formatPercent, toDateKey } from './format';

// ---------------------------------------------------------------------------
// フィルタ
// ---------------------------------------------------------------------------

export type SessionFilterKey = 'all' | EndReason | 'unanswered' | 'empty';

export const SESSION_FILTERS: ReadonlyArray<{ key: SessionFilterKey; label: string }> = [
  { key: 'all', label: 'すべて' },
  { key: 'closed', label: '正常終了' },
  { key: 'idle_timeout', label: 'アイドル終了' },
  { key: 'in_progress', label: '未終了' },
  { key: 'unknown', label: '不明' },
  { key: 'unanswered', label: '回答不可あり' },
  { key: 'empty', label: '空セッション' },
];

export function matchesFilter(s: SessionSummary, key: SessionFilterKey): boolean {
  switch (key) {
    case 'all':
      return true;
    case 'empty':
      return s.turnCount === 0;
    case 'unanswered':
      return s.unansweredCount > 0;
    default:
      return s.endReason === key;
  }
}

/**
 * テキスト検索。現状はサマリに含まれる項目（ID・モード・モデル）のみが対象。
 * 質問・回答本文の全文検索は turn データの読込実装後に拡張する。
 */
export function matchesQuery(s: SessionSummary, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (q === '') return true;
  return [s.id, s.mode, s.model].some((v) => v.toLowerCase().includes(q));
}

// ---------------------------------------------------------------------------
// 日付グループ
// ---------------------------------------------------------------------------

export interface DayGroup<T> {
  /** JST の日付キー "YYYY-MM-DD" */
  key: string;
  /** 今日 / 昨日 / 今週 / それ以前 */
  label: string;
  /** 12月9日（水） */
  dateLabel: string;
  items: T[];
}

export interface SessionGroup extends Omit<DayGroup<SessionSummary>, 'items'> {
  sessions: SessionSummary[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

function relativeLabel(dateKey: string, todayKey: string): string {
  const today = dateKeyToUtc(todayKey);
  const diffDays = Math.round((today.getTime() - dateKeyToUtc(dateKey).getTime()) / DAY_MS);
  if (diffDays === 0) return '今日';
  if (diffDays === 1) return '昨日';
  // 週の始まりは月曜日
  const daysSinceMonday = (today.getUTCDay() + 6) % 7;
  if (diffDays > 1 && diffDays <= daysSinceMonday) return '今週';
  return 'それ以前';
}

/**
 * getIso が返す時刻の JST 日付ごとにまとめ、新しい日付・新しい時刻の順に並べる。
 * 同時刻の要素は入力順を保つ（安定ソート）。
 */
export function groupItemsByDay<T>(items: readonly T[], getIso: (item: T) => string, now: Date): DayGroup<T>[] {
  const todayKey = toDateKey(now);
  const byKey = new Map<string, T[]>();
  for (const item of items) {
    const key = toDateKey(getIso(item));
    const list = byKey.get(key);
    if (list) list.push(item);
    else byKey.set(key, [item]);
  }
  return [...byKey.entries()]
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .map(([key, list]) => ({
      key,
      label: relativeLabel(key, todayKey),
      dateLabel: formatDateLabel(key),
      items: [...list].sort((a, b) => Date.parse(getIso(b)) - Date.parse(getIso(a))),
    }));
}

/** セッションを開始時刻の JST 日付ごとにまとめ、新しい日付・新しいセッションの順に並べる */
export function groupByDay(sessions: SessionSummary[], now: Date): SessionGroup[] {
  return groupItemsByDay(sessions, (s) => s.startedAt, now).map(({ items, ...g }) => ({ ...g, sessions: items }));
}

// ---------------------------------------------------------------------------
// KPI
// ---------------------------------------------------------------------------

export interface SessionKpis {
  sessions: number;
  emptySessions: number;
  turns: number;
  /** 1 セッションあたりの平均ターン数（小数 1 桁） */
  avgTurns: string;
  unanswered: number;
  unansweredRate: string;
  idle: number;
  closed: number;
  idleRate: string;
  unsafe: number;
}

export function computeKpis(sessions: SessionSummary[]): SessionKpis {
  const n = sessions.length;
  const turns = sessions.reduce((a, s) => a + s.turnCount, 0);
  const unanswered = sessions.reduce((a, s) => a + s.unansweredCount, 0);
  const idle = sessions.filter((s) => s.endReason === 'idle_timeout').length;
  const closed = sessions.filter((s) => s.endReason === 'closed').length;
  return {
    sessions: n,
    emptySessions: sessions.filter((s) => s.turnCount === 0).length,
    turns,
    avgTurns: n === 0 ? '–' : (turns / n).toFixed(1),
    unanswered,
    unansweredRate: formatPercent(unanswered, turns),
    idle,
    closed,
    idleRate: formatPercent(idle, n),
    unsafe: sessions.reduce((a, s) => a + s.unsafeCount, 0),
  };
}
