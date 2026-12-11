// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Session, Turn } from '../../types/session';
import type { SessionsState } from '../sessions/useSessions';
import { ErrorsContent } from './ErrorsContent';
import { ExpectedAnswerSaveError, type SaveResolved } from './expectedAnswerApi';
import { useResolvedFlags } from './useResolvedFlags';

afterEach(cleanup);

const NOW = new Date('2026-12-09T09:00:00Z');

const turn = (index: number, createdAt: string, over: Partial<Turn> = {}): Turn => ({
  index,
  createdAt,
  userText: `Q-${index}`,
  answer: 'ANSWERED-OK',
  unsafe: false,
  unanswered: false,
  unansweredSource: 'inferred',
  ...over,
});

const session = (id: string, turns: Turn[]): Session => ({
  id,
  startedAt: turns[0]?.createdAt ?? '2026-12-09T01:00:00.000Z',
  durationSec: 30,
  turnCount: turns.length,
  unansweredCount: turns.filter((t) => t.unanswered).length,
  unsafeCount: 0,
  endReason: 'closed',
  mode: 'デパート',
  model: 'model-x',
  turns,
});

// 今日（12/9 JST）に 2 件、昨日（12/8 JST）に 1 件の回答不可。回答できたターンが 2 件
const SESSIONS: Session[] = [
  session('20261209T010000Z-aaaaaaaa', [
    turn(1, '2026-12-09T01:00:00.000Z', { userText: 'TODAY-STAFF', unanswered: true, answer: '確認いたしかねます。係員にお尋ねください' }),
    turn(2, '2026-12-09T01:01:00.000Z'),
    turn(3, '2026-12-09T01:02:00.000Z', { userText: 'TODAY-FLAG', unanswered: true, unansweredSource: 'flag', answer: 'FLAG-ONLY' }),
  ]),
  session('20261208T010000Z-bbbbbbbb', [
    turn(1, '2026-12-08T01:00:00.000Z', { userText: 'YDAY-NONE', unanswered: true, answer: 'お取り扱いがございません' }),
    turn(2, '2026-12-08T01:01:00.000Z'),
  ]),
  session('20261207T010000Z-cccccccc', [turn(1, '2026-12-07T01:00:00.000Z')]),
];

const ready = (sessions: Session[]): SessionsState => ({
  status: 'ready',
  sessions,
  issues: [],
  source: { pattern: '/data/*.jsonl', fileCount: sessions.length, loadedAt: NOW.toISOString() },
});

const list = () => screen.getByRole('region', { name: 'エラーのQ&A一覧' });
const questions = () => within(list()).queryAllByRole('article').map((a) => within(a).getAllByRole('definition')[0]!.textContent);
const chip = (label: string) => within(list()).getByRole('button', { name: new RegExp(`^${label}\\d+$`) });

