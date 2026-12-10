// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fixtureFile } from '../../lib/logs/__fixtures__/fixtures';
import type { LogSource, LogSourceResult } from '../../lib/logs/logSource';
import { loadSessions } from '../../lib/logs/sessionRepository';
import { useSessions } from './useSessions';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const result = (): LogSourceResult => ({
  label: '/fake/*.jsonl',
  files: [fixtureFile('idle-timeout-7turns'), fixtureFile('flag-invalid'), fixtureFile('empty-turns')],
});

const fakeSource: LogSource = { load: async () => result() };

/** resolve / reject を外から制御できる LogSource */
function deferredSource() {
  let resolve!: (r: LogSourceResult) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<LogSourceResult>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  const source: LogSource = { load: () => promise };
  return { source, resolve, reject };
}

describe('useSessions', () => {
  it('loading から ready になり、loadSessions の結果と一致する', async () => {
    const expected = await loadSessions(fakeSource);
    const { result: hook } = renderHook(() => useSessions(fakeSource));
    expect(hook.current).toEqual({ status: 'loading' });

    await waitFor(() => expect(hook.current.status).toBe('ready'));
    const state = hook.current;
    if (state.status !== 'ready') throw new Error('ready になっていない');
    expect(state.sessions).toEqual(expected.sessions);
    expect(state.source.pattern).toBe(expected.source.pattern);
    expect(state.source.fileCount).toBe(3);
    expect(state.issues).toEqual(expected.issues);
  });

  it('load() が reject すると error になり、元の例外メッセージを保持する', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const source: LogSource = { load: () => Promise.reject(new Error('boom')) };
    const { result: hook } = renderHook(() => useSessions(source));

    await waitFor(() => expect(hook.current.status).toBe('error'));
    const state = hook.current;
    if (state.status !== 'error') throw new Error('error になっていない');
    expect(state.error.message).toBe('boom');
    expect(consoleError).toHaveBeenCalledTimes(1);
  });

  it('完了前にアンマウントしても、後から resolve して例外・console.error が出ない', async () => {
    const consoleError = vi.spyOn(console, 'error');
    const { source, resolve } = deferredSource();
    const { result: hook, unmount } = renderHook(() => useSessions(source));
    expect(hook.current.status).toBe('loading');

    unmount();
    resolve(result());
    // resolve 後のマイクロタスク（loadSessions 内の処理と then）を流す
    await new Promise((r) => setTimeout(r, 0));

    expect(hook.current.status).toBe('loading');
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('StrictMode（effect の二重実行）でも最終的に ready になる', async () => {
    const load = vi.fn(async () => result());
    const source: LogSource = { load };
    const { result: hook } = renderHook(() => useSessions(source), { wrapper: StrictMode });

    await waitFor(() => expect(hook.current.status).toBe('ready'));
    const state = hook.current;
    if (state.status !== 'ready') throw new Error('ready になっていない');
    expect(state.sessions.map((s) => s.id)).toEqual(['idle-timeout-7turns', 'flag-invalid', 'empty-turns']);
    expect(load).toHaveBeenCalled();
  });
});
