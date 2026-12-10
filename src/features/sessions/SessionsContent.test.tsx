// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { mockSessions } from '../../mocks/mockSessions';
import type { LogIssue, Session } from '../../types/session';
import { ISSUE_MESSAGES } from './issueMessages';
import { SessionsContent } from './SessionsContent';
import type { SessionsState } from './useSessions';

afterEach(cleanup);

const NOW = new Date('2026-12-09T09:00:00Z');
const SECRET_TEXT = 'SECRET-TURN-TEXT';

const session = (id: string, over: Partial<Session> = {}): Session => ({
  id,
  startedAt: '2026-12-09T01:00:00.000Z',
  durationSec: 30,
  turnCount: 1,
  unansweredCount: 0,
  unsafeCount: 0,
  endReason: 'closed',
  mode: 'デパート',
  model: 'model-x',
  turns: [
    {
      index: 1,
      createdAt: '2026-12-09T01:00:10.000Z',
      userText: SECRET_TEXT,
      answer: SECRET_TEXT,
      unsafe: false,
      unanswered: false,
      unansweredSource: 'inferred',
    },
  ],
  ...over,
});

const ready = (sessions: Session[], issues: LogIssue[] = [], pattern = '/refs/x/*.jsonl'): SessionsState => ({
  status: 'ready',
  sessions,
  issues,
  source: { pattern, fileCount: sessions.length, loadedAt: NOW.toISOString() },
});

const rowOf = (id: string): HTMLElement => {
  const row = screen.getByText(id).closest('button');
  if (row === null) throw new Error(`行が見つかりません: ${id}`);
  return row;
};

describe('SessionsContent', () => {
  it('loading: 「読み込み中…」を表示し、KPI・一覧は出さない', () => {
    render(<SessionsContent state={{ status: 'loading' }} now={NOW} />);
    screen.getByText('読み込み中…');
    expect(screen.queryByRole('region', { name: 'サマリー' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'セッション一覧' })).toBeNull();
  });

  it('error: role="alert" に失敗の文言と原因を表示し、再試行ボタンは無い', () => {
    render(<SessionsContent state={{ status: 'error', error: new Error('boom') }} now={NOW} />);
    const alert = screen.getByRole('alert');
    within(alert).getByText('ログの読み込みに失敗しました');
    within(alert).getByText('boom');
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryByRole('region', { name: 'サマリー' })).toBeNull();
  });

  it('ready + ファイル 0 件: 空状態と期待パターンを表示し、モックにフォールバックしない', () => {
    render(<SessionsContent state={ready([], [], '/refs/x/*.jsonl')} now={NOW} />);
    screen.getByText('ログファイルが見つかりません');
    screen.getByText('/refs/x/*.jsonl');
    expect(screen.queryByText(mockSessions[0]!.id)).toBeNull();
    expect(screen.queryByRole('region', { name: 'サマリー' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'セッション一覧' })).toBeNull();
  });

  it('ready + 3 件・issue なし: 3 件の ID を表示し、警告バーは出さない', () => {
    render(<SessionsContent state={ready([session('S-1'), session('S-2'), session('S-3')])} now={NOW} />);
    screen.getByText('S-1');
    screen.getByText('S-2');
    screen.getByText('S-3');
    expect(screen.queryByText(/件の警告/)).toBeNull();
  });

  it('ready + issue 2 件: 警告バーを開閉でき、文言・ファイル名・行番号を表示する（値・本文は出さない）', () => {
    const issues: LogIssue[] = [
      { file: 'broken.jsonl', line: 3, severity: 'error', code: 'invalid_json' },
      { file: 'flag.jsonl', turnIndex: 2, severity: 'warn', code: 'invalid_unanswered_flag' },
    ];
    render(<SessionsContent state={ready([session('S-1')], issues)} now={NOW} />);

    const toggle = screen.getByRole('button', { name: /2 件の警告/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText(ISSUE_MESSAGES.invalid_json)).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    screen.getByText(ISSUE_MESSAGES.invalid_json);
    screen.getByText(ISSUE_MESSAGES.invalid_unanswered_flag);
    screen.getByText('broken.jsonl:3');
    screen.getByText('flag.jsonl turn #2');

    const text = document.body.textContent ?? '';
    expect(text).not.toContain('"yes"');
    expect(text).not.toContain(SECRET_TEXT);

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
  });

  it('推定由来の turn を含み、回答不可数が数値のセッションには「推定」ラベルを出す', () => {
    render(
      <SessionsContent
        state={ready([session('S-est', { turnCount: 7, unansweredCount: 3, unansweredEstimated: true })])}
        now={NOW}
      />,
    );
    const label = within(rowOf('S-est')).getByText('推定');
    expect(label.getAttribute('title')).toBe('本文パターンからの推定を含みます');
  });

  it('回答不可 0 件（–）のセルには「推定」ラベルを出さない', () => {
    render(
      <SessionsContent
        state={ready([session('S-zero', { unansweredCount: 0, unansweredEstimated: true })])}
        now={NOW}
      />,
    );
    expect(within(rowOf('S-zero')).queryByText('推定')).toBeNull();
    within(rowOf('S-zero')).getByText('–');
  });

  it('フラグ由来のみ（unansweredEstimated: false / 未指定）なら「推定」ラベルを出さない', () => {
    render(
      <SessionsContent
        state={ready([
          session('S-flag', { turnCount: 3, unansweredCount: 2, unansweredEstimated: false }),
          session('S-unset', { turnCount: 3, unansweredCount: 2 }),
        ])}
        now={NOW}
      />,
    );
    expect(within(rowOf('S-flag')).queryByText('推定')).toBeNull();
    expect(within(rowOf('S-unset')).queryByText('推定')).toBeNull();
  });
});
