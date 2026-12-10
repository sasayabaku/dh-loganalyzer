import type { ComponentType } from 'react';
import { formatClock } from '../lib/format';
import type { LogSourceInfo } from '../types/session';
import { ChartIcon, ChatIcon, DashboardIcon, SlidersIcon } from './icons';
import styles from './Sidebar.module.css';

export type NavKey = 'dashboard' | 'sessions' | 'stats' | 'settings';

interface NavItem {
  key: NavKey;
  label: string;
  href: string;
  Icon: ComponentType<{ size?: number }>;
}

const PRIMARY_NAV: NavItem[] = [
  { key: 'dashboard', label: 'ダッシュボード', href: '#/dashboard', Icon: DashboardIcon },
  { key: 'sessions', label: 'セッション / Q&A', href: '#/sessions', Icon: ChatIcon },
  { key: 'stats', label: '統計', href: '#/stats', Icon: ChartIcon },
];

const SECONDARY_NAV: NavItem[] = [{ key: 'settings', label: '設定', href: '#/settings', Icon: SlidersIcon }];

interface SidebarProps {
  active: NavKey;
  logSource: LogSourceInfo;
}

export function Sidebar({ active, logSource }: SidebarProps) {
  const renderItem = ({ key, label, href, Icon }: NavItem) => {
    const current = key === active;
    return (
      <a
        key={key}
        href={href}
        className={current ? `${styles.navLink} ${styles.navLinkActive}` : styles.navLink}
        aria-current={current ? 'page' : undefined}
      >
        <Icon size={18} />
        {label}
      </a>
    );
  };

  return (
    <nav aria-label="メインメニュー" className={styles.sidebar}>
      <div className={styles.brand}>
        <div className={styles.brandMark}>
          <ChartIcon size={18} strokeWidth={2} />
        </div>
        <div className={styles.brandText}>
          <span className={styles.brandName}>Log Insight</span>
          <span className={styles.brandSub}>AI回答ログ分析</span>
        </div>
      </div>

      <div className={styles.navGroup}>{PRIMARY_NAV.map(renderItem)}</div>
      <div className={styles.divider} />
      <div className={styles.navGroup}>{SECONDARY_NAV.map(renderItem)}</div>

      <div className={styles.source}>
        <span className={styles.sourceCaption}>ログフォルダ</span>
        <span className={styles.sourcePath}>{logSource.pattern}</span>
        <span className={styles.sourceCaption}>
          {logSource.fileCount}ファイル
          {logSource.loadedAt !== undefined && <> · 最終読込 {formatClock(logSource.loadedAt)}</>}
        </span>
      </div>
    </nav>
  );
}
