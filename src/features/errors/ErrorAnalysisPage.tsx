import { useMemo, useState } from 'react';
import { DayGroupHeader } from '../../components/DayGroupHeader';
import { FilterChip } from '../../components/FilterChip';
import { DownloadIcon } from '../../components/icons';
import { HeaderButton, PageHeader, SearchField } from '../../components/PageHeader';
import { SummaryCard } from '../../components/SummaryCard';
import { downloadCsv } from '../../lib/download';
import {
  ERROR_PATTERNS,
  PATTERN_LABELS,
  collectErrors,
  computeErrorKpis,
  countByPattern,
  countByResolved,
  matchesErrorFilter,
  matchesErrorQuery,
  matchesResolvedFilter,
  toCsv,
  type ErrorFilterKey,
  type ErrorKpis,
  type ErrorPatternKey,
  type ResolvedFilterKey,
} from '../../lib/errorAnalysis';
import { toDateKey } from '../../lib/format';
import { groupItemsByDay } from '../../lib/sessionStats';
import type { Session } from '../../types/session';
import type { SaveExpectedAnswer, SaveResolved } from './expectedAnswerApi';
import { PatternPanel } from './PatternPanel';
import { ErrorQaCard } from './ErrorQaCard';
import styles from './ErrorAnalysisPage.module.css';

interface ErrorAnalysisPageProps {
  sessions: Session[];
  /** 日付グループの基準時刻（テスト・プレビュー用に差し替え可能） */
  now?: Date;
  /** 期待する回答の保存（開発サーバのときだけ。未指定なら入力欄を出さない） */
  onSaveExpectedAnswer?: SaveExpectedAnswer;
  /** 解決済みのチェックの保存（開発サーバのときだけ。未指定ならチェックボックスを出さない） */
  onSaveResolved?: SaveResolved;
}

/** 解決状況の絞り込みチップ。パターンの「すべて」と区別するため、全件は「全件」と書く */
const RESOLVED_FILTERS: ReadonlyArray<{ key: ResolvedFilterKey; label: string }> = [
  { key: 'all', label: '全件' },
  { key: 'unresolved', label: '未解決' },
  { key: 'resolved', label: '解決済み' },
];

/** 常に表示するパターン（語句パターン + claude: false）。「その他」は該当があるときだけ足す */
const NAMED_PATTERNS: readonly ErrorPatternKey[] = [...ERROR_PATTERNS.map((p) => p.key), 'claude_false'];

/** エラー率カードの補足。判定の出所（フラグ・claude 属性 / 本文推定）を正直に書く */
function rateNote(k: ErrorKpis): string {
  if (k.count === 0) return 'エラーなし';
  if (k.estimated === 0) return 'ログのフラグによる判定';
  if (k.estimated === k.count) return '本文パターンによる推定値';
  return `本文推定 ${k.estimated} 件を含む`;
}