describe('ErrorsContent', () => {
  it('loading / error / ファイル 0 件はタイトル「エラー解析」で状態を出す', () => {
    const { rerender } = render(<ErrorsContent state={{ status: 'loading' }} now={NOW} />);
    screen.getByRole('heading', { name: 'エラー解析' });
    screen.getByText('読み込み中…');
    rerender(<ErrorsContent state={{ status: 'error', error: new Error('boom') }} now={NOW} />);
    within(screen.getByRole('alert')).getByText('boom');
    rerender(<ErrorsContent state={ready([])} now={NOW} />);
    screen.getByText('ログファイルが見つかりません');
    expect(screen.queryByRole('region', { name: 'エラーのQ&A一覧' })).toBeNull();
  });

  it('エラー（回答不可）の Q&A だけを新しい順・日付グループで表示する', () => {
    render(<ErrorsContent state={ready(SESSIONS)} now={NOW} />);
    expect(questions()).toEqual(['TODAY-FLAG', 'TODAY-STAFF', 'YDAY-NONE']);
    expect(screen.queryByText('ANSWERED-OK')).toBeNull();
    const headers = within(list()).getAllByRole('button', { expanded: true });
    expect(headers.map((h) => h.textContent)).toEqual(['今日12月9日（水）2', '昨日12月8日（火）1']);
  });

  it('KPI: 件数・率・該当セッション・係員誘導', () => {
    render(<ErrorsContent state={ready(SESSIONS)} now={NOW} />);
    const kpi = within(screen.getByRole('region', { name: 'サマリー' }));
    kpi.getByText('3 件');
    kpi.getByText('全 6 ターン中');
    kpi.getByText('50%');
    kpi.getByText('本文推定 2 件を含む');
    kpi.getByText('2 / 3');
    kpi.getByText('1 件');
    kpi.getByText('エラーのうち 33%');
    kpi.getByText('0 件');
    kpi.getByText('エラーのうち 0%');
  });

  it('カード: 短縮ID・ターン番号・タグ・推定ラベル・語句ハイライト', () => {
    render(<ErrorsContent state={ready(SESSIONS)} now={NOW} />);
    const card = screen.getByRole('article', { name: '20261209T010000Z-aaaaaaaa のターン 1' });
    within(card).getByText('aaaaaaaa');
    within(card).getByText('#1');
    within(card).getByText('確認できない');
    within(card).getByText('係員へ誘導');
    within(card).getByText('推定');
    expect([...card.querySelectorAll('mark')].map((m) => m.textContent)).toEqual(['いたしかねます', '係員にお尋ね']);

    const flagCard = screen.getByRole('article', { name: '20261209T010000Z-aaaaaaaa のターン 3' });
    expect(within(flagCard).queryByText('推定')).toBeNull();
    within(flagCard).getByText('その他');
  });

  it('パターンで絞り込み、件数はチップに出る。「その他」は該当があるときだけ', () => {
    render(<ErrorsContent state={ready(SESSIONS)} now={NOW} />);
    expect(chip('すべて').getAttribute('aria-pressed')).toBe('true');
    expect(chip('取扱いなし').textContent).toBe('取扱いなし1');
    fireEvent.click(chip('取扱いなし'));
    expect(chip('取扱いなし').getAttribute('aria-pressed')).toBe('true');
    expect(questions()).toEqual(['YDAY-NONE']);
    fireEvent.click(chip('その他'));
    expect(questions()).toEqual(['TODAY-FLAG']);
  });

  it('「その他」に該当が無ければチップもバーも出さない', () => {
    render(<ErrorsContent state={ready([SESSIONS[1]!])} now={NOW} />);
    expect(within(list()).queryByRole('button', { name: /^その他/ })).toBeNull();
    expect(screen.queryByRole('meter', { name: 'その他' })).toBeNull();
    screen.getByRole('meter', { name: '取扱いなし' });
  });

  it('検索で絞り込み、0 件なら空メッセージと CSV ボタン無効', () => {
    render(<ErrorsContent state={ready(SESSIONS)} now={NOW} />);
    const csv = screen.getByRole('button', { name: 'CSV出力' });
    expect(csv.hasAttribute('disabled')).toBe(false);
    const search = screen.getByRole('searchbox', { name: '質問・回答を検索' });

    fireEvent.change(search, { target: { value: 'お取り扱い' } });
    expect(questions()).toEqual(['YDAY-NONE']);
    expect(chip('すべて').textContent).toBe('すべて1');

    fireEvent.change(search, { target: { value: 'NO-SUCH-TEXT' } });
    screen.getByText('該当するQ&Aはありません');
    expect(csv.hasAttribute('disabled')).toBe(true);
  });

  it('日付グループを折りたためる', () => {
    render(<ErrorsContent state={ready(SESSIONS)} now={NOW} />);
    const today = within(list()).getByRole('button', { name: /^今日/ });
    fireEvent.click(today);
    expect(today.getAttribute('aria-expanded')).toBe('false');
    expect(questions()).toEqual(['YDAY-NONE']);
  });

  it('エラーが 0 件でも画面は出し、空メッセージを表示する', () => {
    render(<ErrorsContent state={ready([SESSIONS[2]!])} now={NOW} />);
    screen.getByText('該当するQ&Aはありません');
    within(screen.getByRole('region', { name: 'サマリー' })).getByText('エラーなし');
  });

  it('claude: false のターンは回答不可でなくても表示し、タグ・KPI・絞り込みに出る', () => {
    const sessions: Session[] = [
      ...SESSIONS,
      session('20261209T020000Z-dddddddd', [
        turn(1, '2026-12-09T02:00:00.000Z', { userText: 'CLAUDE-FALSE', answer: 'ANSWERED-OK', claude: false }),
        turn(2, '2026-12-09T02:01:00.000Z', { userText: 'CLAUDE-TRUE', answer: 'ANSWERED-OK', claude: true }),
      ]),
    ];
    render(<ErrorsContent state={ready(sessions)} now={NOW} />);
    expect(questions()).toEqual(['CLAUDE-FALSE', 'TODAY-FLAG', 'TODAY-STAFF', 'YDAY-NONE']);

    const card = screen.getByRole('article', { name: '20261209T020000Z-dddddddd のターン 1' });
    within(card).getByText('claude: false');
    expect(within(card).queryByText('推定')).toBeNull();
    expect(within(card).queryByText('その他')).toBeNull();

    const kpi = within(screen.getByRole('region', { name: 'サマリー' }));
    kpi.getByText('4 件');
    kpi.getByText('全 8 ターン中');
    // claude: false（1/4）と係員へ誘導（1/4）の両カード
    expect(kpi.getAllByText('エラーのうち 25%')).toHaveLength(2);

    fireEvent.click(chip('claude: false'));
    expect(questions()).toEqual(['CLAUDE-FALSE']);
  });
});

