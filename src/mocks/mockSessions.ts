import type { LogSourceInfo, SessionSummary } from '../types/session';

// テスト・プレビュー用の固定データ（refs/session のモックアップと同じ内容）。画面では使わない。
// sessionStats.test.ts の期待値がこの内容に依存しているため、値を変えるときはテストも合わせて直す。
const base = { mode: 'デパート', model: 'gemini-3.8-live', unsafeCount: 0 } as const;

export const mockSessions: SessionSummary[] = [
  { ...base, id: '20261209T072500Z-d8786dc3', startedAt: '2026-12-09T07:25:00Z', durationSec: 22, turnCount: 0, unansweredCount: 0, endReason: 'closed' },
  { ...base, id: '20261209T061812Z-a41c09e2', startedAt: '2026-12-09T06:18:12Z', durationSec: 252, turnCount: 9, unansweredCount: 1, endReason: 'closed' },
  { ...base, id: '20261209T052047Z-7be3f115', startedAt: '2026-12-09T05:20:47Z', durationSec: 168, turnCount: 4, unansweredCount: 0, endReason: 'idle_timeout' },
  { ...base, id: '20261209T015926Z-a4880042', startedAt: '2026-12-09T01:59:26Z', durationSec: 203, turnCount: 7, unansweredCount: 3, endReason: 'idle_timeout' },
  { ...base, id: '20261208T093944Z-5f2e8810', startedAt: '2026-12-08T09:39:44Z', durationSec: 151, turnCount: 6, unansweredCount: 1, endReason: 'closed' },
  { ...base, id: '20261208T071520Z-e13a6c4d', startedAt: '2026-12-08T07:15:20Z', durationSec: 69, turnCount: 0, unansweredCount: 0, endReason: 'idle_timeout' },
  { ...base, id: '20261208T034211Z-28d7b9f0', startedAt: '2026-12-08T03:42:11Z', durationSec: 235, turnCount: 8, unansweredCount: 2, endReason: 'idle_timeout' },
  { ...base, id: '20261207T082736Z-9ac4e512', startedAt: '2026-12-07T08:27:36Z', durationSec: 320, turnCount: 11, unansweredCount: 1, endReason: 'closed' },
  { ...base, id: '20261207T020158Z-46b1d3a7', startedAt: '2026-12-07T02:01:58Z', durationSec: 122, turnCount: 2, unansweredCount: 0, endReason: 'idle_timeout' },
];

export const mockLogSource: LogSourceInfo = {
  pattern: './sessions/*.jsonl',
  fileCount: mockSessions.length,
  loadedAt: '2026-12-09T08:46:00Z',
};
