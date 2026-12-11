// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Session, Turn } from '../../types/session';
import type { SessionsState } from '../sessions/useSessions';
import { ErrorsContent } from './ErrorsContent';
import { ExpectedAnswerSaveError, type SaveExpectedAnswer } from './expectedAnswerApi';
import { useExpectedAnswers } from './useExpectedAnswers';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const NOW = new Date('2026-12-09T09:00:00Z');
const ID = '20261209T010000Z-aaaaaaaa';

const turn = (index: number, over: Partial<Turn> = {}): Turn => ({
  index,
  createdAt: `2026-12-09T01:0${index}:00.000Z`,
  userText: `Q-${index}`,
  answer: 'お取り扱いがございません',
  unsafe: false,
  unanswered: true,
  unansweredSource: 'flag',
  ...over,
});

// turn 1: 期待する回答なし / turn 2: 保存済み / turn 3: 回答できた（エラーではないので一覧に出ない）
const SESSION: Session = {
  id: ID,
  startedAt: '2026-12-09T01:00:00.000Z',
  durationSec: 30,
  turnCount: 3,
  unansweredCount: 2,
  unsafeCount: 0,
  endReason: 'closed',
  mode: 'デパート',
  model: 'model-x',
  turns: [
    turn(1, { answer: '係員にお尋ねください' }),
    turn(2, { expectedAnswer: '保存済みの期待' }),
    turn(3, { unanswered: false, answer: 'OK' }),
  ],
};

const ready = (sessions: Session[]): SessionsState => ({
  status: 'ready',
  sessions,
  issues: [],
  source: { pattern: '/data/*.jsonl', fileCount: sessions.length, loadedAt: NOW.toISOString() },
});

const card = (index: number) => screen.getByRole('article', { name: `${ID} のターン ${index}` });
const input = (index: number) => within(card(index)).getByRole('textbox', { name: '期待する回答' }) as HTMLTextAreaElement;
const submit = (index: number) => within(card(index)).getByRole('button', { name: '保存' }) as HTMLButtonElement;
const type = (index: number, value: string) => fireEvent.change(input(index), { target: { value } });

/** 外から resolve / reject できる保存関数 */
function deferredSave() {
  const pending: Array<{ resolve: () => void; reject: (e: unknown) => void }> = [];
  const save = vi.fn<SaveExpectedAnswer>(
    () =>
      new Promise<void>((resolve, reject) => {
        pending.push({ resolve, reject });
      }),
  );
  return { save, pending };
}

