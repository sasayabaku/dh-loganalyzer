// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Session, Turn } from '../../types/session';
import { SessionListPage } from './SessionListPage';

afterEach(cleanup);

const NOW = new Date('2026-12-09T09:00:00Z'); // JST 12/9 18:00

const base = {
  startedAt: '2026-12-09T01:00:00Z',
  durationSec: 60,
  unsafeCount: 0,
  mode: 'デパート',
  turns: [] as Turn[],
} as const;

const SESSIONS: Session[] = [
  { ...base, id: 'S-closed-a', model: 'model-a', endReason: 'closed', turnCount: 3, unansweredCount: 2 },
  { ...base, id: 'S-idle-b', model: 'model-b', endReason: 'idle_timeout', turnCount: 2, unansweredCount: 1 },
  { ...base, id: 'S-progress-c', model: 'model-a', endReason: 'in_progress', turnCount: 1, unansweredCount: 0, durationSec: 46 },
  { ...base, id: 'S-unknown-d', model: 'model-b', endReason: 'unknown', turnCount: 1, unansweredCount: 0 },
  { ...base, id: 'S-empty-e', model: 'model-a', endReason: 'closed', turnCount: 0, unansweredCount: 0 },
];
const ALL_IDS = SESSIONS.map((s) => s.id);

/** フィルタチップ（aria-pressed を持つボタン）の [ラベル, 件数] */
const chips = () =>
  screen
    .getAllByRole('button')
    .filter((b) => b.hasAttribute('aria-pressed'))
    .map((b) => [b.childNodes[0]?.textContent, b.querySelector('span')?.textContent]);

/** フィルタチップを名前で取得（行ボタンも終了理由バッジの文言を含むため aria-pressed で区別する） */
const chipButton = (label: string): HTMLElement => {
  const found = screen
    .getAllByRole('button')
    .find((b) => b.hasAttribute('aria-pressed') && b.childNodes[0]?.textContent === label);
  if (found === undefined) throw new Error(`チップが見つかりません: ${label}`);
  return found;
};

const visibleIds = () => ALL_IDS.filter((id) => screen.queryByText(id) !== null);

describe('SessionListPage: フィルタ', () => {
  it('チップ 7 個がこの順で並び、件数が正しい', () => {
    render(<SessionListPage sessions={SESSIONS} now={NOW} />);
    expect(chips()).toEqual([
      ['すべて', '5'],
      ['正常終了', '2'],
      ['アイドル終了', '1'],
      ['未終了', '1'],
      ['不明', '1'],
      ['回答不可あり', '2'],
      ['空セッション', '1'],
    ]);
  });

  it('「未終了」で in_progress のセッションだけを表示する', () => {
    render(<SessionListPage sessions={SESSIONS} now={NOW} />);
    const chip = chipButton('未終了');
    fireEvent.click(chip);
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    expect(visibleIds()).toEqual(['S-progress-c']);
  });

  it('「不明」で unknown のセッションだけを表示する', () => {
    render(<SessionListPage sessions={SESSIONS} now={NOW} />);
    const chip = chipButton('不明');
    fireEvent.click(chip);
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    expect(visibleIds()).toEqual(['S-unknown-d']);
  });

  it('検索語で絞ると各チップの件数が再計算される', () => {
    render(<SessionListPage sessions={SESSIONS} now={NOW} />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'model-a' } });
    expect(chips()).toEqual([
      ['すべて', '3'],
      ['正常終了', '2'],
      ['アイドル終了', '0'],
      ['未終了', '1'],
      ['不明', '0'],
      ['回答不可あり', '1'],
      ['空セッション', '1'],
    ]);
    expect(visibleIds()).toEqual(['S-closed-a', 'S-progress-c', 'S-empty-e']);
  });

  it('in_progress 行の「時間」セルは ~ 付き、それ以外は付かない', () => {
    render(<SessionListPage sessions={SESSIONS} now={NOW} />);
    const durationCell = (id: string) => screen.getByText(id).closest('button')?.children[5]?.textContent;
    expect(durationCell('S-progress-c')).toBe('~46秒');
    expect(durationCell('S-closed-a')).toBe('1分00秒');
  });
});

