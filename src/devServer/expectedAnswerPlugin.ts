// 開発サーバ専用の Vite プラグイン: エラー解析画面での入力を data/sessions/<session_id>.jsonl の該当 turn 行に書き込む。
// - POST /api/expected-answer: 「期待する回答」を expected_answer として書き込む
// - POST /api/resolved: 「解決済み」のチェックを resolved: true として書き込む（外したらキーを削除）
// ブラウザからはファイルを書けないため dev サーバ（Node）側で書く。ログの読込（globLogSource）と同じく開発時だけ動く
// （apply: 'serve'）。本番ビルド・プレビューにはこれらのエンドポイントは無い。
// Node 側のコード。ブラウザ側（src/features・src/lib など）から import しないこと。
import { randomUUID } from 'node:crypto';
import { readFile, realpath, rename, stat, unlink, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { basename, dirname, relative, resolve } from 'node:path';
import { normalizePath, type Plugin } from 'vite';
import {
  EXPECTED_ANSWER_ENDPOINT,
  SESSION_ID_PATTERN,
  parseExpectedAnswerRequest,
  type ExpectedAnswerAction,
  type ExpectedAnswerErrorCode,
  type ExpectedAnswerRequest,
  type ExpectedAnswerResponse,
  type TurnEditAction,
} from '../lib/logs/expectedAnswer.ts';
import { setExpectedAnswerInJsonl, setTurnFieldInJsonl, type EditResult } from '../lib/logs/expectedAnswerEdit.ts';
import {
  RESOLVED_ENDPOINT,
  RESOLVED_FIELD,
  parseResolvedRequest,
  type ResolvedRequest,
  type ResolvedResponse,
} from '../lib/logs/resolvedFlag.ts';

/** 書き込み先（プロジェクトルートからの相対パス）。globLogSource の読込元と同じ */
export const SESSIONS_DIR = 'data/sessions';

/** リクエスト本文の上限（バイト）。値の上限 2000 文字をエスケープしても十分収まる */
export const MAX_BODY_BYTES = 64 * 1024;

/** 自分が書いたファイルの変更通知で HMR を起こさない期間（ミリ秒） */
export const SELF_WRITE_SUPPRESS_MS = 3000;

const STATUS: Record<ExpectedAnswerErrorCode, number> = {
  method_not_allowed: 405,
  unsupported_media_type: 415,
  forbidden_origin: 403,
  payload_too_large: 413,
  invalid_request: 400,
  invalid_session_id: 400,
  invalid_turn_index: 400,
  empty_value: 400,
  value_too_long: 400,
  session_not_found: 404,
  invalid_encoding: 422,
  turn_not_found: 404,
  turn_ambiguous: 409,
  session_id_mismatch: 409,
  duplicate_key: 409,
  file_changed: 409,
  verification_failed: 500,
  write_failed: 500,
};

const errnoCode = (e: unknown): string | undefined =>
  e instanceof Error && 'code' in e && typeof e.code === 'string' ? e.code : undefined;

const bytesEqual = (a: Uint8Array, b: Uint8Array): boolean =>
  a.length === b.length && a.every((v, i) => v === b[i]);

// ---------------------------------------------------------------------------
// ファイルへの書き込み
// ---------------------------------------------------------------------------

/**
 * sessionsDir 直下の `<sessionId>.jsonl` の実パス。無い・通常ファイルでない・
 * シンボリックリンク等で sessionsDir の外や別名のファイルを指している場合は null。
 */
async function resolveSessionFile(sessionsDir: string, sessionId: string): Promise<string | null> {
  if (!SESSION_ID_PATTERN.test(sessionId)) return null;
  const name = `${sessionId}.jsonl`;
  let dir: string;
  let file: string;
  try {
    dir = await realpath(sessionsDir);
    file = await realpath(resolve(dir, name));
  } catch (e) {
    if (errnoCode(e) === 'ENOENT') return null;
    throw e;
  }
  if (dirname(file) !== dir || relative(dir, file) !== name || basename(file) !== name) return null;
  if (!(await stat(file)).isFile()) return null;
  return file;
}

async function discardTemp(tmp: string): Promise<void> {
  try {
    await unlink(tmp);
  } catch (e) {
    if (errnoCode(e) !== 'ENOENT') throw e;
  }
}

export type SaveResult<A extends TurnEditAction = ExpectedAnswerAction> =
  | { ok: true; action: A; file: string }
  | { ok: false; error: ExpectedAnswerErrorCode };

export interface SaveOptions {
  /** 一時ファイルを書いた後、元ファイルの再確認と置き換えの直前に呼ぶ（HMR 抑止の登録に使う） */
  beforeCommit?: (file: string) => void | Promise<void>;
}

/**
 * `<sessionsDir>/<sessionId>.jsonl` を edit で書き換える。
 * edit は対象行の属性以外を 1 バイトも変えない純関数（setTurnFieldInJsonl 系）。
 * 書き込みは同じフォルダの一時ファイル → rename で行い、途中で失敗しても元ファイルを壊さない。
 * 読んでから置き換えるまでに元ファイルが変わっていたら（ログの追記など）置き換えずに file_changed を返す。
 * 入出力の失敗（権限・ロック等）は例外として投げる。
 */
async function saveTurnEdit<A extends TurnEditAction>(
  sessionsDir: string,
  sessionId: string,
  edit: (text: string) => EditResult<A>,
  options: SaveOptions,
): Promise<SaveResult<A>> {
  const file = await resolveSessionFile(sessionsDir, sessionId);
  if (file === null) return { ok: false, error: 'session_not_found' };

  const original = await readFile(file);
  let text: string;
  try {
    // ignoreBOM: true で BOM も文字列に残し、書き戻しで保持する
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(original);
  } catch (e) {
    if (e instanceof TypeError) return { ok: false, error: 'invalid_encoding' };
    throw e;
  }

  const edited = edit(text);
  if (!edited.ok) return { ok: false, error: edited.error };
  if (edited.action === 'unchanged') return { ok: true, action: edited.action, file };

  // *.jsonl に一致しない名前にする（Vite の import.meta.glob の監視対象にしない）
  const tmp = `${file}.${randomUUID()}.tmp`;
  await writeFile(tmp, new TextEncoder().encode(edited.text), { flag: 'wx' });
  try {
    await options.beforeCommit?.(file);
    if (!bytesEqual(await readFile(file), original)) {
      await discardTemp(tmp);
      return { ok: false, error: 'file_changed' };
    }
    await rename(tmp, file);
  } catch (e) {
    try {
      await discardTemp(tmp);
    } catch (cleanupError) {
      throw new AggregateError([e, cleanupError], `一時ファイルを削除できませんでした: ${tmp}`);
    }
    throw e;
  }
  return { ok: true, action: edited.action, file };
}

/** 該当 turn 行に expected_answer を書き込む（setExpectedAnswerInJsonl） */
export function saveExpectedAnswer(
  sessionsDir: string,
  request: ExpectedAnswerRequest,
  options: SaveOptions = {},
): Promise<SaveResult<ExpectedAnswerAction>> {
  return saveTurnEdit(
    sessionsDir,
    request.sessionId,
    (text) => setExpectedAnswerInJsonl(text, request, request.expectedAnswer),
    options,
  );
}

/** 該当 turn 行に resolved: true を書き込む。resolved が false ならキーを削除する */
export function saveResolvedFlag(
  sessionsDir: string,
  request: ResolvedRequest,
  options: SaveOptions = {},
): Promise<SaveResult<TurnEditAction>> {
  return saveTurnEdit(
    sessionsDir,
    request.sessionId,
    (text) => setTurnFieldInJsonl(text, request, RESOLVED_FIELD, request.resolved ? true : undefined),
    options,
  );
}

// ---------------------------------------------------------------------------
// HTTP ハンドラ
// ---------------------------------------------------------------------------

/**
 * ハンドラが使うリクエストの部分。Node の IncomingMessage はこの型を満たす。
 * テストで偽のリクエストを渡せるよう、IncomingMessage 全体ではなく使う部分だけを要求する
 */
export type DevRequest = Pick<IncomingMessage, 'method' | 'headers'> & AsyncIterable<Uint8Array>;

/** ハンドラが使うレスポンスの部分。Node の ServerResponse はこの型を満たす */
export type DevResponse = Pick<ServerResponse, 'statusCode'> & {
  setHeader(name: string, value: string): unknown;
  end(body: string): unknown;
};

export interface HandlerLogger {
  info(message: string): void;
  error(message: string): void;
}

export interface HandlerOptions {
  sessionsDir: string;
  logger: HandlerLogger;
  /** 置き換えの直前に、書き込むファイルの実パスを渡す */
  onWrite?: (file: string) => void;
}

const header = (req: DevRequest, name: string): string | undefined => {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] : v;
};

