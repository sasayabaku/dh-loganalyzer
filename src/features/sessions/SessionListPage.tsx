import { useMemo, useState } from 'react';
import { ReloadIcon, SearchIcon } from '../../components/icons';
import {
  SESSION_FILTERS,
  computeKpis,
  groupByDay,
  matchesFilter,
  matchesQuery,
  type SessionFilterKey,
} from '../../lib/sessionStats';
import type { SessionSummary } from '../../types/session';
import { SessionTable } from './SessionTable';
import { SessionToolbar } from './SessionToolbar';
import { SummaryCards } from './SummaryCards';
import styles from './SessionListPage.module.css';

interface SessionListPageProps {
  sessions: SessionSummary[];
  onReload?: () => void;
  /** 日付グループの基準時刻（テスト・プレビュー用に差し替え可能） */
  now?: Date;
}

const sessionHref = (id: string) => `#/sessions/${encodeURIComponent(id)}`;

export function SessionListPage({ sessions, onReload, now }: SessionListPageProps) {
  const [filter, setFilter] = useState<SessionFilterKey>('all');
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());

  const kpis = useMemo(() => computeKpis(sessions), [sessions]);

  const searched = useMemo(() => sessions.filter((s) => matchesQuery(s, query)), [sessions, query]);

  const counts = useMemo(() => {
    const entries = SESSION_FILTERS.map(({ key }) => [key, searched.filter((s) => matchesFilter(s, key)).length]);
    return Object.fromEntries(entries) as Record<SessionFilterKey, number>;
  }, [searched]);

  const groups = useMemo(
    () => groupByDay(searched.filter((s) => matchesFilter(s, filter)), now ?? new Date()),
    [searched, filter, now],
  );

  const toggleGroup = (key: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <>
      <header className={styles.header}>
        <div className={styles.titleBlock}>
          <h1 className={styles.title}>セッション / Q&amp;A</h1>
          <p className={styles.subtitle}>
            1ファイル = 1セッション。<code>session</code> → <code>turn</code> × N → <code>session_end</code>{' '}
            を会話として表示
          </p>
        </div>
        <div className={styles.actions}>
          <label className={styles.search}>
            <SearchIcon />
            <span className="visually-hidden">質問・回答を検索</span>
            <input
              type="search"
              placeholder="質問・回答のテキストで検索"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <button type="button" className={styles.reload} onClick={onReload}>
            <ReloadIcon />
            再読込
          </button>
        </div>
      </header>

      <SummaryCards kpis={kpis} />

      <section aria-label="セッション一覧" className={styles.panel}>
        <SessionToolbar active={filter} counts={counts} onChange={setFilter} detailHref="#/sessions/detail" />
        <SessionTable groups={groups} collapsed={collapsed} onToggleGroup={toggleGroup} sessionHref={sessionHref} />
      </section>
    </>
  );
}
