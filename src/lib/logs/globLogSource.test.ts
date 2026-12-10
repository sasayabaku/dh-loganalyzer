// data/sessions/（Git 管理外の実データ）を読むテスト。ファイルが無い環境では skip する。
// データは自由に追加してよい: 既知のサンプルは名前で取り出して値を確かめ、それ以外は警告なく読めることだけを確かめる。
import { describe, expect, it } from 'vitest';
import { globLogSource } from './globLogSource';
import { loadSessions } from './sessionRepository';

const { files } = await globLogSource.load();
const result = await loadSessions(globLogSource);

/**
 * 既知のサンプル（refs/rowdata_sample と同じ 3 ファイル）の期待値。
 * 現行サンプルには回答不可フラグが無いため、turn を持つセッションは推定由来（unansweredEstimated: true）。
 * ログ側にフラグが出力された新サンプルへ差し替えたら期待値を更新する。
 */
const KNOWN_SAMPLES = [
  {
    id: '20261209T015926Z-a4880042',
    turnCount: 7,
    unansweredCount: 3,
    unansweredEstimated: true,
    durationSec: 203,
    endReason: 'idle_timeout',
  },
  {
    id: '20261209T053549Z-f74ad7ff',
    turnCount: 1,
    unansweredCount: 0,
    unansweredEstimated: true,
    durationSec: 21,
    endReason: 'closed',
  },
  {
    id: '20261209T072500Z-d8786dc3',
    turnCount: 0,
    unansweredCount: 0,
    unansweredEstimated: false,
    durationSec: 22,
    endReason: 'closed',
  },
] as const;

describe('globLogSource（実データ）', () => {
  it.skipIf(files.length === 0)('data/sessions/*.jsonl をファイル名昇順に読み、件数と表示名を返す', () => {
    const names = files.map((f) => f.name);
    expect(names).toEqual([...names].sort());
    expect(names.every((n) => n.endsWith('.jsonl'))).toBe(true);
    expect(result.source.pattern).toBe('/data/sessions/*.jsonl');
    expect(result.source.fileCount).toBe(files.length);
  });

  it.skipIf(files.length === 0)('すべてのファイルを警告なく読める', () => {
    // 失敗したときにどのファイルの何が問題かが分かるよう、位置とコードだけを並べて比べる（本文は含まれない）
    expect(result.issues.map((i) => `${i.file}${i.line !== undefined ? `:${i.line}` : ''} ${i.code}`)).toEqual([]);
    expect(result.sessions).toHaveLength(files.length);
  });

  for (const sample of KNOWN_SAMPLES) {
    const present = files.some((f) => f.name === `${sample.id}.jsonl`);
    it.skipIf(!present)(`既知サンプル ${sample.id} を期待どおり正規化できる`, () => {
      const session = result.sessions.find((s) => s.id === sample.id);
      expect(session).toMatchObject({
        turnCount: sample.turnCount,
        unansweredCount: sample.unansweredCount,
        unansweredEstimated: sample.unansweredEstimated,
        durationSec: sample.durationSec,
        endReason: sample.endReason,
      });
    });
  }
});
