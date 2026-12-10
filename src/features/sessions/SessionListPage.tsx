import { useEffect, useId, useMemo, useState } from 'react';
import { ReloadIcon, SearchIcon } from '../../components/icons';
import {
  SESSION_FILTERS,
  computeKpis,
  groupByDay,
  matchesFilter,
  matchesQuery,
  type SessionFilterKey,
} from '../../lib/sessionStats';
import type { LogIssue, Session } from '../../types/session';
import { IssueBar } from './IssueBar';
import { SessionDetailPanel } from './SessionDetailPanel';
import { SessionTable } from './SessionTable';
import { SessionToolbar } from './SessionToolbar';
import { SummaryCards } from './SummaryCards';
import styles from './SessionListPage.module.css';

interface SessionListPageProps {
  sessions: Session[];
  /** 読み込み時の警告（一覧上部の警告バーに表示） */
  issues?: readonly LogIssue[];
  onReload?: () => void;
  /** 日付グループの基準時刻（テスト・プレビュー用に差し替え可能） */
  now?: Date;
}

/** 件数の初期値。SessionFilterKey を増やしたときにここが型エラーになり、件数 undefined を防ぐ */
const ZERO_COUNTS: Record<SessionFilterKey, number> = {
  all: 0,
  closed: 0,
  idle_timeout: 0,
  in_progress: 0,
  unknown: 0,
  unanswered: 0,
  empty: 0,
};

const NO_ISSUES: readonly LogIssue[] = [];

/** 詳細パネルの開閉アニメーションの長さ。SessionListPage.module.css の transition / animation と揃える */
const DETAIL_TRANSITION_MS = 280;

/**
 * open が false になってから ms 経つまで true を返し続ける（閉じるアニメーションの間だけ DOM に残すため）。
 * 閉じている途中で再び開いたら、タイマーを捨ててそのまま表示を続ける。
 */
function useDelayedUnmount(open: boolean, ms: number): boolean {
  const [mounted, setMounted] = useState(open);
  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    const timer = setTimeout(() => setMounted(false), ms);
    return () => clearTimeout(timer);
  }, [open, ms]);
  return open || mounted;
}

export function SessionListPage({ sessions, issues = NO_ISSUES, onReload, now }: SessionListPageProps) {
  const [filter, setFilter] = useState<SessionFilterKey>('all');
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined);
  const [detailOpen, setDetailOpen] = useState(false);
  const detailMounted = useDelayedUnmount(detailOpen, DETAIL_TRANSITION_MS);
  const detailClosing = detailMounted && !detailOpen;
  const detailPanelId = useId();

  // 選択中のセッションが絞り込みで一覧から消えても、パネルには表示し続ける
  const selected = useMemo(() => sessions.find((s) => s.id === selectedId), [sessions, selectedId]);

  const selectSession = (id: string) => {
    setSelectedId(id);
    setDetailOpen(true);
  };

  // パネルを開いている間だけ Esc で閉じられるようにする
  useEffect(() => {
    if (!detailOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDetailOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [detailOpen]);

  const kpis = useMemo(() => computeKpis(sessions), [sessions]);

  const searched = useMemo(() => sessions.filter((s) => matchesQuery(s, query)), [sessions, query]);

  const counts = useMemo(
    () =>
      SESSION_FILTERS.reduce<Record<SessionFilterKey, number>>(
        (acc, { key }) => ({ ...acc, [key]: searched.filter((s) => matchesFilter(s, key)).length }),
        { ...ZERO_COUNTS },
      ),
    [searched],
  );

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

      <IssueBar issues={issues} />

      <SummaryCards kpis={kpis} />

      <div className={styles.bodyContainer}>
        <div className={detailOpen ? `${styles.body} ${styles.bodyOpen}` : styles.body}>
          <section aria-label="セッション一覧" className={`${styles.panel} ${styles.list}`}>
            <SessionToolbar
              active={filter}
              counts={counts}
              onChange={setFilter}
              detailOpen={detailOpen}
              detailPanelId={detailPanelId}
              onToggleDetail={() => setDetailOpen((v) => !v)}
            />
            <SessionTable
              groups={groups}
              collapsed={collapsed}
              onToggleGroup={toggleGroup}
              selectedId={selectedId}
              onSelect={selectSession}
            />
          </section>
          {detailMounted && (
            <div className={styles.detail}>
              {/* 閉じるアニメーション中は支援技術・キーボード操作の対象から外す */}
              <div
                className={detailClosing ? `${styles.detailInner} ${styles.detailClosing}` : styles.detailInner}
                aria-hidden={detailClosing || undefined}
                inert={detailClosing}
              >
                {/* セッションを切り替えたらパネルのスクロール位置を先頭に戻す */}
                <SessionDetailPanel
                  key={selected?.id ?? 'none'}
                  id={detailPanelId}
                  session={selected}
                  onClose={() => setDetailOpen(false)}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
