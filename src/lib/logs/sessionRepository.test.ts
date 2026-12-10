import { describe, expect, it } from 'vitest';
import { fixtureFile, type FixtureName } from './__fixtures__/fixtures';
import type { LogSource } from './logSource';
import { loadSessions } from './sessionRepository';

const NOW = new Date('2026-12-09T09:00:00Z');

const fakeSource = (names: FixtureName[], label = '/fake/*.jsonl'): LogSource => ({
  load: async () => ({ label, files: names.map(fixtureFile) }),
});

describe('loadSessions', () => {
  it('ファイルごとに Session を作り、LogSourceInfo を組み立てる', async () => {
    const r = await loadSessions(fakeSource(['idle-timeout-7turns', 'closed-1turn', 'empty-turns']), NOW);
    expect(r.sessions.map((s) => [s.id, s.turnCount, s.unansweredCount, s.durationSec, s.endReason])).toEqual([
      ['idle-timeout-7turns', 7, 3, 203, 'idle_timeout'],
      ['closed-1turn', 1, 0, 21, 'closed'],
      ['empty-turns', 0, 0, 22, 'closed'],
    ]);
    expect(r.source).toEqual({ pattern: '/fake/*.jsonl', fileCount: 3, loadedAt: '2026-12-09T09:00:00.000Z' });
    expect(r.issues).toEqual([]);
  });

  it('壊れたファイルが混ざっても他は読める（部分成功）', async () => {
    const r = await loadSessions(fakeSource(['normal', 'broken', 'empty-turns']), NOW);
    expect(r.sessions.map((s) => s.id)).toEqual(['normal', 'broken', 'empty-turns']);
    expect(r.sessions[1]).toMatchObject({ turnCount: 2, endReason: 'in_progress' });
    expect(r.issues.map((i) => [i.file, i.line, i.code])).toEqual([
      ['broken.jsonl', 3, 'invalid_json'],
      ['broken.jsonl', 5, 'unknown_record_type'],
      ['broken.jsonl', 7, 'truncated_last_line'],
    ]);
    expect(r.source.fileCount).toBe(3);
  });

  it('flag-invalid の invalid_unanswered_flag が issues に連結される', async () => {
    const r = await loadSessions(fakeSource(['normal', 'flag-invalid']), NOW);
    expect(r.issues).toEqual([
      { file: 'flag-invalid.jsonl', turnIndex: 1, severity: 'warn', code: 'invalid_unanswered_flag' },
      { file: 'flag-invalid.jsonl', turnIndex: 2, severity: 'warn', code: 'invalid_unanswered_flag' },
    ]);
  });

  it('session 行の無いファイルは一覧から除外するが fileCount には含める', async () => {
    const source: LogSource = {
      load: async () => ({ label: 'x', files: [fixtureFile('normal'), { name: 'orphan.jsonl', text: '' }] }),
    };
    const r = await loadSessions(source, NOW);
    expect(r.sessions.map((s) => s.id)).toEqual(['normal']);
    expect(r.source.fileCount).toBe(2);
    expect(r.issues).toEqual([{ file: 'orphan.jsonl', severity: 'error', code: 'missing_session' }]);
  });

  it('ファイル 0 件なら空の結果', async () => {
    const r = await loadSessions(fakeSource([]), NOW);
    expect(r).toEqual({
      sessions: [],
      source: { pattern: '/fake/*.jsonl', fileCount: 0, loadedAt: NOW.toISOString() },
      issues: [],
    });
  });

  it('load() の reject は呼び出し元に伝わる', async () => {
    const source: LogSource = { load: () => Promise.reject(new Error('boom')) };
    await expect(loadSessions(source, NOW)).rejects.toThrow('boom');
  });
});
