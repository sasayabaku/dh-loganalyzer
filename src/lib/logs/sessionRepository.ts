import type { LogIssue, LogSourceInfo, Session } from '../../types/session';
import type { LogSource } from './logSource';
import { normalizeSession } from './normalizeSession';
import { parseJsonl } from './parseJsonl';

export interface LoadResult {
  sessions: Session[];
  source: LogSourceInfo;
  issues: LogIssue[];
}

/**
 * LogSource から全ファイルを読み、パース・正規化して Session 一覧にする。
 * 1 行・1 ファイルの不具合では止めず（部分成功）、問題は issues に集約する。
 * source.load() 自体の失敗はそのまま呼び出し元へ伝える。
 */
export async function loadSessions(source: LogSource, now = new Date()): Promise<LoadResult> {
  const result = await source.load();
  const sessions: Session[] = [];
  const issues: LogIssue[] = [];
  for (const file of result.files) {
    const parsed = parseJsonl(file.text, file.name);
    const normalized = normalizeSession(file.name, parsed.records);
    issues.push(...parsed.issues, ...normalized.issues);
    if (normalized.session !== null) sessions.push(normalized.session);
  }
  return {
    sessions,
    // fileCount は読めたファイル数（missing_session で除外した分も含む）
    source: { pattern: result.label, fileCount: result.files.length, loadedAt: now.toISOString() },
    issues,
  };
}