// ---------------------------------------------------------------------------
// 詳細パネル
// ---------------------------------------------------------------------------

const turn = (index: number, over: Partial<Turn> = {}): Turn => ({
  index,
  createdAt: `2026-12-09T01:00:${String(index * 10).padStart(2, '0')}.000Z`,
  userText: `質問${index}`,
  answer: `回答${index}`,
  unsafe: false,
  unanswered: false,
  unansweredSource: 'inferred',
  ...over,
});

const DETAIL_SESSIONS: Session[] = [
  {
    ...base,
    id: 'S-detail-a',
    model: 'model-a',
    endReason: 'closed',
    endedAt: '2026-12-09T01:01:00.000Z',
    turnCount: 2,
    unansweredCount: 1,
    unansweredEstimated: true,
    turns: [turn(1), turn(2, { unanswered: true, userText: '' })],
  },
  {
    ...base,
    id: 'S-detail-b',
    model: 'model-b',
    endReason: 'in_progress',
    turnCount: 1,
    unansweredCount: 1,
    unansweredEstimated: false,
    turns: [turn(1, { userText: '別の質問', answer: '別の回答', unanswered: true, unansweredSource: 'flag', unsafe: true })],
  },
  { ...base, id: 'S-detail-empty', model: 'model-a', endReason: 'closed', turnCount: 0, unansweredCount: 0 },
];

const rowButton = (id: string): HTMLElement => {
  const list = screen.getByRole('region', { name: 'セッション一覧' });
  const row = within(list).getByText(id).closest('button');
  if (row === null) throw new Error(`行が見つかりません: ${id}`);
  return row;
};
const detailPanel = () => screen.queryByRole('complementary', { name: 'セッション詳細' });
const panelToggle = () => screen.getByRole('button', { name: /詳細パネル$/ });