/** Origin ヘッダがあるなら、dev サーバ自身（Host と同じ）からのリクエストだけを許す */
function isSameOrigin(req: DevRequest): boolean {
  const origin = header(req, 'origin');
  if (origin === undefined) return true;
  try {
    return new URL(origin).host === header(req, 'host');
  } catch (e) {
    if (e instanceof TypeError) return false; // "null" など URL として読めない Origin
    throw e;
  }
}

/** 本文を読む。上限を超えたら残りは読み捨てて null */
async function readBody(req: DevRequest): Promise<Uint8Array | null> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= MAX_BODY_BYTES) chunks.push(chunk);
  }
  if (size > MAX_BODY_BYTES) return null;
  const body = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) {
    body.set(c, offset);
    offset += c.length;
  }
  return body;
}

function send(res: DevResponse, status: number, body: ExpectedAnswerResponse | ResolvedResponse): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

const fail = (res: DevResponse, error: ExpectedAnswerErrorCode): void => send(res, STATUS[error], { ok: false, error });

/** 同じファイルへの書き込みを直列にする（読み→書きの競合で片方の変更が消えるのを防ぐ） */
export function createSerializer(): <T>(key: string, task: () => Promise<T>) => Promise<T> {
  const tails = new Map<string, Promise<void>>();
  return (key, task) => {
    const run = (tails.get(key) ?? Promise.resolve()).then(task);
    const tail = run.then(
      () => undefined,
      () => undefined,
    );
    tails.set(key, tail);
    void tail.then(() => {
      if (tails.get(key) === tail) tails.delete(key);
    });
    return run;
  };
}

