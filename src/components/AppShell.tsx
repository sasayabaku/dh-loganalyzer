import type { ReactNode } from 'react';
import type { LogSourceInfo } from '../types/session';
import { Sidebar, type NavKey } from './Sidebar';
import styles from './AppShell.module.css';

interface AppShellProps {
  activeNav: NavKey;
  logSource: LogSourceInfo;
  children: ReactNode;
}

export function AppShell({ activeNav, logSource, children }: AppShellProps) {
  return (
    <div className={styles.shell}>
      <Sidebar active={activeNav} logSource={logSource} />
      <main className={styles.main}>{children}</main>
    </div>
  );
}