describe('期待する回答の入力欄', () => {
  it('保存関数が無い（本番ビルド）ときは入力欄を出さず、保存済みの値だけ読み取り専用で表示する', () => {
    render(<ErrorsContent state={ready([SESSION])} now={NOW} />);
    expect(screen.queryByRole('textbox', { name: '期待する回答' })).toBeNull();
    within(card(2)).getByText('期待');
    within(card(2)).getByText('保存済みの期待');
    expect(within(card(1)).queryByText('期待')).toBeNull();
  });

  it('保存済みの値を初期値にし、未変更・空・空白だけのときは保存できない', () => {
    const { save } = deferredSave();
    render(<ErrorsContent state={ready([SESSION])} now={NOW} onSaveExpectedAnswer={save} />);
    expect(input(1).value).toBe('');
    expect(input(2).value).toBe('保存済みの期待');
    within(card(2)).getByText('保存済み');
    expect(submit(1).disabled).toBe(true);
    expect(submit(2).disabled).toBe(true);

    type(1, '  \n ');
    expect(submit(1).disabled).toBe(true);
    type(1, '正しい回答');
    expect(submit(1).disabled).toBe(false);
    type(2, '');
    expect(submit(2).disabled).toBe(true);
    type(2, '変更');
    within(card(2)).getByText('未保存の変更があります');
    expect(submit(2).disabled).toBe(false);
    // ボットの回答（answer）の表示は変わらない
    within(card(2)).getByText('お取り扱いがございません');
  });

  it('送信中は入力・ボタンを無効にして「保存中…」、成功したら「保存しました」', async () => {
    const { save, pending } = deferredSave();
    render(<ErrorsContent state={ready([SESSION])} now={NOW} onSaveExpectedAnswer={save} />);
    type(1, '正しい回答');
    fireEvent.click(submit(1));

    expect(save).toHaveBeenCalledWith({ sessionId: ID, turnIndex: 1 }, '正しい回答');
    within(card(1)).getByText('保存中…');
    expect(input(1).disabled).toBe(true);
    expect(submit(1).disabled).toBe(true);

    await act(async () => pending[0]!.resolve());
    within(card(1)).getByText('保存しました');
    expect(input(1).disabled).toBe(false);
  });

  it('失敗したら理由を role="alert" で表示し、入力を続けられる。編集すると表示を消す', async () => {
    const { save, pending } = deferredSave();
    render(<ErrorsContent state={ready([SESSION])} now={NOW} onSaveExpectedAnswer={save} />);
    type(1, '正しい回答');
    fireEvent.click(submit(1));
    await act(async () => pending[0]!.reject(new ExpectedAnswerSaveError('turn_ambiguous')));

    expect(within(card(1)).getByRole('alert').textContent).toBe('同じターン番号の行が複数あるため保存できません');
    expect(input(1).value).toBe('正しい回答');
    expect(submit(1).disabled).toBe(false);
    type(1, '正しい回答。');
    expect(within(card(1)).queryByRole('alert')).toBeNull();
  });

  it('想定外の例外はコンソールに出し、画面には汎用の失敗メッセージを出す', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { save, pending } = deferredSave();
    render(<ErrorsContent state={ready([SESSION])} now={NOW} onSaveExpectedAnswer={save} />);
    type(1, '正しい回答');
    fireEvent.click(submit(1));
    const boom = new Error('boom');
    await act(async () => pending[0]!.reject(boom));
    expect(within(card(1)).getByRole('alert').textContent).toContain('予期しないエラー');
    expect(consoleError).toHaveBeenCalledWith(expect.any(String), boom);
  });
});

/** App.tsx と同じ組み合わせ（useExpectedAnswers で保存した値を画面のデータに重ねる） */
function Harness({ save }: { save: SaveExpectedAnswer }) {
  const { state, save: saveAndApply } = useExpectedAnswers(ready([SESSION]), save);
  return <ErrorsContent state={state} now={NOW} onSaveExpectedAnswer={saveAndApply} />;
}

describe('useExpectedAnswers との組み合わせ', () => {
  it('保存しても他のカードの入力中テキストは消えず、カードを作り直しても保存した値が出る', async () => {
    const { save, pending } = deferredSave();
    render(<Harness save={save} />);
    type(2, '入力中のテキスト');
    type(1, '正しい回答');
    fireEvent.click(submit(1));
    await act(async () => pending[0]!.resolve());

    within(card(1)).getByText('保存しました');
    expect(input(2).value).toBe('入力中のテキスト');

    // 絞り込みでカードを外して戻す（カードは作り直され、入力欄の初期値はデータから取る）
    const list = screen.getByRole('region', { name: 'エラーのQ&A一覧' });
    fireEvent.click(within(list).getByRole('button', { name: /^取扱いなし\d+$/ }));
    expect(screen.queryByRole('article', { name: `${ID} のターン 1` })).toBeNull();
    fireEvent.click(within(list).getByRole('button', { name: /^すべて\d+$/ }));
    expect(input(1).value).toBe('正しい回答');
    within(card(1)).getByText('保存済み');
  });

  it('保存に失敗したら画面のデータは変えない', async () => {
    const { save, pending } = deferredSave();
    render(<Harness save={save} />);
    type(1, '正しい回答');
    fireEvent.click(submit(1));
    await act(async () => pending[0]!.reject(new ExpectedAnswerSaveError('write_failed')));

    const list = screen.getByRole('region', { name: 'エラーのQ&A一覧' });
    fireEvent.click(within(list).getByRole('button', { name: /^取扱いなし\d+$/ }));
    fireEvent.click(within(list).getByRole('button', { name: /^すべて\d+$/ }));
    expect(input(1).value).toBe('');
  });
});