/** turn の属性を書き換える保存 API の、エンドポイントごとに違う部分 */
interface TurnEditEndpoint<R extends { sessionId: string; turnIndex: number }, A extends TurnEditAction> {
  /** ログの見出し */
  tag: string;
  /** JSON.parse 済みの本文を検証する */
  parse: (body: unknown) => { ok: true; request: R } | { ok: false; error: ExpectedAnswerErrorCode };
  save: (sessionsDir: string, request: R, options: SaveOptions) => Promise<SaveResult<A>>;
  /** 成功時の応答本文 */
  respond: (request: R, action: A) => ExpectedAnswerResponse | ResolvedResponse;
}

type Handler = (req: DevRequest, res: DevResponse) => Promise<void>;

/**
 * POST で JSON を受け取り、turn の属性を書き換えるハンドラを作る。応答・ログにファイルの中身や入力値は含めない。
 * serialize を共有したハンドラ同士は、同じファイルへの書き込みが直列になる。
 */
function createTurnEditHandler<R extends { sessionId: string; turnIndex: number }, A extends TurnEditAction>(
  options: HandlerOptions,
  endpoint: TurnEditEndpoint<R, A>,
  serialize = createSerializer(),
): Handler {
  return async (req, res) => {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return fail(res, 'method_not_allowed');
    }
    if (!isSameOrigin(req)) return fail(res, 'forbidden_origin');
    // application/json 以外を拒否する（他サイトからの単純リクエスト＝プリフライト無しの POST を通さない）
    const contentType = header(req, 'content-type')?.split(';')[0]?.trim().toLowerCase();
    if (contentType !== 'application/json') return fail(res, 'unsupported_media_type');
    const declared = Number(header(req, 'content-length') ?? '0');
    if (declared > MAX_BODY_BYTES) return fail(res, 'payload_too_large');

    const bytes = await readBody(req);
    if (bytes === null) return fail(res, 'payload_too_large');

    let body: unknown;
    try {
      body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch (e) {
      if (e instanceof SyntaxError || e instanceof TypeError) return fail(res, 'invalid_request');
      throw e;
    }
    const parsed = endpoint.parse(body);
    if (!parsed.ok) return fail(res, parsed.error);
    const { request } = parsed;

    let result: SaveResult<A>;
    try {
      result = await serialize(request.sessionId, () =>
        endpoint.save(options.sessionsDir, request, { beforeCommit: options.onWrite }),
      );
    } catch (e) {
      // 入出力の失敗（権限・ロック等）。エラーの内容（パス・コード）だけを記録し、500 を返す
      options.logger.error(
        `[${endpoint.tag}] ${request.sessionId} turn ${request.turnIndex} の書き込みに失敗しました: ${e instanceof Error ? e.message : String(e)}`,
      );
      return fail(res, 'write_failed');
    }
    if (!result.ok) return fail(res, result.error);

    options.logger.info(`[${endpoint.tag}] ${request.sessionId} turn ${request.turnIndex}: ${result.action}`);
    return send(res, 200, endpoint.respond(request, result.action));
  };
}

