import { describe, expect, it, vi } from 'vitest';
import { ExpectedAnswerSaveError, postExpectedAnswer } from './expectedAnswerApi';

const TARGET = { sessionId: '20261201T060000Z-0000e0a1', turnIndex: 3 };

const jsonResponse = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });

async function codeOf(promise: Promise<void>): Promise<string> {
  try {
    await promise;
  } catch (e) {
    if (e instanceof ExpectedAnswerSaveError) return e.code;
    throw e;
  }
  throw new Error('reject されませんでした');
}

describe('postExpectedAnswer', () => {
  it('POST /api/expected-answer に JSON で送り、ok: true なら resolve する', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { ok: true, ...TARGET, expectedAnswer: '期待', action: 'added' }),
    );
    await postExpectedAnswer(TARGET, '期待', fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe('/api/expected-answer');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(String(init?.body))).toEqual({ ...TARGET, expectedAnswer: '期待' });
  });

  it('サーバのエラーコードをそのまま ExpectedAnswerSaveError.code にする', async () => {
    const fetchImpl = async () => jsonResponse(404, { ok: false, error: 'turn_not_found' });
    expect(await codeOf(postExpectedAnswer(TARGET, '期待', fetchImpl))).toBe('turn_not_found');
  });

  it('未知のエラーコード・JSON でない応答（エンドポイントが無い本番など）は unexpected_response', async () => {
    expect(await codeOf(postExpectedAnswer(TARGET, 'v', async () => jsonResponse(500, { ok: false, error: 'x' })))).toBe(
      'unexpected_response',
    );
    const html = async () => new Response('<!doctype html>', { status: 200, headers: { 'Content-Type': 'text/html' } });
    expect(await codeOf(postExpectedAnswer(TARGET, 'v', html))).toBe('unexpected_response');
    const broken = async () => new Response('{', { status: 200, headers: { 'Content-Type': 'application/json' } });
    expect(await codeOf(postExpectedAnswer(TARGET, 'v', broken))).toBe('unexpected_response');
    // 200 でも ok: true でなければ成功にしない
    expect(await codeOf(postExpectedAnswer(TARGET, 'v', async () => jsonResponse(200, { ok: false })))).toBe(
      'unexpected_response',
    );
  });

  it('通信できない（fetch が TypeError で reject）ときは network_error', async () => {
    const fetchImpl = async (): Promise<Response> => {
      throw new TypeError('Failed to fetch');
    };
    expect(await codeOf(postExpectedAnswer(TARGET, 'v', fetchImpl))).toBe('network_error');
  });
});