/** エラー解析: 全セッションの turn から、回答不可または claude: false の Q&A だけを一覧する */
export function ErrorAnalysisPage({ sessions, now, onSaveExpectedAnswer, onSaveResolved }: ErrorAnalysisPageProps) {
  const [filter, setFilter] = useState<ErrorFilterKey>('all');
  const [resolvedFilter, setResolvedFilter] = useState<ResolvedFilterKey>('all');
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());

  const items = useMemo(() => collectErrors(sessions), [sessions]);
  const kpis = useMemo(() => computeErrorKpis(sessions, items), [sessions, items]);
  const patternCounts = useMemo(() => countByPattern(items), [items]);

  // 「その他」は該当があるときだけチップ・バーに出す
  const patterns = useMemo<ErrorPatternKey[]>(
    () => (patternCounts.other > 0 ? [...NAMED_PATTERNS, 'other'] : [...NAMED_PATTERNS]),
    [patternCounts],
  );

  // チップの件数は「もう一方の絞り込みと検索を適用した後」の件数（押したときに表示される件数と一致させる）
  const searched = useMemo(() => items.filter((qa) => matchesErrorQuery(qa, query)), [items, query]);
  const byResolved = useMemo(
    () => searched.filter((qa) => matchesResolvedFilter(qa, resolvedFilter)),
    [searched, resolvedFilter],
  );
  const byPattern = useMemo(() => searched.filter((qa) => matchesErrorFilter(qa, filter)), [searched, filter]);
  const patternChipCounts = useMemo(() => countByPattern(byResolved), [byResolved]);
  const resolvedChipCounts = useMemo(() => countByResolved(byPattern), [byPattern]);
  const visible = useMemo(() => byResolved.filter((qa) => matchesErrorFilter(qa, filter)), [byResolved, filter]);
  const groups = useMemo(
    () => groupItemsByDay(visible, (qa) => qa.createdAt, now ?? new Date()),
    [visible, now],
  );

  const toggleGroup = (key: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const exportCsv = () => downloadCsv(`unanswered-qa-${toDateKey(new Date())}.csv`, toCsv(visible));

  return (
    <>
      <PageHeader
        title="エラー解析"
        subtitle={
          <>
            全セッションの <code>turn</code> から、回答不可と判定したQ&amp;Aと <code>claude: false</code>{' '}
            のQ&amp;Aを抽出
          </>
        }
      >
        <SearchField
          label="質問・回答を検索"
          placeholder="質問・回答のテキストで検索"
          value={query}
          onChange={setQuery}
        />
        <HeaderButton
          onClick={exportCsv}
          disabled={visible.length === 0}
          title={`表示中の ${visible.length} 件をCSVで保存`}
        >
          <DownloadIcon />
          CSV出力
        </HeaderButton>
      </PageHeader>

      <section aria-label="サマリー" className={styles.summary}>
        <SummaryCard
          label="エラー Q&A"
          value={`${kpis.count} 件`}
          note={`全 ${kpis.totalTurns} ターン中`}
          tone="warning"
        />
        <SummaryCard label="エラー率" value={kpis.rate} note={rateNote(kpis)} />
        <SummaryCard
          label="claude: false"
          value={`${kpis.claudeFalse} 件`}
          note={`エラーのうち ${kpis.claudeFalseRate}`}
        />
        <SummaryCard
          label="該当セッション"
          value={`${kpis.sessions} / ${kpis.totalSessions}`}
          note="1件以上のエラーを含む"
        />
        <SummaryCard label="係員へ誘導" value={`${kpis.staff} 件`} note={`エラーのうち ${kpis.staffRate}`} />
      </section>

      <div className={styles.columns}>
        <section aria-label="エラーのQ&A一覧" className={styles.list}>
          <div className={styles.toolbar}>
            <FilterChip
              label="すべて"
              count={byResolved.length}
              pressed={filter === 'all'}
              onClick={() => setFilter('all')}
            />
            {patterns.map((key) => (
              <FilterChip
                key={key}
                label={PATTERN_LABELS[key]}
                count={patternChipCounts[key]}
                pressed={filter === key}
                onClick={() => setFilter(key)}
              />
            ))}
            <span className={styles.sort}>並び: 新しい順</span>
          </div>
          <div role="group" aria-label="解決状況" className={styles.statusBar}>
            {RESOLVED_FILTERS.map(({ key, label }) => (
              <FilterChip
                key={key}
                label={label}
                count={resolvedChipCounts[key]}
                pressed={resolvedFilter === key}
                onClick={() => setResolvedFilter(key)}
              />
            ))}
          </div>

          {groups.map((g) => {
            const open = !collapsed.has(g.key);
            const bodyId = `error-group-${g.key}`;
            return (
              <div key={g.key}>
                <DayGroupHeader
                  label={g.label}
                  dateLabel={g.dateLabel}
                  count={g.items.length}
                  open={open}
                  controls={bodyId}
                  onToggle={() => toggleGroup(g.key)}
                />
                {open && (
                  <div id={bodyId} className={styles.groupBody}>
                    {g.items.map((qa) => (
                      <ErrorQaCard
                        key={qa.key}
                        qa={qa}
                        onSaveExpectedAnswer={onSaveExpectedAnswer}
                        onSaveResolved={onSaveResolved}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {groups.length === 0 && <p className={styles.empty}>該当するQ&amp;Aはありません</p>}
        </section>

        <PatternPanel patterns={patterns} counts={patternCounts} total={kpis.count} />
      </div>
    </>
  );
}
