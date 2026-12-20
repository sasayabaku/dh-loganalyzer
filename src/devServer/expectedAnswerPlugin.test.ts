// 保存 API（Node 側）のテスト。実データ（data/sessions/）には触れず、OS の一時フォルダに合成 fixture を置いて書き換える。
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fixtureText } from '../lib/logs/__fixtures__/fixtures';
import type { ExpectedAnswerRequest } from '../lib/logs/expectedAnswer';
import {
  MAX_BODY_BYTES,
  SelfWriteTracker,
  createExpectedAnswerHandler,
  createResolvedHandler,
  createSerializer,
  saveExpectedAnswer,
  type DevRequest,
  type DevResponse,
} from './expectedAnswerPlugin';

const ID = '20261201T060000Z-0000e0a1';
const FIXTURE = fixtureText('expected-answer');
const encode = (s: string): Uint8Array => new TextEncoder().encode(s);
const decode = (b: Uint8Array): string => new TextDecoder('utf-8', { ignoreBOM: true }).decode(b);

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'dh-expected-answer-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const file = (): string => join(dir, `${ID}.jsonl`);
const put = (text: string | Uint8Array) => writeFile(file(), typeof text === 'string' ? encode(text) : text, { flag: 'w' });
const read = async (): Promise<string> => decode(await readFile(file()));
const request = (over: Partial<ExpectedAnswerRequest> = {}): ExpectedAnswerRequest => ({
  sessionId: ID,
  turnIndex: 1,
  expectedAnswer: '正しい回答',
  ...over,
});

