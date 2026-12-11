/**
 * 表示中の画面（URL ハッシュで切り替える）。サイドバーの NavKey の部分集合。
 * 未実装の画面（ダッシュボード・設定）と未知のハッシュはセッション一覧を表示する。
 */
export type Route = 'sessions' | 'errors';

export const ROUTE_HASH: Record<Route, string> = {
  sessions: '#/sessions',
  errors: '#/errors',
};

export function routeFromHash(hash: string): Route {
  return hash === ROUTE_HASH.errors ? 'errors' : 'sessions';
}
