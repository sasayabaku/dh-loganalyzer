// テスト専用: 合成 fixture（*.jsonl）を文字列として読む。実データ（refs/）は参照しない。
import type { RawLogFile } from '../logSource';

const modules = import.meta.glob<string>('./*.jsonl', { query: '?raw', import: 'default', eager: true });

export type FixtureName =
  | 'normal'
  | 'empty-turns'
  | 'no-session-end'
  | 'broken'
  | 'flag-all'
  | 'flag-mixed'
  | 'flag-invalid'
  | 'claude-flag'
  | 'expected-answer'
  | 'idle-timeout-7turns'
  | 'closed-1turn';

/** fixture の本文 */
export function fixtureText(name: FixtureName): string {
  const text = modules[`./${name}.jsonl`];
  if (text === undefined) throw new Error(`fixture が見つかりません: ${name}.jsonl`);
  return text;
}

/** fixture を LogSource が返す RawLogFile 形式で */
export function fixtureFile(name: FixtureName): RawLogFile {
  return { name: `${name}.jsonl`, text: fixtureText(name) };
}