const EXPECTED_ANSWER: TurnEditEndpoint<ExpectedAnswerRequest, ExpectedAnswerAction> = {
  tag: 'expected-answer',
  parse: parseExpectedAnswerRequest,
  save: saveExpectedAnswer,
  respond: (request, action) => ({
    ok: true,
    sessionId: request.sessionId,
    turnIndex: request.turnIndex,
    expectedAnswer: request.expectedAnswer,
    action,
  }),
};

const RESOLVED: TurnEditEndpoint<ResolvedRequest, TurnEditAction> = {
  tag: 'resolved',
  parse: parseResolvedRequest,
  save: saveResolvedFlag,
  respond: (request, action) => ({
    ok: true,
    sessionId: request.sessionId,
    turnIndex: request.turnIndex,
    resolved: request.resolved,
    action,
  }),
};

/** POST /api/expected-answer のハンドラ。serialize は同じファイルを書く他のハンドラと共有する */
export function createExpectedAnswerHandler(options: HandlerOptions, serialize = createSerializer()): Handler {
  return createTurnEditHandler(options, EXPECTED_ANSWER, serialize);
}

/** POST /api/resolved のハンドラ。serialize は同じファイルを書く他のハンドラと共有する */
export function createResolvedHandler(options: HandlerOptions, serialize = createSerializer()): Handler {
  return createTurnEditHandler(options, RESOLVED, serialize);
}

// ---------------------------------------------------------------------------
// HMR の抑止
// ---------------------------------------------------------------------------

/**
 * 自分が書き込んだファイルを一定時間だけ覚えておく。
 * data/sessions/*.jsonl は import.meta.glob の ?raw モジュールなので、書き換えると HMR で App.tsx が
 * 再実行され、ログを全件読み直す（その間エラー解析画面が「読み込み中…」に戻り、他カードの入力中テキスト・
 * 絞り込み・スクロール位置が失われる）。保存した値は画面側で反映するため、自分の書き込みでは HMR を起こさない。
 * Vite のモジュールグラフは HMR 抑止とは別に無効化されるため、ブラウザを再読込すれば新しい内容が読まれる。
 */
export class SelfWriteTracker {
  readonly #until = new Map<string, number>();
  readonly #windowMs: number;
  readonly #now: () => number;

  constructor(windowMs: number, now: () => number = Date.now) {
    this.#windowMs = windowMs;
    this.#now = now;
  }

  /** Windows ではパスの大文字小文字・区切り文字が揺れるため、正規化して比べる */
  static #key(file: string): string {
    return normalizePath(file).toLowerCase();
  }

  mark(file: string): void {
    this.#until.set(SelfWriteTracker.#key(file), this.#now() + this.#windowMs);
  }

  /** 期間内に mark したファイルか（1 回の書き込みで変更通知が複数回来ることがあるため、期間内は何度でも true） */
  isRecent(file: string): boolean {
    const key = SelfWriteTracker.#key(file);
    const until = this.#until.get(key);
    if (until === undefined) return false;
    if (until < this.#now()) {
      this.#until.delete(key);
      return false;
    }
    return true;
  }
}

// ---------------------------------------------------------------------------
// プラグイン
// ---------------------------------------------------------------------------

export function expectedAnswerPlugin(): Plugin {
  const selfWrites = new SelfWriteTracker(SELF_WRITE_SUPPRESS_MS);

  return {
    name: 'dh-loganalyzer:expected-answer',
    apply: 'serve',
    configureServer(server) {
      const sessionsDir = resolve(server.config.root, SESSIONS_DIR);
      const options: HandlerOptions = {
        sessionsDir,
        logger: server.config.logger,
        onWrite: (file) => {
          // 実パスと、監視側が使う（シンボリックリンクを解決しない）パスの両方を登録する
          selfWrites.mark(file);
          selfWrites.mark(resolve(sessionsDir, basename(file)));
        },
      };
      // 2 つのエンドポイントは同じファイルを書くため、書き込みの直列化を共有する
      const serialize = createSerializer();
      const routes: Array<[string, Handler]> = [
        [EXPECTED_ANSWER_ENDPOINT, createExpectedAnswerHandler(options, serialize)],
        [RESOLVED_ENDPOINT, createResolvedHandler(options, serialize)],
      ];
      for (const [path, handle] of routes) {
        server.middlewares.use(path, (req, res, next) => {
          handle(req, res).catch(next);
        });
      }
    },
    hotUpdate: {
      // import.meta.glob の監視（ファイル追加・削除で読込側を更新する）より後に動かし、まとめて抑止する
      order: 'post',
      handler({ file }) {
        if (selfWrites.isRecent(file)) return [];
      },
    },
  };
}