describe('SessionListPage: 詳細パネル', () => {
  it('初期状態ではパネルを出さない', () => {
    render(<SessionListPage sessions={DETAIL_SESSIONS} now={NOW} />);
    expect(detailPanel()).toBeNull();
    expect(panelToggle().getAttribute('aria-expanded')).toBe('false');
  });

  it('行をクリックするとパネルが開き、そのセッションの質問・回答をターン順に表示する', () => {
    render(<SessionListPage sessions={DETAIL_SESSIONS} now={NOW} />);
    fireEvent.click(rowButton('S-detail-a'));

    const panel = detailPanel();
    if (panel === null) throw new Error('パネルが開いていない');
    expect(panelToggle().getAttribute('aria-expanded')).toBe('true');
    expect(rowButton('S-detail-a').getAttribute('aria-current')).toBe('true');
    within(panel).getByText('S-detail-a');

    const items = within(panel).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    within(items[0]!).getByText('質問1');
    within(items[0]!).getByText('回答1');
    // 空の発話は「（なし）」、推定由来の回答不可はタグに「推定」を付ける
    within(items[1]!).getByText('（なし）');
    within(items[1]!).getByText('回答不可（推定）');
    within(panel).getByText('（本文からの推定を含む）');
  });

  it('別の行をクリックするとパネルの内容が切り替わる（フラグ由来・unsafe・未終了）', () => {
    render(<SessionListPage sessions={DETAIL_SESSIONS} now={NOW} />);
    fireEvent.click(rowButton('S-detail-a'));
    fireEvent.click(rowButton('S-detail-b'));

    const panel = detailPanel()!;
    expect(within(panel).queryByText('質問1')).toBeNull();
    within(panel).getByText('別の質問');
    const item = within(panel).getByRole('listitem');
    within(item).getByText('回答不可');
    within(item).getByText('unsafe');
    within(panel).getByText('—（未終了）');
    expect(within(panel).queryByText('（本文からの推定を含む）')).toBeNull();
    expect(rowButton('S-detail-a').getAttribute('aria-current')).toBeNull();
    expect(rowButton('S-detail-b').getAttribute('aria-current')).toBe('true');
  });

  it('ターンが無いセッションは案内文を出す', () => {
    render(<SessionListPage sessions={DETAIL_SESSIONS} now={NOW} />);
    fireEvent.click(rowButton('S-detail-empty'));
    within(detailPanel()!).getByText('このセッションにはターンがありません');
  });

  it('閉じるボタンと Esc で閉じ、ツールバーの「詳細パネル」で選択を保ったまま開き直せる', () => {
    render(<SessionListPage sessions={DETAIL_SESSIONS} now={NOW} />);
    fireEvent.click(rowButton('S-detail-a'));

    fireEvent.click(screen.getByRole('button', { name: '詳細パネルを閉じる' }));
    expect(detailPanel()).toBeNull();

    fireEvent.click(panelToggle());
    within(detailPanel()!).getByText('質問1');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(detailPanel()).toBeNull();
  });

  it('未選択のままツールバーから開くと案内文を出す', () => {
    render(<SessionListPage sessions={DETAIL_SESSIONS} now={NOW} />);
    fireEvent.click(panelToggle());
    within(detailPanel()!).getByText('一覧の行をクリックすると、ここに会話が表示されます');
  });

  it('選択中のセッションが絞り込みで一覧から消えてもパネルの表示は残る', () => {
    render(<SessionListPage sessions={DETAIL_SESSIONS} now={NOW} />);
    fireEvent.click(rowButton('S-detail-a'));
    fireEvent.click(chipButton('未終了'));
    expect(screen.queryAllByText('S-detail-a')).toHaveLength(1); // パネル内の ID のみ
    within(detailPanel()!).getByText('質問1');
  });
});

describe('SessionListPage: 詳細パネルの開閉アニメーション', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /** aria-hidden を無視して DOM 上のパネル要素を探す（閉じるアニメーション中も残っているかの確認用） */
  const panelInDom = () => document.querySelector('aside[aria-label="セッション詳細"]');

  it('閉じるとすぐ支援技術から隠し、アニメーションが終わってから DOM から外す', () => {
    vi.useFakeTimers();
    render(<SessionListPage sessions={DETAIL_SESSIONS} now={NOW} />);
    fireEvent.click(rowButton('S-detail-a'));
    fireEvent.click(screen.getByRole('button', { name: '詳細パネルを閉じる' }));

    // アニメーション中: DOM には残るが、aria-hidden + inert で操作対象から外れている
    expect(detailPanel()).toBeNull();
    const panel = panelInDom();
    expect(panel).not.toBeNull();
    const wrapper = panel!.parentElement!;
    expect(wrapper.getAttribute('aria-hidden')).toBe('true');
    expect(wrapper.hasAttribute('inert')).toBe(true);

    act(() => {
      vi.advanceTimersByTime(279);
    });
    expect(panelInDom()).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(panelInDom()).toBeNull();
  });

  it('閉じている途中で開き直すと、DOM から外さずにそのまま表示を続ける', () => {
    vi.useFakeTimers();
    render(<SessionListPage sessions={DETAIL_SESSIONS} now={NOW} />);
    fireEvent.click(rowButton('S-detail-a'));
    fireEvent.click(screen.getByRole('button', { name: '詳細パネルを閉じる' }));
    act(() => {
      vi.advanceTimersByTime(100);
    });
    fireEvent.click(panelToggle());

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    const panel = detailPanel();
    expect(panel).not.toBeNull();
    expect(panel!.parentElement!.hasAttribute('aria-hidden')).toBe(false);
    expect(panel!.parentElement!.hasAttribute('inert')).toBe(false);
    within(panel!).getByText('質問1');
  });
});
