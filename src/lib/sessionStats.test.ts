import { describe, expect, it } from 'vitest';
import { mockSessions } from '../mocks/mockSessions';
import { formatClock, formatDuration } from './format';
import type { SessionSummary } from '../types/session';
import { SESSION_FILTERS, computeKpis, groupByDay, matchesFilter } from './sessionStats';

describe('format', () => {
  it('UTC を JST の HH:MM に変換する', () => {
    expect(formatClock('2026-12-09T07:25:00Z')).toBe('16:25');
    expect(formatClock('2026-12-08T20:00:00Z')).toBe('05:00');
  });

  it('継続時間を分秒で表示する', () => {
    expect(formatDuration(22)).toBe('22秒');
    expect(formatDuration(252)).toBe('4分12秒');
    expect(formatDuration(60)).toBe('1分00秒');
  });
});

describe('groupByDay', () => {
  const now = new Date('2026-12-09T09:00:00Z'); // JST 12/9（水）18:00

  it('JST の日付ごとに今日・昨日・今週でまとめる', () => {
    const groups = groupByDay(mockSessions, now);
    expect(groups.map((g) => [g.label, g.dateLabel, g.sessions.length])).toEqual([
      ['今日', '12月9日（水）', 4],
      ['昨日', '12月8日（火）', 3],
      ['今週', '12月7日（月）', 2],
    ]);
  });

  it('JST で日付をまたぐ UTC 時刻は翌日に入る', () => {
    const s = { ...mockSessions[0]!, startedAt: '2026-12-08T15:30:00Z' }; // JST 12/9 00:30
    expect(groupByDay([s], now)[0]?.label).toBe('今日');
  });

  it('先週の日付は「それ以前」になる', () => {
    const s = { ...mockSessions[0]!, startedAt: '2026-12-06T03:00:00Z' }; // JST 12/6（日）
    expect(groupByDay([s], now)[0]?.label).toBe('それ以前');
  });
});

describe('filters / KPI', () => {
  it('フィルタ件数がモックアップと一致する', () => {
    const count = (k: Parameters<typeof matchesFilter>[1]) =>
      mockSessions.filter((s) => matchesFilter(s, k)).length;
    expect([count('all'), count('closed'), count('idle_timeout'), count('unanswered'), count('empty')]).toEqual([
      9, 4, 5, 5, 2,
    ]);
  });

  it('KPI を集計する', () => {
    const k = computeKpis(mockSessions);
    expect(k).toMatchObject({
      sessions: 9,
      emptySessions: 2,
      turns: 47,
      avgTurns: '5.2',
      unanswered: 8,
      unansweredRate: '17%',
      idle: 5,
      closed: 4,
      idleRate: '56%',
      unsafe: 0,
    });
  });

  it('空配列でもゼロ除算しない', () => {
    const k = computeKpis([]);
    expect(k.avgTurns).toBe('–');
    expect(k.unansweredRate).toBe('–');
  });
});

describe('filters: 未終了 / 不明', () => {
  it('SESSION_FILTERS のキーと並びが固定されている（フィルタ定義の漏れ防止）', () => {
    expect(SESSION_FILTERS.map((f) => f.key)).toEqual([
      'all',
      'closed',
      'idle_timeout',
      'in_progress',
      'unknown',
      'unanswered',
      'empty',
    ]);
  });

  it('in_progress / unknown はそれぞれ該当 1 件のみに一致する', () => {
    const base = mockSessions[0]!;
    const sessions: SessionSummary[] = [
      { ...base, id: 'closed-1', endReason: 'closed' },
      { ...base, id: 'idle-1', endReason: 'idle_timeout' },
      { ...base, id: 'progress-1', endReason: 'in_progress' },
      { ...base, id: 'unknown-1', endReason: 'unknown' },
    ];
    expect(sessions.filter((s) => matchesFilter(s, 'in_progress')).map((s) => s.id)).toEqual(['progress-1']);
    expect(sessions.filter((s) => matchesFilter(s, 'unknown')).map((s) => s.id)).toEqual(['unknown-1']);
  });
});
