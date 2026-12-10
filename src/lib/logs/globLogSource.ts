// 開発専用: Vite の import.meta.glob で data/sessions/*.jsonl を読む LogSource。
// glob はビルド時に内容を焼き込むため、本番バンドルに入れてはならない。
// App.tsx からは import.meta.env.DEV の分岐内で動的 import する（静的 import 禁止）。
import type { LogSource, RawLogFile } from './logSource';

const LABEL = '/data/sessions/*.jsonl';

// 引数はリテラルである必要がある（Vite の静的解析）。data/sessions/ が無ければ空オブジェクトになる
const loaders = import.meta.glob<string>('/data/sessions/*.jsonl', { query: '?raw', import: 'default' });

const baseName = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

export const globLogSource: LogSource = {
  async load() {
    const entries = Object.entries(loaders).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const files: RawLogFile[] = await Promise.all(
      entries.map(async ([path, loadText]) => ({ name: baseName(path), text: await loadText() })),
    );
    return { label: LABEL, files };
  },
};
