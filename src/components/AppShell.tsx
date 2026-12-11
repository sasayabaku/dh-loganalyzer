import type { ReactNode } from 'react';
import type { LogSourceInfo } from '../types/session';
import { Sidebar, type NavKey } from './Sidebar';
import styles from './AppShell.module.css';

interface AppShellProps {
  activeNav: NavKey;
  logSource: LogSourceInfo;
  /** サイドバー項目の件数バッジ */
  navBadges?: Partial<Record<NavKey, number>>;
  children: ReactNode;
}

export function AppShell({ activeNav, logSource, navBadges, children }: AppShellProps) {
  return (
    <div className={styles.shell}>
      <Sidebar active={activeNav} logSource={logSource} badges={navBadges} />
      <main className={styles.main}>{children}</main>
    </div>
  );
}