describe('saveExpectedAnswer', () => {
  it('該当行にキーを追加し、ほかのバイトは変えない。一時ファイルは残らない', async () => {
    await put(FIXTURE);
    const result = await saveExpectedAnswer(dir, request());
    expect(result).toMatchObject({ ok: true, action: 'added' });
    const text = await read();
    const before = FIXTURE.split('\n');
    const after = text.split('\n');
    expect(after[1]).toBe(`${before[1]!.slice(0, -1)},"expected_answer":"正しい回答"}`);
    expect(after.filter((_, i) => i !== 1)).toEqual(before.filter((_, i) => i !== 1));
    expect(await readdir(dir)).toEqual([`${ID}.jsonl`]);
  });

  it('既存の値を置換する。同じ値なら書き込まない（unchanged）', async () => {
    await put(FIXTURE);
    expect(await saveExpectedAnswer(dir, request({ turnIndex: 2, expectedAnswer: '更新' }))).toMatchObject({
      ok: true,
      action: 'replaced',
    });
    expect(await read()).toBe(FIXTURE.replace('"expected_answer":"既存の期待"', '"expected_answer":"更新"'));
    expect(await saveExpectedAnswer(dir, request({ turnIndex: 2, expectedAnswer: '更新' }))).toMatchObject({
      ok: true,
      action: 'unchanged',
    });
  });

  it('CRLF・BOM・末尾改行なしのファイルもそのまま保持する', async () => {
    const original = `\uFEFF${FIXTURE.replace(/\n/g, '\r\n').replace(/\r\n$/, '')}`;
    await put(original);
    await saveExpectedAnswer(dir, request());
    const text = await read();
    expect(text.startsWith('\uFEFF')).toBe(true);
    expect(text.split('\r\n').filter((_, i) => i !== 1)).toEqual(original.split('\r\n').filter((_, i) => i !== 1));
  });

  it('ファイルが無い・フォルダが無い・ファイルでない場合は session_not_found', async () => {
    expect(await saveExpectedAnswer(dir, request())).toEqual({ ok: false, error: 'session_not_found' });
    expect(await saveExpectedAnswer(join(dir, 'missing'), request())).toEqual({ ok: false, error: 'session_not_found' });
    await mkdir(file(), { recursive: true });
    expect(await saveExpectedAnswer(dir, request())).toEqual({ ok: false, error: 'session_not_found' });
  });

  it('形式外の session_id はファイルを探さずに拒否する（多層防御）', async () => {
    await put(FIXTURE);
    expect(await saveExpectedAnswer(dir, request({ sessionId: `../${ID}` }))).toEqual({
      ok: false,
      error: 'session_not_found',
    });
  });

  it('対象 turn が無い・複数ある場合はファイルを変えない', async () => {
    await put(FIXTURE);
    expect(await saveExpectedAnswer(dir, request({ turnIndex: 9 }))).toEqual({ ok: false, error: 'turn_not_found' });
    const dup = `${FIXTURE}${FIXTURE.split('\n')[1]}\n`;
    await put(dup);
    expect(await saveExpectedAnswer(dir, request())).toEqual({ ok: false, error: 'turn_ambiguous' });
    expect(await read()).toBe(dup);
  });

  it('UTF-8 として読めないファイルは invalid_encoding で、ファイルを変えない', async () => {
    const bytes = new Uint8Array([...encode(FIXTURE), 0xff, 0xfe, 0x0a]);
    await put(bytes);
    expect(await saveExpectedAnswer(dir, request())).toEqual({ ok: false, error: 'invalid_encoding' });
    expect([...(await readFile(file()))]).toEqual([...bytes]);
  });

  it('読んでから置き換えるまでにファイルが変わったら（追記など）置き換えない', async () => {
    await put(FIXTURE);
    const appended = `${FIXTURE}{"record_type":"unknown"}\n`;
    const result = await saveExpectedAnswer(dir, request(), { beforeCommit: () => put(appended) });
    expect(result).toEqual({ ok: false, error: 'file_changed' });
    expect(await read()).toBe(appended);
    expect(await readdir(dir)).toEqual([`${ID}.jsonl`]);
  });

  it('置き換えの直前に beforeCommit へ実パスを渡す', async () => {
    await put(FIXTURE);
    const beforeCommit = vi.fn();
    const result = await saveExpectedAnswer(dir, request(), { beforeCommit });
    expect(result.ok).toBe(true);
    expect(beforeCommit).toHaveBeenCalledTimes(1);
    expect(String(beforeCommit.mock.calls[0]?.[0]).endsWith(`${ID}.jsonl`)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// HTTP ハンドラ
// ---------------------------------------------------------------------------

interface FakeResponse extends DevResponse {
  headers: Record<string, string>;
  body: string;
}

function fakeResponse(): FakeResponse {
  return {
    statusCode: 0,
    headers: {},
    body: '',
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
    end(body) {
      this.body = body;
    },
  };
}

function fakeRequest(
  body: string | Uint8Array,
  { method = 'POST', headers = {} }: { method?: string; headers?: Record<string, string> } = {},
): DevRequest {
  const bytes = typeof body === 'string' ? encode(body) : body;
  return {
    method,
    headers: { host: 'localhost:1420', 'content-type': 'application/json', ...headers },
    async *[Symbol.asyncIterator]() {
      // 分割して届く本文を模す
      for (let i = 0; i < bytes.length; i += 1000) yield bytes.subarray(i, i + 1000);
    },
  };
}

describe('createExpectedAnswerHandler', () => {
  const logger = { info: vi.fn(), error: vi.fn() };
  const onWrite = vi.fn();

  afterEach(() => {
    vi.clearAllMocks();
  });

  async function call(req: DevRequest) {
    const res = fakeResponse();
    await createExpectedAnswerHandler({ sessionsDir: dir, logger, onWrite })(req, res);
    return { status: res.statusCode, body: JSON.parse(res.body) as Record<string, unknown>, res };
  }

  const json = (over: Record<string, unknown> = {}) => JSON.stringify({ ...request(), ...over });

  it('成功: 200 と保存内容を返し、onWrite を呼ぶ。ログに入力値を出さない', async () => {
    await put(FIXTURE);
    const { status, body, res } = await call(fakeRequest(json(), { headers: { origin: 'http://localhost:1420' } }));
    expect(status).toBe(200);
    expect(body).toEqual({ ok: true, sessionId: ID, turnIndex: 1, expectedAnswer: '正しい回答', action: 'added' });
    expect(res.headers['content-type']).toBe('application/json; charset=utf-8');
    expect(onWrite).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain('正しい回答');
    expect((await read()).split('\n')[1]).toContain('"expected_answer":"正しい回答"');
  });

  it('POST 以外は 405（Allow: POST）', async () => {
    const { status, body, res } = await call(fakeRequest('', { method: 'GET' }));
    expect(status).toBe(405);
    expect(body).toEqual({ ok: false, error: 'method_not_allowed' });
    expect(res.headers.allow).toBe('POST');
  });

  it('別オリジン・読めない Origin は 403', async () => {
    for (const origin of ['http://evil.example', 'null']) {
      const { status, body } = await call(fakeRequest(json(), { headers: { origin } }));
      expect(status).toBe(403);
      expect(body).toEqual({ ok: false, error: 'forbidden_origin' });
    }
  });

  it('application/json 以外は 415', async () => {
    const { status, body } = await call(fakeRequest(json(), { headers: { 'content-type': 'text/plain' } }));
    expect(status).toBe(415);
    expect(body).toEqual({ ok: false, error: 'unsupported_media_type' });
  });

  it('本文が上限を超えたら 413（Content-Length の申告・実際の大きさのどちらでも）', async () => {
    const big = json({ expectedAnswer: 'x'.repeat(MAX_BODY_BYTES) });
    expect((await call(fakeRequest(big))).status).toBe(413);
    expect((await call(fakeRequest('{}', { headers: { 'content-length': String(MAX_BODY_BYTES + 1) } }))).status).toBe(413);
  });

  it('JSON として読めない・UTF-8 でない本文は 400 invalid_request', async () => {
    expect((await call(fakeRequest('{'))).body).toEqual({ ok: false, error: 'invalid_request' });
    expect((await call(fakeRequest(new Uint8Array([0x7b, 0xff, 0x7d])))).body).toEqual({
      ok: false,
      error: 'invalid_request',
    });
  });

  it('検証エラー（session_id・turnIndex・空の値）は 400 で、ファイルを変えない', async () => {
    await put(FIXTURE);
    expect((await call(fakeRequest(json({ sessionId: '../../etc' })))).body).toEqual({
      ok: false,
      error: 'invalid_session_id',
    });
    expect((await call(fakeRequest(json({ turnIndex: 0 })))).body).toEqual({ ok: false, error: 'invalid_turn_index' });
    expect((await call(fakeRequest(json({ expectedAnswer: '  ' })))).body).toEqual({ ok: false, error: 'empty_value' });
    expect(await read()).toBe(FIXTURE);
    expect(onWrite).not.toHaveBeenCalled();
  });

  it('見つからない turn は 404、重複は 409', async () => {
    await put(FIXTURE);
    expect(await call(fakeRequest(json({ turnIndex: 9 })))).toMatchObject({
      status: 404,
      body: { ok: false, error: 'turn_not_found' },
    });
    await put(`${FIXTURE}${FIXTURE.split('\n')[1]}\n`);
    expect(await call(fakeRequest(json()))).toMatchObject({ status: 409, body: { ok: false, error: 'turn_ambiguous' } });
  });

  it('同じファイルへの同時保存は順番に処理され、両方の変更が残る', async () => {
    await put(FIXTURE);
    const handler = createExpectedAnswerHandler({ sessionsDir: dir, logger, onWrite });
    const results = await Promise.all(
      [1, 3, 4].map(async (turnIndex) => {
        const res = fakeResponse();
        await handler(fakeRequest(json({ turnIndex, expectedAnswer: `期待${turnIndex}` })), res);
        return res.statusCode;
      }),
    );
    expect(results).toEqual([200, 200, 200]);
    const lines = (await read()).split('\n');
    expect(lines[1]).toContain('"expected_answer":"期待1"');
    expect(lines[3]).toContain('"expected_answer":"期待3"');
    expect(lines[4]).toContain('"expected_answer":"期待4"');
  });
});

describe('SelfWriteTracker', () => {
  it('mark したファイルは期間内なら何度でも true、期間を過ぎたら false。パスの区切り・大文字小文字の違いは同一視する', () => {
    let now = 1000;
    const tracker = new SelfWriteTracker(3000, () => now);
    tracker.mark('C:\\work\\data\\sessions\\a.jsonl');
    expect(tracker.isRecent('c:/work/data/sessions/a.jsonl')).toBe(true);
    expect(tracker.isRecent('C:/work/data/sessions/a.jsonl')).toBe(true);
    expect(tracker.isRecent('C:/work/data/sessions/b.jsonl')).toBe(false);
    now = 4000;
    expect(tracker.isRecent('C:/work/data/sessions/a.jsonl')).toBe(true);
    now = 4001;
    expect(tracker.isRecent('C:/work/data/sessions/a.jsonl')).toBe(false);
  });
});

describe('createResolvedHandler', () => {
  const logger = { info: vi.fn(), error: vi.fn() };
  const onWrite = vi.fn();

  afterEach(() => {
    vi.clearAllMocks();
  });

  // 合成データ。区切りの空白なし・LF（fixture の改行コードに依存しない）
  const turnLine = (index: number, extra = ''): string =>
    `{"record_type":"turn","session_id":"${ID}","turn_index":${index},"answer":"a","score":0.0${extra}}`;
  const TEXT = `${turnLine(1)}\n${turnLine(2)}\n`;

  async function call(body: Record<string, unknown>, handler = createResolvedHandler({ sessionsDir: dir, logger, onWrite })) {
    const res = fakeResponse();
    await handler(fakeRequest(JSON.stringify({ sessionId: ID, turnIndex: 1, resolved: true, ...body })), res);
    return { status: res.statusCode, body: JSON.parse(res.body) as Record<string, unknown> };
  }

  it('true で resolved: true を追加し、false でキーを削除して元に戻す', async () => {
    await put(TEXT);
    expect(await call({})).toEqual({
      status: 200,
      body: { ok: true, sessionId: ID, turnIndex: 1, resolved: true, action: 'added' },
    });
    expect(await read()).toBe(`${turnLine(1, ',"resolved":true')}\n${turnLine(2)}\n`);
    expect(onWrite).toHaveBeenCalledTimes(1);

    expect((await call({})).body).toMatchObject({ action: 'unchanged' });
    expect(onWrite).toHaveBeenCalledTimes(1);

    expect((await call({ resolved: false })).body).toMatchObject({ ok: true, resolved: false, action: 'removed' });
    expect(await read()).toBe(TEXT);
  });

  it('resolved が boolean でない・turn が無い場合はファイルを変えない', async () => {
    await put(TEXT);
    expect(await call({ resolved: 'true' })).toEqual({ status: 400, body: { ok: false, error: 'invalid_request' } });
    expect(await call({ turnIndex: 9 })).toEqual({ status: 404, body: { ok: false, error: 'turn_not_found' } });
    expect(await read()).toBe(TEXT);
    expect(onWrite).not.toHaveBeenCalled();
  });

  it('期待する回答のハンドラと直列化を共有すると、同じファイルへの同時保存の両方が残る', async () => {
    await put(TEXT);
    const options = { sessionsDir: dir, logger, onWrite };
    const shared = createSerializer();
    const resolvedHandler = createResolvedHandler(options, shared);
    const answerHandler = createExpectedAnswerHandler(options, shared);
    const res1 = fakeResponse();
    const res2 = fakeResponse();
    await Promise.all([
      resolvedHandler(fakeRequest(JSON.stringify({ sessionId: ID, turnIndex: 1, resolved: true })), res1),
      answerHandler(fakeRequest(JSON.stringify({ sessionId: ID, turnIndex: 2, expectedAnswer: '期待' })), res2),
    ]);
    expect([res1.statusCode, res2.statusCode]).toEqual([200, 200]);
    expect(await read()).toBe(`${turnLine(1, ',"resolved":true')}\n${turnLine(2, ',"expected_answer":"期待"')}\n`);
  });
});
