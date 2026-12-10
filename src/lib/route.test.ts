import { describe, expect, it } from 'vitest';
import { ROUTE_HASH, routeFromHash } from './route';

describe('routeFromHash', () => {
  it('#/errors はエラー解析', () => {
    expect(routeFromHash(ROUTE_HASH.errors)).toBe('errors');
  });

  it('それ以外（空・未実装画面・未知）はセッション一覧', () => {
    for (const hash of ['', '#', '#/sessions', '#/dashboard', '#/settings', '#/unknown', '#/errors/x']) {
      expect(routeFromHash(hash)).toBe('sessions');
    }
  });
});
