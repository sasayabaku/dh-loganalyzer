import { SummaryCard } from '../../components/SummaryCard';
import type { SessionKpis } from '../../lib/sessionStats';
import styles from './SummaryCards.module.css';

export function SummaryCards({ kpis }: { kpis: SessionKpis }) {
  return (
    <section aria-label="サマリー" className={styles.grid}>
      <SummaryCard label="セッション数" value={kpis.sessions} note={`空セッション ${kpis.emptySessions} 件`} />
      <SummaryCard label="Q&A（ターン）" value={kpis.turns} note={`平均 ${kpis.avgTurns} / セッション`} />
      <SummaryCard
        label="回答不可（推定）"
        value={kpis.unansweredRate}
        note={`${kpis.unanswered} / ${kpis.turns} ターン`}
        tone="warning"
      />
      <SummaryCard
        label="終了理由"
        value={`アイドル ${kpis.idleRate}`}
        note={`idle_timeout ${kpis.idle} · closed ${kpis.closed}`}
      />
      <SummaryCard
        label="モデレーション"
        value={`${kpis.unsafe} 件`}
        note={kpis.unsafe === 0 ? 'unsafe 判定なし' : 'unsafe 判定あり'}
        tone={kpis.unsafe > 0 ? 'warning' : 'default'}
      />
    </section>
  );
}