describe('ErrorsContent: 解決済み', () => {
  // TODAY-FLAG（turn 3）だけ解決済み
  const WITH_RESOLVED: Session[] = SESSIONS.map((s, i) =>
    i === 0 ? { ...s, turns: s.turns.map((t) => (t.index === 3 ? { ...t, resolved: true } : t)) } : s,
  );
  const card = (question: string) =>
    within(list())
      .getAllByRole('article')
      .find((a) => within(a).getAllByRole('definition')[0]!.textContent === question)!;

  it('解決状況のチップで絞り込み、もう一方の絞り込み後の件数を出す。保存できないときはラベルだけ出す', () => {
    render(<ErrorsContent state={ready(WITH_RESOLVED)} now={NOW} />);
    const status = within(list()).getByRole('group', { name: '解決状況' });
    expect(within(status).getAllByRole('button').map((b) => b.textContent)).toEqual(['全件3', '未解決2', '解決済み1']);
    expect(within(card('TODAY-FLAG')).getByText('解決済み')).toBeTruthy();
    expect(within(list()).queryByRole('checkbox')).toBeNull();

    fireEvent.click(chip('未解決'));
    expect(questions()).toEqual(['TODAY-STAFF', 'YDAY-NONE']);
    expect(chip('すべて').textContent).toBe('すべて2');

    fireEvent.click(chip('解決済み'));
    expect(questions()).toEqual(['TODAY-FLAG']);

    // パターンで絞ると、解決状況の件数もそのパターン内の件数になる
    fireEvent.click(chip('全件'));
    fireEvent.click(chip('係員へ誘導'));
    expect(within(status).getAllByRole('button').map((b) => b.textContent)).toEqual(['全件1', '未解決1', '解決済み0']);
  });

  function deferredSave() {
    const pending: Array<{ resolve: () => void; reject: (e: unknown) => void }> = [];
    const save = vi.fn<SaveResolved>(
      () =>
        new Promise<void>((resolve, reject) => {
          pending.push({ resolve, reject });
        }),
    );
    return { save, pending };
  }

  function Harness({ save }: { save: SaveResolved }) {
    const { state, save: saveAndApply } = useResolvedFlags(ready(WITH_RESOLVED), save);
    return <ErrorsContent state={state} now={NOW} onSaveResolved={saveAndApply} />;
  }

  it('チェックすると保存し、成功してから表示と件数が変わる。外すと false で保存する', async () => {
    const { save, pending } = deferredSave();
    render(<Harness save={save} />);
    const box = () => within(card('TODAY-STAFF')).getByRole('checkbox', { name: '解決済み' }) as HTMLInputElement;
    expect(box().checked).toBe(false);
    expect((within(card('TODAY-FLAG')).getByRole('checkbox') as HTMLInputElement).checked).toBe(true);

    fireEvent.click(box());
    expect(save).toHaveBeenCalledWith({ sessionId: '20261209T010000Z-aaaaaaaa', turnIndex: 1 }, true);
    expect(box().disabled).toBe(true);
    expect(box().checked).toBe(false);
    await act(async () => pending[0]!.resolve());
    expect(box().checked).toBe(true);
    expect(box().disabled).toBe(false);
    expect(chip('解決済み').textContent).toBe('解決済み2');

    fireEvent.click(box());
    expect(save).toHaveBeenLastCalledWith({ sessionId: '20261209T010000Z-aaaaaaaa', turnIndex: 1 }, false);
    await act(async () => pending[1]!.resolve());
    expect(box().checked).toBe(false);
  });

  it('保存に失敗したらチェックを戻し、理由を出す', async () => {
    const { save, pending } = deferredSave();
    render(<Harness save={save} />);
    const box = () => within(card('YDAY-NONE')).getByRole('checkbox', { name: '解決済み' }) as HTMLInputElement;
    fireEvent.click(box());
    await act(async () => pending[0]!.reject(new ExpectedAnswerSaveError('file_changed')));
    expect(box().checked).toBe(false);
    expect(within(card('YDAY-NONE')).getByRole('alert').textContent).toBe(
      '保存中にログファイルが更新されました。もう一度保存してください',
    );
  });
});
