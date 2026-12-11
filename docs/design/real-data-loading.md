# 実データ（JSONL）読み込み設計

- 対象: セッション / Q&A 一覧画面（`src/features/sessions/`）に実データ（JSONL）を表示する。読み込み元は `data/sessions/*.jsonl`（D7。当初は `refs/rowdata_sample/*.jsonl`）
- スコープ: **データの格納方法**（2 節・3 節）と **UI への反映方法**（4 節）。Tauri 化は範囲外で、差し替え点だけ確保する（2.5）
- ステータス: **Step 1〜7 と Step 9（詳細パネル）は実装済み**。Step 8（全文検索）は未実装。レビュー済み（実コード・実データと突き合わせ）。決定事項は 6 節（D1〜D6）
- 調査日: 2026-12-09（4.6・Step 9・D5〜D7 は 2026-12-10、0 節の tsconfig は 2026-12-11 に追記）/ 対象ブランチ: `base/app-template`

## 0. 現状確認（調査結果）

| 項目 | 現状 |
|---|---|
| 構成 | Vite 8 + React 19 + TypeScript 7 + vitest 5（`package.json` で確認）。**Tauri は未導入**。`vite.config.ts` に「Tauri 連携を見据え port 1420 固定」のコメントのみ。実行環境は Windows（検証コマンドは PowerShell 前提） |
| npm scripts | `dev`=`vite` / `build`=`tsc -b && vite build` / `preview` / `typecheck`=`tsc -b` / `test`=`vitest run`。`npm test -- <名前>` でファイル名フィルタ（複数可）。**vitest 専用の設定ファイルは無く、`vite.config.ts` に `test` キーも無い**（= 既定の node 環境、`globals` 無効） |
| tsconfig | 2026-12-11 に 3 ファイル構成へ変更（調査時点は `tsconfig.json` 1 本で `tsc --noEmit`、`types: ["vite/client"]`、`include: ["src", "vite.config.ts"]`）。<br>・`tsconfig.json`: 入口。`files: []` で下の 2 つを参照するだけ<br>・`tsconfig.app.json`: ブラウザ側。`include: ["src"]` から `src/devServer` を除外。`types: ["vite/client"]`、`lib` に DOM あり<br>・`tsconfig.node.json`: dev サーバ側。`include: ["vite.config.ts", "src/devServer"]`。`types: ["node", "vite/client"]`、`lib` に DOM なし<br>共通: `strict` + `noUncheckedIndexedAccess` + `noUnusedLocals`、`allowImportingTsExtensions`（`.test.tsx` も型検査対象）。<br>分けた理由: dev サーバ専用の書き込み API（`src/devServer/expectedAnswerPlugin.ts`）のため `@types/node` を入れた。TypeScript はプログラム全体で 1 つのグローバルスコープを持つので、1 プロジェクトのままだとブラウザ側からも `process` などが見えてしまう。<br>`vite.config.ts` から読まれるファイルの相対 import だけ `.ts` 付きにしている。Vite の native config loader の警告を避けるためで、ユーザー確認済み |
| データ | `src/data/mockSessions.ts`（D7 で `src/mocks/` へ移動）の `mockSessions: SessionSummary[]`（9 件）と `mockLogSource: LogSourceInfo`（**値であり関数/インターフェースではない**）を `App.tsx` が直接 `SessionListPage` / `AppShell` に渡している |
| ルーティング | ハッシュリンク（`#/sessions/...`）のみ。ルータ未導入。詳細画面は未実装（調査時点。その後、詳細はルータを使わずパネルで実装した。4.6） |
| 実データの置き場所 | `refs/rowdata_sample/`（調査時点。D7 で読み込み元を `data/sessions/` に変更）。**`.gitignore` に `refs/` が含まれ Git 管理外**。CI や他の clone からは見えないため、テストの fixture として直接参照できない（2.2） |
| 既存テスト | `src/lib/sessionStats.test.ts` が `mockSessions` に依存（日付グループ 4/3/2 件、`matchesFilter` に**キーを明示して**数えるフィルタ件数 9/4/5/5/2、KPI: 47 ターン等）。**`mockSessions.ts` を変更・削除するとこのテストが壊れる**。`SESSION_FILTERS` の要素数には依存していないため、フィルタ追加（4.2）では壊れない |
| 型の穴（要注意） | `SessionListPage.tsx` の `counts` は `Object.fromEntries(...) as Record<SessionFilterKey, number>` のキャストで作られ、`EndReasonBadge` は `styles[reason]` で CSS クラスを引く。`EndReason` に値を足しても **型エラーにならず**、フィルタ件数が `undefined`・バッジの色なし、として静かに壊れる（3.1 / 4.2 で対処） |
| 表示タイムゾーン | JST 固定（`lib/format.ts`）。実データは UTC（`+00:00`）。変換は既存 `format` 層で足りる |
| `SessionListPage` の現状 | props は `sessions` / `onReload?` / `now?`。再読込ボタンは常時表示で、`onReload` 未指定なら何も起きない。`SessionTable` の回答不可セルは `unansweredCount > 0` なら数値、0 なら `–` |
| `SessionToolbar` の現状 | `SESSION_FILTERS` を map してチップを描画（`counts[key]` を表示）。`.toolbar` は `flex-wrap: wrap` 済みでチップが 7 個に増えても折り返す |

## 1. 実データのスキーマ分析

### 1.1 分析対象

3 ファイル・計 14 行を全行確認した（全行が妥当な JSON。不正行なし。各ファイル末尾は改行終端）。

| ファイル | 行数 | 構成 | end_reason |
|---|---|---|---|
| `20261209T015926Z-a4880042.jsonl` | 9 | session, turn×7, session_end | `idle_timeout` |
| `20261209T053549Z-f74ad7ff.jsonl` | 3 | session, turn×1, session_end | `closed` |
| `20261209T072500Z-d8786dc3.jsonl` | 2 | session, session_end（turn なし） | `closed` |

出現した `record_type` は `session` / `turn` / `session_end` の 3 種のみ。ファイル名（拡張子除く）= `session_id` = `doc_path` 末尾、で全ファイル一致。

### 1.2 record_type: `session`（ファイル先頭 1 行）

| フィールド | 型 | 必須 | 観測値 / 備考 |
|---|---|---|---|
| `record_type` | `"session"` | 必須 | |
| `doc_path` | string | 必須 | `sessions/<session_id>` |
| `schema_version` | number | 必須 | 全て `1` |
| `session_id` | string | 必須 | 形式 `YYYYMMDDTHHMMSSZ-<8hex>`。**開始時刻の UTC（秒）+ ランダム** |
| `mode` | string | 必須 | 全て `デパート` |
| `output_mode` | string | 必須 | 全て `text`（既存 `SessionSummary` に項目なし） |
| `session_class` | string | 必須 | 全て `GeminiNativeAudioSession`（同上） |
| `gemini_model` | string | 必須 | 全て `gemini-3.8-live` |
| `started_at` | ISO 8601 | 必須 | マイクロ秒精度・`+00:00` 表記（`Z` ではない） |

### 1.3 record_type: `turn`（0 行以上）

| フィールド | 型 | 必須 | 観測値 / 備考 |
|---|---|---|---|
| `record_type` | `"turn"` | 必須 | |
| `doc_path` | string | 必須 | `sessions/<id>/turns/000001`（6 桁ゼロ埋め） |
| `schema_version` | number | 必須 | `1` |
| `session_id` | string | 必須 | |
| `turn_index` | number | 必須 | 1 始まり連番。観測上は欠番なし |
| `created_at` | ISO 8601 | 必須 | |
| `mode` | string | 必須 | session と同値（冗長） |
| `user_text` | string | 必須 | 音声認識結果。末尾に半角スペース + 句読点（`"喋らない 。"`, `"聞こえてますか ?"`）。個人名はマスク済み（`［氏名］`）。**空文字の事例は未観測** |
| `answer` | string | 必須 | 画面表示用回答 |
| `speech` | string | 必須 | 読み上げ用。観測 8 件すべて `answer` と同一（`output_mode: text` のため）。voice モードで差が出る可能性あり |
| `moderation` | object | 必須 | 下表 |
| 回答不可フラグ（仮名 `unanswered`） | boolean を想定 | **任意** | **現行ログには存在しない**。ログ側に別途追加される予定で、フィールド名・型は未確定（6 節 D2）。無い turn は本文推定にフォールバックする（1.6 / 3.3） |

`moderation`: `applied` / `judged` / `unsafe` / `replaced`（boolean）、`category`（string）、`label`（string）、`score`（number）。観測値は全 turn で `false` / `false` / `false` / `false`、`""`、`"unknown"`、`0.0`（全て「未判定」）。

`unsafe=true` の実例がないため、`unsafeCount = moderation.unsafe === true の件数` は**値の検証ができていない**（U3）。

### 1.4 record_type: `session_end`（ファイル末尾 1 行）

| フィールド | 型 | 必須 | 観測値 / 備考 |
|---|---|---|---|
| `record_type` | `"session_end"` | 必須 | |
| `doc_path` | string | 必須 | `sessions/<session_id>`（**`session_id` と `schema_version` フィールドは無い**。他 record と非対称） |
| `ended_at` | ISO 8601 | 必須 | |
| `turn_count` | number | 必須 | 実 turn 行数と全 3 ファイルで一致（7 / 1 / 0） |
| `end_reason` | string | 必須 | `closed`, `idle_timeout` の 2 値のみ観測 |

### 1.5 ばらつき・欠損のまとめ

- 欠損は観測されなかったが、**`session_end` が無いファイル**（セッション進行中・異常終了）は運用上起こりうる。ログは追記型。
- turn ゼロのセッションが存在（d8786dc3）。既存 UI の「空セッション」フィルタに対応済み。
- `session_end` に `session_id` が無いため、結合キーは「ファイル = 1 セッション」の前提に依存する（U8）。
- `schema_version` は将来上がる前提。`1` 以外は警告扱い（3.3）。回答不可フラグの追加が `schema_version` を上げるかは未確認（D2）。上がった場合も `unsupported_schema_version` の warn は出るが読み込みは継続する。
- 日時はマイクロ秒精度・`+00:00`。`Date.parse` / `new Date()` は V8 で読める（ミリ秒に切り捨て）。正規化で `toISOString()` に統一する（既存 mock の `...Z` 形式と揃う）。

### 1.6 既存 `SessionSummary` とのギャップ

| `SessionSummary` | 実データからの導出 | 区分 |
|---|---|---|
| `id` | `session.session_id` | 直接 |
| `startedAt` | `session.started_at` → `toISOString()` | 直接 |
| `durationSec` | `Math.round((Date.parse(ended_at) - Date.parse(started_at)) / 1000)`。実測 203.126→203 / 21.2→21 / 22.3→22。`formatDuration` は整数前提（`totalSec % 60`）なので**必ず整数にする** | 導出 |
| `turnCount` | turn 行数（`session_end.turn_count` は不一致検出用） | 導出 |
| `unansweredCount` | turn ごとに「ログのフラグ」（あれば）か「本文推定」（フラグなし）で判定した件数の合計（下記） | 直接 + 推定 |
| `unansweredEstimated`（新規・optional） | 推定由来の turn が 1 件でもあれば `true`（下記） | 導出 |
| `unsafeCount` | `moderation.unsafe === true` の turn 数 | 導出（未検証） |
| `endReason` | `session_end.end_reason`。`session_end` なしは `in_progress`、未知値は `unknown` | 直接 + 拡張 |
| `mode` / `model` | `session.mode` / `session.gemini_model` | 直接 |
| （`SessionSummary` になし） | `output_mode`, `session_class`, `schema_version` | 保持しない（YAGNI。必要になった時点で `Session` に足す） |

#### 実データから素直に導出できない項目

1. **回答不可数（`unansweredCount`）**: **turn 単位で「フラグ優先、無ければ本文推定」**とする（6 節 D2）。
   - 判定の優先順位（1 turn ごと）:
     1. ログにフラグ（仮名 `unanswered`）があり boolean → **その値を採用**（`unansweredSource: 'flag'`）。
     2. フラグが無い（キー欠落、`undefined`、`null`）→ 本文推定（`unansweredSource: 'inferred'`）。issue なし。**既存ログ（現行の実データ 3 ファイル）は全てこちら**。
     3. フラグがあるが boolean 以外（文字列・数値・オブジェクト等の**未知の型**）→ **`warn: invalid_unanswered_flag` を出したうえで本文推定に倒す**（`unansweredSource: 'inferred'`）。値は信用しない（`"false"` 文字列を真偽に解釈する等はしない）。一覧は止めない。
   - フラグのフィールド名・型は未確定のため、**名前と読み取りロジックを `src/lib/logs/unanswered.ts` の 1 か所に閉じ込める**（3.3）。確定後はそのファイルの定数と `readUnansweredFlag` だけを直す。他ファイルは `unanswered` という生キー名を直接参照しない。
   - 本文推定の規則案: `/いたしかね|かねます|ございません/` にマッチ → 回答不可。
   - 検算（実データ全 8 turn。フラグなしなので全て推定）: a4880042 の turn 5・6・7 のみマッチし 3 件（既存 mock の 3 と一致）。turn 1〜4 は非該当（「ございますでしょうか」「ございますか」は `ございません` と別）。f74ad7ff は 0。
   - **推定の弱点**: turn 5 は「確認いたしかねますが、和菓子の売場は本館地下1階でございます」で、**部分的には回答している**。「申し訳ございません」単独の謝罪も `ございません` に偽陽性を起こしうる。サンプル 8 件での一致は規則の妥当性の証明にならない（過学習）。フラグが出力され始めれば推定の影響範囲は旧ログだけに縮む。
   - **判定の出所の表示**: `Session.unansweredEstimated` = 「`unansweredSource === 'inferred'` の turn が 1 件でもある」。UI は、回答不可セルが数値のとき `unansweredEstimated` なら「推定」マークを併記する（4.2 / 4.4）。全 turn がフラグ由来のセッション、turn 0 件のセッションには出さない。列ヘッダのツールチップは常時「ログの判定フラグがあればそれを使用し、無い場合は本文から推定」と説明する。
2. **終了理由**: `EndReason = 'closed' | 'idle_timeout' | 'in_progress' | 'unknown'` に拡張（`in_progress`: session_end なし、`unknown`: 未知文字列。原文は `Session.endReasonRaw`）。専用フィルタを作る（6 節 D3 / 4.2）。
3. **`LogSourceInfo`**: `pattern`（読込元の表示名）、`fileCount`、`loadedAt` はローダーが生成する。

## 2. データの格納方法

### 2.1 レイヤ構成

```
LogSource（ファイル列挙・読込） -> parseJsonl（行→RawRecord） -> normalizeSession（RawRecord群→Session）
   差し替え可能                     純関数                          純関数
                                              |
                              loadSessions -> useSessions フック -> SessionsContent -> UI
```

- 変換は純関数に集約し、I/O（`LogSource`）だけを差し替え可能にする（vitest でそのまま検証できる）。
- 一覧用 `SessionSummary` と、詳細画面用の `Session`（turn 配列を含む）を分け、**初回読込で turn 本文も `Session` として保持**する（全文検索と将来の詳細画面で再利用）。1 セッション数 KB なので数千件でもメモリは問題にならない見込み（要実測、U5）。
- 状態管理ライブラリ・zod 等の依存は追加しない。追加してよい依存は 5.0 の `@testing-library/react` と `jsdom`（devDependencies のみ）に限る。

### 2.2 ファイル配置

| 用途 | 配置 | 備考 |
|---|---|---|
| 開発時 | `data/sessions/*.jsonl` を読む（D7）。`refs/` は開発で参照する資料の置き場所なので、アプリのデータ置き場とは分ける | `data/` は `data/README.md` を除き Git 管理外（`.gitignore` に `data/*` と `!data/README.md`）。各開発者が手元に持つ。無い場合は空状態（4.3）で動く（**mock への自動フォールバックはしない**、D1） |
| テスト | `src/lib/logs/__fixtures__/*.jsonl`（**合成した匿名サンプル。実データの文面を転記しない**） | `data/` は CI から見えないため。内容は 5 節 Step 2 の表 |

### 2.3 読み込み方式の選定

| 方式 | 概要 | 評価 |
|---|---|---|
| **A. `import.meta.glob('/data/sessions/*.jsonl', { query: '?raw', import: 'default' })`** | Vite が dev / ビルド時に列挙 | **採用（Phase 1）**。追加依存なし・vitest でも動く・サーバ不要。弱点: ビルドに焼き込まれる（本番利用不可）、新規ファイルは HMR 任せで「再読込」が実質無意味、パス固定 |
| B. `public/` + `fetch` | 静的配信 | 不採用。実データを `public/` にコピーする運用は誤コミット事故のリスク。マニフェスト生成も必要 |
| C. Vite dev サーバプラグイン（`/__logs` API） | dev サーバが任意ディレクトリを読む | 不採用（dev 専用で使い捨て。ローカル FS 公開の対策も要る）。再読込・任意フォルダが必須になったら再検討 |
| D. Tauri `fs` / 自前 Rust コマンド | IPC で読む | 将来候補。Tauri 未導入のため本設計の範囲外 |
| E. `<input webkitdirectory>` / File System Access API | 手動フォルダ選択 | 将来候補（ブラウザ運用なら D の代わり） |

**最終形態（D か E か）は未確定（U2）**。Phase 1 は A のみ実装し、`LogSource` インターフェース（2.5）で後から差し替える。D の導入手順は別設計書（sys-design 担当）に譲り、ここには書かない。

**本番ビルドへの焼き込み防止**: `import.meta.glob` は `if (import.meta.env.DEV)` で囲んでも、チャンクが生成されうる。確実にするため、glob は `globLogSource.ts` に**単独で置き**、`App.tsx` 側では `import.meta.env.DEV` 分岐内で動的 `import('./lib/logs/globLogSource')` する。本番ビルドでは分岐ごと除去され、モジュール自体が bundle に入らない。最終判断は Step 7 の `dist/` 検索で行う。

### 2.4 `LogSource` インターフェース

```ts
// src/lib/logs/logSource.ts
export interface RawLogFile {
  /** ファイル名（拡張子付き）。session_id との照合に使う */
  name: string;
  text: string;
}
export interface LogSourceResult {
  /** Sidebar の「ログフォルダ」表示用（例: "/data/sessions/*.jsonl"） */
  label: string;
  files: RawLogFile[];
}
export interface LogSource {
  load(): Promise<LogSourceResult>;
}
```

- `name` は glob のキー（`/data/sessions/xxx.jsonl`）の末尾セグメントにする。
- `globLogSource`: `Object.entries(import.meta.glob(..., { query: '?raw', import: 'default' }))` を `Promise.all` で解決。`data/sessions/` が無ければ `files: []`（エラーにしない）。ファイル順は名前の昇順に整える（テストの期待値を安定させる）。
- `AbortSignal` は Phase 1 では不要（glob は中断できない）。キャンセルはフック側の「古い結果を捨てる」フラグで行う。

### 2.5 将来の差し替え点（参考・実装しない）

`tauriLogSource` / `fileSystemLogSource` を `LogSource` として足し、`App.tsx` の選択箇所を差し替えるだけで済む構造にしておく。パース・正規化は TS 純関数を共用する。再読込・変更監視・フォルダ選択・件数増加時の遅延ロードは U2 / U5 / U7 の判断後に別設計書で扱う。

## 3. パース・正規化・エラーハンドリング

### 3.1 型定義

```ts
// src/lib/logs/rawTypes.ts  ——ログのスキーマそのもの。snake_case のまま
export interface RawSession { record_type: 'session'; doc_path: string; schema_version: number; session_id: string;
  mode: string; output_mode: string; session_class: string; gemini_model: string; started_at: string; }
export interface RawModeration { applied: boolean; judged: boolean; unsafe: boolean; category: string; label: string; score: number; replaced: boolean; }
export interface RawTurn { record_type: 'turn'; doc_path: string; schema_version: number; session_id: string; turn_index: number;
  created_at: string; mode: string; user_text: string; answer: string; speech: string; moderation: RawModeration; }
  // 回答不可フラグ（仮名 unanswered）は意図的にここへ宣言しない。キー名・型が未確定のため、
  // 読み取りは unanswered.ts の readUnansweredFlag だけが行う（型は unknown 扱い）。
export interface RawSessionEnd { record_type: 'session_end'; doc_path: string; ended_at: string; turn_count: number; end_reason: string; }
export type RawRecord = RawSession | RawTurn | RawSessionEnd;
```

```ts
// src/types/session.ts へ追加・変更
export type EndReason = 'closed' | 'idle_timeout' | 'in_progress' | 'unknown';

/** 回答不可の判定の出所。flag = ログのフラグ、inferred = 本文パターンからの推定 */
export type UnansweredSource = 'flag' | 'inferred';

export interface Turn { index: number; createdAt: string; userText: string; answer: string;
  unsafe: boolean;
  unanswered: boolean;
  unansweredSource: UnansweredSource; }

// 既存 SessionSummary に optional を 1 つ追加（mockSessions は無変更で型が通る。未指定 = false 扱い）
//   /** 回答不可数に本文推定由来の turn を含むか（推定 turn が 1 件でもあれば true） */
//   unansweredEstimated?: boolean;

export interface Session extends SessionSummary {
  turns: Turn[];
  endedAt?: string;
  endReasonRaw?: string;   // endReason === 'unknown' のときの原文
}

export type IssueCode =
  | 'truncated_last_line' | 'invalid_json' | 'invalid_record' | 'unknown_record_type'
  | 'missing_session' | 'duplicate_session' | 'duplicate_session_end' | 'duplicate_turn_index' | 'turn_count_mismatch'
  | 'negative_duration' | 'session_id_mismatch' | 'unsupported_schema_version'
  | 'invalid_unanswered_flag';

export interface LogIssue { file: string; line?: number; turnIndex?: number; severity: 'warn' | 'error'; code: IssueCode; }

// LogSourceInfo.loadedAt を optional にする（4.2 Sidebar）
```

- `Session` は `SessionSummary` を継承するため、一覧コンポーネントの props 型（`SessionSummary[]`）には `Session[]` をそのまま渡せる。
- `speech` は `answer` と同一のため `Turn` に持たない。
- `LogIssue` は **`LoadResult.issues` に一本化**（`Session` には持たせない。`missing_session` のように Session が作れないファイルの issue も同じ場所に載せるため）。`in_progress` の継続時間が暫定であることは `endReason === 'in_progress'` で判別する。`turnIndex` は turn 単位の issue（`invalid_unanswered_flag`）でのみ付ける。
- `LogIssue` に**メッセージ本文は持たせない**（表示文言は `code` から UI 側で引く）。個人情報を含む `user_text` / `answer` や、フラグの不正な値そのものがログ・UI に漏れるのを構造的に防ぐ。

### 3.2 パース

```ts
// src/lib/logs/parseJsonl.ts
export function parseJsonl(text: string, fileName: string): { records: RawRecord[]; issues: LogIssue[] };
```

- 行単位で `JSON.parse`。BOM 除去、空行・末尾改行は無視。行番号は 1 始まり（元ファイルの物理行）。
- `record_type` で判別し、**手書きの型ガード**（必須フィールドの型・`Date` として有効か）で検証。通ったものだけ `records` に入れる。
- **未知フィールドは削らない**（パース結果はパースした元オブジェクトをそのまま `RawRecord` として返す。新しいオブジェクトに必須項目だけコピーしない）。回答不可フラグは任意・型未確定の項目なので、**パーサは検証も issue 出力もしない**（フラグの検証は 3.3 の `readUnansweredFlag` が行う）。
- 発行する issue（このレイヤで完結させる。`normalizeSession` は型の整った `RawRecord` のみ受け取る）:

| code | severity | 条件 |
|---|---|---|
| `truncated_last_line` | warn | 最終行のみ JSON 不正（書き込み途中の可能性） |
| `invalid_json` | error | 最終行以外の JSON 不正（その行はスキップ） |
| `invalid_record` | error | JSON として妥当だが必須フィールドの型・日時が不正（スキップ） |
| `unknown_record_type` | warn | 未知の `record_type`（無視。前方互換）。未知フィールドも無視 |

### 3.3 正規化

```ts
// src/lib/logs/normalizeSession.ts
export function normalizeSession(fileName: string, records: RawRecord[]): { session: Session | null; issues: LogIssue[] };
```

- 1 ファイル分 → `Session` 1 件。`session` レコードが無い場合は `session: null` + `error: missing_session`（一覧から除外、警告バーに件数）。`session` が複数ある場合は先頭を採用し `warn: duplicate_session`。
- `turn` は `turn_index` 昇順に整列。重複は後勝ちで `warn: duplicate_turn_index`。
- `turnCount` = 実 turn 数。`session_end.turn_count` と不一致なら `warn: turn_count_mismatch`。
- `session_end` が複数ある場合は最後の行（追記型ログで最新の終了記録）を採用し `warn: duplicate_session_end`。
- `session_end` なし: `endReason='in_progress'`、`durationSec` = 最後の turn の `created_at` − `started_at`（turn なしなら 0）。長時間経過の異常終了判定は Phase 1 では行わない（U9）。
- 既知 2 値以外の `end_reason`: `endReason='unknown'` + `endReasonRaw`。
- `ended_at < started_at`: `durationSec = 0` + `warn: negative_duration`。
- `session_id` とファイル名（拡張子除く）が不一致 → `warn: session_id_mismatch`。`schema_version !== 1` → `warn: unsupported_schema_version`。いずれも読み込みは継続。
- 時刻は `new Date(x).toISOString()` で正規化。
- `unsafe` = `moderation.unsafe === true`。
- **回答不可の判定**: turn ごとに `resolveUnanswered(rawTurn)`（下記）を呼び、`Turn.unanswered` / `Turn.unansweredSource` に格納。`flagInvalid` なら `warn: invalid_unanswered_flag`（`file` + `turnIndex`。値は含めない）を 1 turn につき 1 件出す。
  - `Session.unansweredCount` = `turns.filter(t => t.unanswered).length`
  - `Session.unansweredEstimated` = `turns.some(t => t.unansweredSource === 'inferred')`

`IssueCode` は上記コードの文字列リテラル union として `rawTypes.ts` ではなく `types/session.ts` に定義する。

#### `unanswered.ts`（フラグ名・型・推定規則の唯一の置き場所）

```ts
// src/lib/logs/unanswered.ts
/** ログ側の回答不可フラグのキー名（仮名。確定したらここだけ変更する） */
export const UNANSWERED_FLAG_FIELD = 'unanswered';

export type FlagRead =
  | { kind: 'absent' }                    // キー欠落 / undefined / null
  | { kind: 'value'; value: boolean }     // boolean（現時点で唯一の有効な型）
  | { kind: 'invalid' };                  // 上記以外の型（string / number / object / array 等）

/** 生 turn からフラグを読む。型の解釈（将来 enum 等になった場合の変更点）はこの関数だけに置く */
export function readUnansweredFlag(rawTurn: object): FlagRead;

/** 本文パターンによる推定。フラグが無い turn のフォールバック */
export function inferUnanswered(answer: string): boolean;   // /いたしかね|かねます|ございません/

export function resolveUnanswered(rawTurn: RawTurn): {
  unanswered: boolean;
  source: UnansweredSource;
  flagInvalid: boolean;
};
```

- `resolveUnanswered`: `readUnansweredFlag` が `value` → `{ unanswered: value, source: 'flag', flagInvalid: false }`、`absent` → `{ inferUnanswered(answer), 'inferred', false }`、`invalid` → `{ inferUnanswered(answer), 'inferred', true }`。
- `readUnansweredFlag` は `(rawTurn as Record<string, unknown>)[UNANSWERED_FLAG_FIELD]` を読む唯一の箇所。`unanswered` という生キー名の文字列リテラルをこのファイル以外に書かない（`Select-String` で Step 3 に検証あり）。
- 判定結果に応じた `null` の扱い: `null` は「ログ側が未判定で出力した」可能性があるため `absent` とし issue は出さない。

### 3.4 エラー方針（原則）

1. **1 行・1 ファイルの不具合で一覧全体を止めない**（部分成功）。致命的（`state.status='error'`）なのは `LogSource.load()` 自体が reject した場合のみ。
2. 無視した内容は黙って捨てず `LogIssue[]` に集約し UI に件数を出す。**握りつぶし（空 catch、不正値の黙った既定値置換）は禁止**。既定値に倒す箇所（`durationSec = 0`、不正フラグの推定へのフォールバック等）は必ず対応する issue を出す。
3. 警告に `user_text` / `answer` 本文やフラグの値を含めない（ファイル名・行番号・turn 番号・コードのみ）。

### 3.5 リポジトリ

```ts
// src/lib/logs/sessionRepository.ts
export interface LoadResult { sessions: Session[]; source: LogSourceInfo; issues: LogIssue[]; }
export async function loadSessions(source: LogSource, now = new Date()): Promise<LoadResult>;
```

`source.load()` → ファイルごとに `parseJsonl` → `normalizeSession`（`session: null` は除外）→ issue を連結。並び順は `groupByDay` が整えるので不要。`LogSourceInfo = { pattern: result.label, fileCount: files.length, loadedAt: now.toISOString() }`（`fileCount` は読めたファイル数で、`missing_session` で除外した分も含める）。

## 4. UI への反映方法

### 4.1 フック

```ts
// src/features/sessions/useSessions.ts
export type SessionsState =
  | { status: 'loading' }
  | { status: 'error'; error: Error }
  | { status: 'ready'; sessions: Session[]; source: LogSourceInfo; issues: LogIssue[] };

export function useSessions(source: LogSource): SessionsState;
```

- `useEffect` で `loadSessions` を呼び、cleanup で `cancelled = true` にして古い結果を捨てる（StrictMode の二重実行でも安全）。ロジックは `loadSessions` に寄せ、フックは薄く保つ。
- `source` は参照が変わると再読込になるので、呼び出し側（`App.tsx`）は**安定した参照**（モジュールスコープ定数、または `useState` / `useMemo` で保持）を渡す。
- **再読込（`reload` / `reloading`）は Phase 1 では実装しない**。glob 方式では再実行しても同じバンドル内容が返るだけで、実装・テストコストに見合わない。既存の再読込ボタンは現状どおり（`onReload` 未接続）。再読込は U7 / U2 の判断後に追加する。
- 状態管理ライブラリは導入しない。詳細表示はページ遷移ではなく一覧横のパネル（4.6）とし、選択状態は `SessionListPage` のローカル state に置く。ルータは URL での共有・ブラウザの戻るが必要になった段階で検討。
- フックは `@testing-library/react` の `renderHook` で描画テストする（Step 5。D4）。

### 4.2 既存コードへの変更

| ファイル | 変更内容 |
|---|---|
| `src/types/session.ts` | 3.1 の型を追加。`EndReason` 拡張。`SessionSummary.unansweredEstimated?`、`LogSourceInfo.loadedAt?`（optional 化） |
| `src/features/sessions/EndReasonBadge.tsx` / `.module.css` | `LABELS` に `in_progress: '未終了'`、`unknown: '不明'` を追加。**CSS に `.in_progress` / `.unknown` を追加**（`styles[reason]` は型検査されず、抜けると無色になる）。色は既存トークン（`--color-*`）から選ぶ |
| `src/lib/sessionStats.ts` | **`SESSION_FILTERS` に 2 件追加**（D3）。並びは `すべて / 正常終了 / アイドル終了 / 未終了 / 不明 / 回答不可あり / 空セッション`:<br>`{ key: 'in_progress', label: '未終了' }`、`{ key: 'unknown', label: '不明' }`。`matchesFilter` は既存の `default: s.endReason === key` で動くため**変更不要**。`computeKpis` の `idle` / `closed` は変更不要（`idleRate` の分母は全件のまま）。`matchesQuery` の拡張は Step 8（任意） |
| `src/features/sessions/SessionToolbar.tsx` | フィルタ部分は**コード変更不要**（`SESSION_FILTERS` を map するため、チップと件数 `counts[key]` は自動で 7 個になる。`.toolbar` は折り返し済み）。型の穴対策として、呼び出し側 `SessionListPage` の `counts` 生成を下記のとおり直す。**「詳細パネル」リンク（`detailHref`）は開閉ボタンに置き換える（4.6）** |
| `src/features/sessions/SessionListPage.tsx` | props の `sessions` 型は **`Session[]`**（詳細パネルで turn を表示するため。4.6）。`issues?: LogIssue[]` を追加し `IssueBar` を表示。**`counts` の `as Record<SessionFilterKey, number>` キャストを廃止**し、`SESSION_FILTERS.reduce` で `Record<SessionFilterKey, number>` を型付きで組み立てる（フィルタ定義の漏れで件数が `undefined` になるのを防ぐ。`SessionFilterKey` のうち `SESSION_FILTERS` に無いキーが無いことは Step 6 のテストで固定する） |
| `src/features/sessions/IssueBar.tsx`（新規）/ `issueMessages.ts`（新規） | 警告バー。`issues.length === 0` なら何も描画しない。ボタン「n 件の警告」（`aria-expanded`）で展開し、各 issue を `file[:line] [turn #n] 日本語文言` で列挙（本文・フラグ値は出さない）。`issueMessages.ts` は `export const ISSUE_MESSAGES: Record<IssueCode, string>`（`Record` にして**コードの追加漏れを型エラーにする**）。`invalid_unanswered_flag` の文言例: 「回答不可フラグの型が不正なため本文から推定しました」 |
| `src/features/sessions/SessionTable.tsx` | **行は `<a href>` から `<button>` に変え、クリックで選択する（4.6）**。`endReason === 'in_progress'` の行は時間を `~` 付きで表示（`formatDuration` 本体は変えず呼び出し側で付与）。`回答不可` 列ヘッダの `title`: 「ログの判定フラグがあればそれを使用し、無い場合は本文から推定」。**回答不可セルが数値（`unansweredCount > 0`）で `unansweredEstimated === true` のとき、数値の隣に小さな「推定」ラベルを出す**（`<span title="本文パターンからの推定を含みます">推定</span>`）。`–`（0 件）のセルには出さない |
| `src/features/sessions/SessionsContent.tsx`（新規） | `props: { state: SessionsState; now?: Date }`。`loading` / `error` / ready+ファイル 0 件 / ready を出し分ける（4.3）。ready のときのみ `SessionListPage` を描画（`issues` を渡す）。**`App.tsx` から出し分けロジックを分離して描画テスト可能にするための部品**（D4） |
| `src/components/Sidebar.tsx` / `AppShell.tsx` | loading / error 中は `LogSourceInfo` が無い。`LogSourceInfo.loadedAt` を **optional** にし、無いときは「最終読込」部分を出さない（`Sidebar` の 1 箇所のみ修正）。loading 中の表示例: `pattern: '読み込み中…', fileCount: 0` |
| `src/App.tsx` | `useSessions(logSource)` に置換し、`AppShell` に `LogSourceInfo` を、本体に `<SessionsContent state={state} />` を渡す。**`logSource` の選択**: `import.meta.env.DEV` なら `await import('./lib/logs/globLogSource')`（動的 import）、本番ビルドなら空の `LogSource`（`{ label: '(ログ未設定)', files: [] }`）。mock への**自動フォールバックはしない**（D1） |
| `src/features/sessions/SessionDetailPanel.tsx` / `.module.css`（新規） | 詳細パネル（4.6） |
| `src/lib/format.ts` / `src/components/icons.tsx` | `formatClockSeconds`（`HH:MM:SS`）・`formatDateTime`（`12月9日（水） 10:59:26`）と `CloseIcon` を追加（4.6） |
| `src/data/mockSessions.ts` → `src/mocks/mockSessions.ts` | 値は**変更しない**。`sessionStats.test.ts` の専用データとして残す（README の説明のみ「テスト・プレビュー用」に更新）。D7 で `src/mocks/` へ移動し、コメントを「テスト・プレビュー用」に更新 |
| `package.json` / `package-lock.json` | `devDependencies` に `@testing-library/react` と `jsdom` を追加（D4。5.0 のコマンド） |
| 新規 | `src/lib/logs/{rawTypes,logSource,globLogSource,parseJsonl,normalizeSession,unanswered,sessionRepository}.ts`、同 `*.test.ts`、`src/lib/logs/__fixtures__/*.jsonl`、`src/features/sessions/{useSessions.ts,useSessions.test.tsx,SessionsContent.tsx,SessionsContent.test.tsx,SessionListPage.test.tsx,IssueBar.tsx,issueMessages.ts}` |
| `README.md` | 構成節に `src/lib/logs/` を追記、`data/mockSessions.ts` の位置づけ更新、「`refs/` は Git 管理外。実データは各自の手元に置く」の注記、テストに jsdom 環境を使う旨（4.5） |

### 4.3 ローディング / エラー / 空状態

| 状態 | 表示 |
|---|---|
| loading（初回） | 一覧領域に「読み込み中…」（スケルトンは任意）。KPI は表示しない |
| error（`load()` が reject） | 一覧領域にエラーパネル（`role="alert"`、「ログの読み込みに失敗しました」+ 原因の短文 `error.message`）。スタックはコンソールのみ。**再試行ボタンは Phase 1 では出さない**（4.1） |
| ready + `source.fileCount === 0` | 空状態「ログファイルが見つかりません」+ 期待するパターン（`source.pattern`）の案内。**mock には落とさない（D1。「何も表示しない」）**。既存の「該当するセッションはありません」（フィルタ 0 件）とは文言を分ける。KPI・一覧は出さない |
| ready + issues あり | 一覧上部に非ブロッキングの警告バー「n 件の警告」。展開で `file` / `line` / `turnIndex` / `code` に対応する日本語文言を表示（本文・フラグ値は出さない） |
| ready + フィルタ結果 0 件 | 既存の「該当するセッションはありません」（`in_progress` / `unknown` フィルタが 0 件のときもこれ。チップ自体は件数 0 で常時表示してレイアウトを安定させる） |

### 4.4 一覧の列定義

既存 `SessionTable` の列を維持（追加・削除なし）。実データとの対応は 1.6 のとおり。

| 列 | ソース | 備考 |
|---|---|---|
| 終了理由 | `endReason` | `EndReasonBadge`。新値 2 つ追加 |
| セッションID / モード / モデル | `id` / `mode` / `model` | 変更なし |
| 開始 | `startedAt` | JST `HH:MM`。日付は日付グループ見出し |
| 時間 | `durationSec` | `in_progress` は `~` 付き |
| Q&A | `turnCount` | 0 は警告色（既存） |
| 回答不可 | `unansweredCount` | 数値のとき `unansweredEstimated` なら「推定」ラベル併記。ヘッダに判定方法のツールチップ |

`unsafeCount` / `output_mode` の列追加は本設計では行わない。KPI カード（回答不可の合計・率）は従来どおり合計値のみを表示し、推定の出所表示は行わない（YAGNI。必要なら別途）。

### 4.5 テスト環境（D4）

- 既存の vitest 設定は無く既定の node 環境のため、**設定ファイルは変更せず、DOM を使うテストファイルの先頭に `// @vitest-environment jsdom` を書く**（ファイル単位）。理由: 既存の純関数テスト（node 環境）の速度・挙動を変えない、`vite.config.ts` に `test` キーを足さずに済む、jsdom が必要なファイルが一目で分かる。
- 当該コメントは**ファイルの最初のコメント**でなければならない（`import` より前）。
- 対象は `useSessions.test.tsx` / `SessionsContent.test.tsx` / `SessionListPage.test.tsx` のみ。`*.test.ts`（純関数）には付けない。
- `globals` は無効のままなので、**`@testing-library/react` の自動 cleanup は効かない**。各 DOM テストファイルで `import { cleanup } from '@testing-library/react'` し `afterEach(cleanup)` を明示する。
- `@testing-library/jest-dom` は追加しない（承認範囲外）。アサーションは `screen.getByText(...)` が投げること / `queryBy...` の `null` / `.textContent` / `getAttribute('aria-expanded')` / `toBeNull()` で行う。
- `@testing-library/react` は peer dependency として `@testing-library/dom` を要求する。npm 7 以降は peer を自動インストールするため通常は明示不要。`npm ls @testing-library/dom` で解決されていることを確認し、解決されない場合のみ `@testing-library/dom` も devDependencies に追加してよい（RTL の必須 peer のため）。

### 4.6 詳細パネル（D6）

一覧の行をクリックすると、そのセッションのやり取り（turn ごとの質問・回答）を一覧の右に並ぶパネルで表示する。ページ遷移はしない。

#### 配置
- `SessionListPage` で一覧セクションとパネルを CSS grid の 2 列に置く。閉じているときは `minmax(0, 1fr) 0px`、開いているときは `minmax(0, 1fr) 440px`（列間 20px）。ヘッダ・警告バー・KPI は従来どおり全幅。
- 一覧を囲む要素を `container-type: inline-size` にし、幅が 1019px 以下（一覧の最小 560px とパネルが並ばない幅）では 1 列にして、パネルを一覧の下に出す。
- パネルは `position: sticky; top: 24px; max-height: calc(100vh - 48px); overflow-y: auto`。一覧をスクロールしてもパネルは画面内に留まり、パネルの中だけがスクロールする。パネル見出しは中で sticky。
- 一覧の右側の列を覆わないよう、オーバーレイ（ドロワー）ではなく横並びにした。一覧の表は最小幅 860px で、足りない分は従来どおり横スクロールする。

#### 開閉アニメーション
- **開く**: grid の列幅を 0 → 440px に `transition` し、一覧が縮むのと同時にパネルが右から現れる。パネル本体は常に幅 440px で列の右端に寄せ、列のはみ出しは `overflow-x: clip` で切る（`hidden` だと sticky が効かなくなるため `clip`）。あわせてパネルに `opacity 0 → 1`・`translateX(24px) → 0` のキーフレームを掛ける。
- **閉じる**: 列幅を 440px → 0 に戻し、パネルは `opacity 0`・`translateX(24px)` へ transition する。終わるまでパネルを DOM に残すため、`useDelayedUnmount(open, 280)` で `open` が false になってから 280ms 後に外す。閉じている途中で開き直したらタイマーを捨て、そのまま表示を続ける。
- 閉じるアニメーション中のパネルは `aria-hidden="true"` と `inert` を付け、支援技術とキーボード操作の対象から即座に外す。
- 長さはすべて 280ms。CSS（`SessionListPage.module.css`）と `SessionListPage.tsx` の `DETAIL_TRANSITION_MS` を揃える。
- 1 列表示（狭い幅）では列幅のアニメーションはせず、パネルのフェード・スライドだけを行う。
- `prefers-reduced-motion: reduce` では transition と animation を止める（DOM から外すまでの 280ms の待ちは残るが、その間パネルは見えず操作もできない）。
- セッションの切り替えではアニメーションしない（キーフレームはパネルを包む要素に掛け、セッションごとに再マウントするパネル本体には掛けない）。

#### 状態と操作
状態は `SessionListPage` のローカル state だけで持つ（`selectedId?: string`、`detailOpen: boolean`）。

| 操作 | 結果 |
|---|---|
| 行をクリック | `selectedId` をその行にし、パネルを開く。選択中の行は `aria-current="true"` と青背景・左の青線 |
| 別の行をクリック | パネルの内容が切り替わる。パネルは `key={session.id}` で再マウントし、スクロール位置を先頭に戻す |
| パネルの × ボタン（`aria-label="詳細パネルを閉じる"`） | パネルを閉じる（スライドアウト）。`selectedId` は保持 |
| Esc キー | パネルを閉じる。リスナーはパネルが開いている間だけ `document` に登録する |
| ツールバーの「詳細パネル」ボタン | 開閉を切り替える（`aria-expanded` / `aria-controls`）。選択は保持されるので、閉じて開き直すと同じセッションが出る。未選択のまま開いたときは案内文「一覧の行をクリックすると、ここに会話が表示されます」 |
| フィルタや検索で選択中の行が一覧から消える | パネルの表示は残す（`selectedId` は全 `sessions` から引く） |

- 行は `<button type="button">` にする（クリックで状態を変えるだけで遷移しないため）。行に `aria-pressed` は付けない（フィルタチップの判定に使っているため）。
- `useSessions` の state や URL（ハッシュ）には載せない。URL での共有やブラウザの戻るが必要になったらルータを入れて置き換える。

#### 表示内容
`SessionDetailPanel`（`props: { id: string; session: Session | undefined; onClose: () => void }`）は `<aside aria-label="セッション詳細">` として描画する。

1. **見出し**: 「会話詳細」とセッションID、× ボタン。
2. **メタ情報**（`<dl>`）:

| 項目 | 表示 |
|---|---|
| 終了理由 | `EndReasonBadge`。`unknown` のときは `endReasonRaw` を横に併記 |
| 開始 / 終了 | `formatDateTime`（JST）。`endedAt` が無いときは「—（未終了）」 |
| 時間 | `formatDuration`。`in_progress` は一覧と同じく `~` 付き |
| モード / モデル | `mode` / `model` |
| Q&A / 回答不可 / unsafe | 各件数。回答不可が 1 件以上かつ `unansweredEstimated` のときは「（本文からの推定を含む）」を併記 |

3. **ターン一覧**（`<ol aria-label="ターン一覧">`、`turn_index` 昇順。正規化で整列済み）: 各 turn に
   - 見出し行: `#n`、`createdAt` の `HH:MM:SS`（JST、`<time dateTime>`）、印（回答不可なら「回答不可」、推定由来なら「回答不可（推定）」、`unsafe` なら「unsafe」）。
   - 「質問」（`userText`）と「回答」（`answer`）。改行は保持（`white-space: pre-wrap`）。空文字・空白だけなら「（なし）」を薄色で出す。
   - turn が 0 件なら「このセッションにはターンがありません」。
4. `speech` は `answer` と同一のため表示しない（1.3）。moderation の詳細（category / score 等）も出さない（U3）。

#### 本文の扱い
- 本文（`userText` / `answer`）を画面に出すのはこのパネルだけ。警告バー・コンソール・issue には引き続き本文を出さない（3.4）。

## 5. 実装ステップと検証

各ステップは独立にマージ可能。実行環境は Windows（PowerShell）。**全ステップ共通の完了条件**: `npm run typecheck` が 0 エラー、`npm test` が全件パス（既存 `sessionStats.test.ts` の 9 件のフィルタ件数・47 ターン等が無修正で通ること）。`npm test -- <名前>` は `vitest run <名前>` でファイル名の部分一致フィルタ（複数指定可）。

### Step 1: 型の追加 + バッジ対応（画面に変化なし）
- 変更: `types/session.ts`（3.1 の型、`unansweredEstimated?`、`loadedAt?`、`IssueCode` 12 種）、`rawTypes.ts`、`EndReasonBadge.tsx` / `.module.css`。
- 検証:
  - `npm run typecheck` / `npm test` が通る。
  - `Select-String -Path src\features\sessions\EndReasonBadge.module.css -Pattern 'in_progress|unknown'` が 2 行ヒットする（`.in_progress` と `.unknown`）。
  - `Select-String -Path src\features\sessions\EndReasonBadge.tsx -Pattern '未終了|不明'` が 2 行ヒットする。

### Step 2: パーサ + fixture
- `__fixtures__/` に合成 JSONL を作成。回答不可フラグ関連の fixture は**フィールド名を `unanswered` とした仮名のまま**書く（名前が決まったら fixture 内のキーを置換するだけで済む。テストは `UNANSWERED_FLAG_FIELD` 経由では書かず、fixture 側のキーが変わったらテストが落ちて気づける形でよい）。

| fixture | 内容 | `parseJsonl` の期待値 |
|---|---|---|
| `normal.jsonl` | session, turn×3, session_end。turn にフラグなし | records 5 件 / issues 0 |
| `empty-turns.jsonl` | session, session_end（`turn_count: 0`） | records 2 / issues 0 |
| `no-session-end.jsonl` | session, turn×2（session_end なし） | records 3 / issues 0 |
| `broken.jsonl` | 3 行目が不正 JSON、最終行も途中で切れ、未知 `record_type`、BOM 付き、空行含む | `invalid_json`（3 行目, error）、`truncated_last_line`（最終行, warn）、`unknown_record_type`（warn）。行番号は物理行 |
| `flag-all.jsonl` | session, turn×3, session_end（`turn_count: 3`）。各 turn に `unanswered`: t1=`true`（answer は回答不可文言を**含まない**）、t2=`false`（answer は「いたしかねます」を**含む**）、t3=`true` | records 5 / issues 0。**パース後も各 turn に `unanswered` キーが残っている**（未知フィールドを削らないことの検証） |
| `flag-mixed.jsonl` | session, turn×4, session_end（`turn_count: 4`）。t1=`true`、t2=フラグなし（answer に「かねます」を含む）、t3=`false`、t4=フラグなし（answer 非該当） | records 6 / issues 0 |
| `flag-invalid.jsonl` | session, turn×4, session_end（`turn_count: 4`）。t1=`"yes"`（文字列。answer に「いたしかね」を含む）、t2=`1`（数値。answer 非該当）、t3=`null`（answer 非該当）、t4=`true` | records 6 / **issues 0**（パーサはフラグを検証しない） |

- 検証: `npm test -- parseJsonl` が全件パスする（上表の件数・行番号・severity・フラグキーの保持をアサート）。

### Step 3: 正規化 + 回答不可判定（フラグ優先 + 推定フォールバック）
- 実装: `normalizeSession.ts`、`unanswered.ts`（3.3）。
- 検証: `npm test -- normalizeSession unanswered`。

**`normalizeSession` の期待値**（実データと同一の件数・時間になるよう fixture の時刻を設計する）:

| ケース | turnCount | unansweredCount | unansweredEstimated | durationSec | endReason | issues |
|---|---|---|---|---|---|---|
| 通常（idle_timeout, turn 7, フラグなし, うち 3 件が回答不可文言） | 7 | 3 | `true` | 203 | `idle_timeout` | なし |
| `closed`・turn 1（フラグなし, 非該当） | 1 | 0 | `true` | 21 | `closed` | なし |
| turn 0 | 0 | 0 | `false`（推定 turn が無い） | 22 | `closed` | なし |
| `flag-all.jsonl` | 3 | **2**（t2 は本文が該当でも `false` が勝ち、t1 は本文が非該当でも `true` が勝つ） | `false` | — | — | なし |
| （フラグなし）= `normal.jsonl` 相当（answer 1 件が該当） | 3 | 1 | `true` | — | — | なし |
| `flag-mixed.jsonl` | 4 | **2**（t1 flag、t2 inferred=true、t3 flag、t4 inferred=false） | `true` | — | — | なし |
| `flag-invalid.jsonl` | 4 | **2**（t1 invalid→inferred=true、t2 invalid→inferred=false、t3 null→absent→inferred=false、t4 flag=true） | `true` | — | — | **`invalid_unanswered_flag` ×2**（`turnIndex` 1 と 2、warn。t3 の `null` は issue なし）。issue 内にフラグの値が含まれない |
| session_end なし | = turn 数 | — | — | 最終 turn − started_at（秒・四捨五入） | `in_progress` | なし |
| `turn_count` 不一致 | 実数 | — | — | — | — | `turn_count_mismatch` |
| 未知 `end_reason: "x"` | — | — | — | — | `unknown`（`endReasonRaw: 'x'`） | なし |
| `ended_at < started_at` | — | — | — | 0 | — | `negative_duration` |
| `session` 行なし | — | — | — | — | `session: null` | `missing_session`（error） |

また `flag-mixed` / `flag-invalid` / `flag-all` について、各 `Turn.unansweredSource` が上表の出所（`flag` / `inferred`）どおりであることをアサートする。

**`unanswered.test.ts` の期待値**:

| 対象 | 入力 | 期待 |
|---|---|---|
| `inferUnanswered` | `いたしかね` / `かねます` / `ございません` を含む文 | `true` |
| `inferUnanswered` | 「ございますでしょうか」「ございますか」 | `false` |
| `readUnansweredFlag` | `{ unanswered: true }` / `{ unanswered: false }` | `{ kind: 'value', value: true / false }` |
| `readUnansweredFlag` | キー無し / `undefined` / `null` | `{ kind: 'absent' }` |
| `readUnansweredFlag` | `"true"` / `"yes"` / `1` / `0` / `{}` / `[]` | `{ kind: 'invalid' }` |
| `resolveUnanswered` | フラグ `false` + answer に「ございません」 | `{ unanswered: false, source: 'flag', flagInvalid: false }` |
| `resolveUnanswered` | フラグ `"yes"` + answer に「ございません」 | `{ unanswered: true, source: 'inferred', flagInvalid: true }` |

- フラグ名が 1 か所に閉じていること: `Get-ChildItem src -Recurse -Include *.ts,*.tsx -Exclude *.test.ts,*.test.tsx | Select-String -Pattern "['""]unanswered['""]"` のヒットが `src\lib\logs\unanswered.ts` のみ（`UNANSWERED_FLAG_FIELD` の定義 1 行）。

### Step 4: リポジトリ + glob ソース
- `logSource.ts` / `globLogSource.ts` / `sessionRepository.ts`。
- 検証:
  - `npm test -- sessionRepository`: fixture を返すフェイク `LogSource` で、`sessions.length`、`source.fileCount`、壊れたファイルが混ざっても他は読めること（部分成功）、`flag-invalid` の `invalid_unanswered_flag` が `issues` に連結されること、`load()` reject が呼び出し元に伝わること。
  - `npm test -- globLogSource`: **`data/sessions/` にファイルがある環境のみ**実行（無ければ全件 skip、0 failed）。データの追加で壊れないよう、次の 3 種類に分ける（D7）。
    - 全ファイル: ファイル名昇順で読み、`source.pattern` が `/data/sessions/*.jsonl`、`fileCount` がファイル数と一致する。
    - 全ファイル: `issues` が 0 件で、セッション数がファイル数と一致する（失敗時は `file:line code` の一覧で原因が分かる。本文は含まれない）。
    - 既知の 3 サンプル（`…a4880042` / `…f74ad7ff` / `…d8786dc3`）: ファイルがあるものだけ、ID で取り出して `turnCount` 7/1/0、`unansweredCount` 3/0/0、`unansweredEstimated` `true`/`true`/`false`（現行サンプルはフラグなし）、`durationSec` 203/21/22、`endReason` `idle_timeout`/`closed`/`closed` を確かめる。**ログ側にフラグが出力された新サンプルへ差し替えた場合は `unansweredEstimated` の期待値を更新する**。

### Step 5: テスト基盤 + `useSessions` フック（描画テスト）
- 依存追加（D4）: `npm install -D @testing-library/react jsdom`。環境は 4.5 のとおりファイル単位の `// @vitest-environment jsdom`（設定ファイルは触らない）。
- 実装: `useSessions.ts`、`useSessions.test.tsx`（先頭に `// @vitest-environment jsdom`、`afterEach(cleanup)`）。テストは fixture 文字列を返すフェイク `LogSource` と `renderHook` + `waitFor` を使う。
- テストケース:
  1. 初回戻り値が `{ status: 'loading' }`、`waitFor` 後に `status: 'ready'` で `sessions.length` / `source.fileCount` / `issues` が `loadSessions` の結果と一致。
  2. `load()` が reject → `status: 'error'` で `error.message` が元の例外と同じ。
  3. 完了前にアンマウント（`unmount()`）→ 後から resolve しても例外・`console.error`（`vi.spyOn(console, 'error')` が 0 回）が出ない。
  4. `wrapper: StrictMode` でも最終的に `ready`（二重実行で結果が壊れない）。
- 検証:
  - `npm ls @testing-library/react jsdom` が両方を表示する（`UNMET`/`missing` なし）。
  - `Select-String -Path package.json -Pattern '@testing-library/react|jsdom'` が `devDependencies` 内の 2 行ヒット（`dependencies` に入っていない）。
  - `npm test -- useSessions` が 4 件パス。`npm test` 全体で既存の node 環境テストも通る。

### Step 6: フィルタ追加（`in_progress` / `unknown`）
- 変更: `sessionStats.ts`（`SESSION_FILTERS` に 2 件。並びは 4.2）、`SessionListPage.tsx`（`counts` のキャスト廃止、型付き reduce）、`sessionStats.test.ts`（追記のみ。既存アサーションは無変更）、新規 `SessionListPage.test.tsx`（`// @vitest-environment jsdom`、`afterEach(cleanup)`）。
- `sessionStats.test.ts` に追記:
  - `SESSION_FILTERS` のキー配列が `['all','closed','idle_timeout','in_progress','unknown','unanswered','empty']` と**厳密に一致**（順序込み。漏れ防止）。
  - `in_progress` / `unknown` の `SessionSummary` を含む配列（テスト内で組み立てる。`mockSessions` は変更しない）で `matchesFilter(s, 'in_progress')` / `'unknown'` がそれぞれ該当 1 件のみ `true`。
- `SessionListPage.test.tsx`（`now` を固定して渡す。セッション: closed 1・idle_timeout 1・in_progress 1・unknown 1・turn 0 の closed 1 の計 5 件）:
  1. チップ 7 個が `すべて / 正常終了 / アイドル終了 / 未終了 / 不明 / 回答不可あり / 空セッション` の順で描画され、件数が `5 / 2 / 1 / 1 / 1 / (回答不可ありの件数) / 1`（チップ名は `getByRole('button', { name: /^未終了/ })` のように前方一致で引く。ボタン名にカウントが連結されるため）。
  2. 「未終了」クリック → `aria-pressed="true"` になり、`in_progress` のセッション ID の行だけが表示され他の ID は `queryByText` が `null`。
  3. 「不明」クリックも同様に `unknown` のセッション ID だけ。
  4. 検索語で絞った後の件数が、各チップで再計算される（既存挙動の回帰）。
  5. `in_progress` 行の「時間」セルが `~` で始まる（Step 7 で実装するまでこのケースは Step 7 に回してよい）。
- 検証: `npm test -- sessionStats SessionListPage` が全件パス。`npm test` 全体で既存 9 件のフィルタ件数・47 ターンのアサーションが無修正で通る。

### Step 7: UI 接続（実データ表示）+ 描画テスト
- 変更: `App.tsx`、`SessionsContent.tsx`、`IssueBar.tsx`、`issueMessages.ts`、`Sidebar.tsx`（`loadedAt` optional）、`SessionTable.tsx`（`~`・ツールチップ・「推定」ラベル）、README。
- 描画テスト `SessionsContent.test.tsx`（`// @vitest-environment jsdom`、`afterEach(cleanup)`、`state` を直接渡す）:

| ケース（`state`） | 期待 |
|---|---|
| `{ status: 'loading' }` | 「読み込み中…」が表示され、KPI（セッション一覧）は無い |
| `{ status: 'error', error: new Error('boom') }` | `role="alert"` に「ログの読み込みに失敗しました」と `boom` が表示される。再試行ボタンは無い |
| ready + `source.fileCount: 0` + `sessions: []` + `pattern: '/refs/x/*.jsonl'` | 「ログファイルが見つかりません」と `/refs/x/*.jsonl` が表示される。**mock のセッション ID（`mockSessions[0].id`）が出ない**（mock フォールバックなしの確認） |
| ready + sessions 3 件 + issues `[]` | 3 件の ID が表示され、「件の警告」は出ない |
| ready + issues 2 件（`invalid_json` line 3 と `invalid_unanswered_flag` turnIndex 2） | 「2 件の警告」ボタンが表示され `aria-expanded="false"`。クリックで `"true"` になり、各 issue の `ISSUE_MESSAGES` 文言とファイル名・行番号が表示される。フラグの値（例 `"yes"`）や本文は DOM に出ない |
| ready + `unansweredEstimated: true` かつ `unansweredCount: 3` のセッション | その行に「推定」ラベルがある |
| ready + `unansweredEstimated: true` だが `unansweredCount: 0` | 行に「推定」ラベルが出ない（`–` のセル） |
| ready + `unansweredEstimated: false`（または未指定）かつ `unansweredCount: 2` | 「推定」ラベルが出ない |

- 検証:
  - `npm run typecheck` / `npm test` / `npm run build` が成功。`ISSUE_MESSAGES` が `Record<IssueCode, string>` で網羅されている（`IssueCode` を増やしたとき型エラーになる）。
  - `npm test -- SessionsContent` が全件パス。
  - `npm run dev` → http://localhost:1420 で、日付見出し「12月9日（水）」の件数が 3、行が上から 16:25 / 14:35 / 10:59（JST）、Q&A が 0 / 1 / 7、終了理由が 正常終了 / 正常終了 / アイドル終了、回答不可が – / – / 3。**3 行目（Q&A 7・回答不可 3）の数値の隣に「推定」ラベルが出る**（現行ログにフラグが無いため。1・2 行目は `–` なのでラベルなし）。KPI のセッション 3・ターン 8。サイドバーに `/data/sessions/*.jsonl` と「3ファイル」。ツールバーのチップが 7 個（未終了・不明は件数 0）。（グループのラベル「今日」は実行日が 12/9 のときのみ。それ以外は「昨日」等になるのが正常）
  - `data/sessions/` を一時的に別の場所へ退避して `npm run dev` → 空状態「ログファイルが見つかりません」が出る（その後戻す）。
  - 退避先の jsonl の末尾に不正な 1 行を足した複製を置いて起動 → 警告バー「1 件の警告」が出て、他の行は表示される。
  - 複製の turn にフラグ `"unanswered": true`（全 turn）を追記したものを置いて起動 → 該当セッションの「推定」ラベルが消え、回答不可数がフラグの数と一致する。`"unanswered": "x"` を入れた turn がある場合は警告バーに 1 件増え、「推定」ラベルが出る。
  - **焼き込み防止**: `npm run build` 後、PowerShell で `Get-ChildItem dist -Recurse -File | Select-String -Pattern '松崎煎餅'` の出力が**空**であること（実データ文字列が `dist/` に無い）。出力があれば 2.3 の動的 import 構成を見直す。

### Step 8（任意）: 質問・回答の全文検索
- 検索ボックスのプレースホルダは既に「質問・回答のテキストで検索」だが、現状はサマリ項目しか対象でない。`matchesQuery` の引数型を `SessionSummary & { turns?: readonly Turn[] }` にし、`turns` があれば `userText` / `answer` も対象にする（既存呼び出し・既存テストは無修正で通る）。
- 検証: `npm test -- sessionStats` に「`turns` を持つセッションが本文語でヒットする / 持たない summary は従来どおり」のテストを追加し通ること。

### Step 9: 詳細パネル + `duplicate_session_end`（実装済み）
- 変更: `SessionDetailPanel.tsx` / `.module.css`（新規）、`SessionListPage.tsx` / `.module.css`、`SessionTable.tsx` / `.module.css`（行を `<button>` に）、`SessionToolbar.tsx` / `.module.css`（開閉ボタン）、`format.ts`、`icons.tsx`。D5 として `normalizeSession.ts`、`types/session.ts`（`IssueCode` に `duplicate_session_end`）、`issueMessages.ts`。
- 既存テストの追随: 行の取得を `closest('a')` から `closest('button')` に変える。行ボタンも終了理由バッジの文言（「未終了」等）を名前に含むため、フィルタチップは `aria-pressed` を持つボタンから探す。`SessionListPage.test.tsx` のデータは `Session` 型（`turns: []`）にする。
- 描画テスト `SessionListPage.test.tsx`（「詳細パネル」の describe）:

| ケース | 期待 |
|---|---|
| 初期表示 | パネル（`complementary`「セッション詳細」）が無く、「詳細パネル」ボタンが `aria-expanded="false"` |
| 行をクリック | パネルが開き `aria-expanded="true"`、行が `aria-current="true"`。turn 2 件が順に並び、質問・回答の本文が出る。空の質問は「（なし）」、推定由来の回答不可は「回答不可（推定）」、メタに「（本文からの推定を含む）」 |
| 別の行をクリック | 前のセッションの本文が消え、新しい本文が出る。フラグ由来は「回答不可」、`unsafe` の印、「—（未終了）」。`aria-current` が移る |
| turn 0 件の行 | 「このセッションにはターンがありません」 |
| × → 「詳細パネル」→ Esc | × で閉じ、ボタンで同じセッションのまま開き直し、Esc で閉じる |
| 未選択でボタンから開く | 案内文が出る |
| 選択後に「未終了」で絞り込み | 行は一覧から消えるがパネルの表示は残る |
| 閉じる（fake timers） | 直後はパネルが DOM に残るが `aria-hidden` / `inert` 付きで、役割での検索には出ない。279ms 後も残り、280ms で DOM から外れる |
| 閉じている途中（100ms）で開き直す | 1000ms 進めてもパネルは残り、`aria-hidden` / `inert` が外れて本文が見える |

- `normalizeSession.test.ts` に「`session_end` が 2 行なら最後を採用（`endReason`・`durationSec`・`endedAt`）し、`duplicate_session_end` を 1 件出す」を追加。
- 検証:
  - `npm run typecheck` が 0 エラー、`npm test` が全件パス（9 ファイル・91 件）。
  - `npm run build` が成功し、Step 7 の焼き込み確認（`dist/` に実データ文字列が無い）が引き続き空。
  - `npm run dev` で、7 ターンのセッション（`…a4880042`）の行をクリック → パネルに 7 ターンが時刻順に並び、turn 5〜7 に「回答不可（推定）」の印。終了理由はアイドル終了。× / Esc / 「詳細パネル」ボタンで開閉でき、開くときは右からスライドイン、閉じるときはスライドアウトしながら一覧が広がる。ウィンドウ幅を狭めるとパネルが一覧の下に回り込む。

## 6. 決定事項・前提・未決事項

### 前提
- 1 ファイル = 1 セッション、先頭が `session`、末尾が `session_end`（無い場合あり）。
- 表示は JST、ログは UTC。
- サンプル 3 ファイルは全体を代表しているとは限らない。未観測: `unsafe=true` / `judged=true`、`speech ≠ answer`、`output_mode ≠ text`、空の `user_text`、`end_reason` の第 3 の値、回答不可フラグ付きの turn。
- 実データは個人情報を含みうる（`［氏名］` でマスク済みだが保証はない）ので Git に入れない。fixture は合成データ。

### 決定事項（ユーザー決定済み。D1〜D4 は旧 6 節 A の 4 点）

| # | 項目 | 決定 | 反映先 |
|---|---|---|---|
| D1（旧 U10） | データ源の切替 | **「何も表示しない」**。`refs/` が無い、またはファイル 0 件のときは空状態を表示し、**mock へはフォールバックしない**（本番ビルドもログ空 = 空状態）。mock を画面で見たい場面（デモ等）が出たら、明示的な切替手段を別途設ける | 2.2 / 4.2（App.tsx）/ 4.3 / Step 7 |
| D2（旧 U1） | 回答不可の判定 | **ログ側に判定フラグが別途追加される**。フラグがある turn はフラグを使い、ない turn（既存ログ含む）は従来の本文パターン推定にフォールバック。フィールド名・型は未決のため**仮名 `unanswered: boolean`** とし、`unanswered.ts` の定数 `UNANSWERED_FLAG_FIELD` と `readUnansweredFlag` に閉じ込める。boolean 以外の型は `invalid_unanswered_flag`（warn）を出して推定に倒す。`null` / 欠落は未設定扱い（issue なし）。UI はセッション内に推定由来の turn が 1 件でもあるときだけ「推定」ラベルを出す | 1.3 / 1.6 / 3.1〜3.4 / 4.2 / 4.4 / Step 2・3・7 |
| D3（旧 U4） | `in_progress` / `unknown` のフィルタ | **専用フィルタを作る**（チップ「未終了」「不明」。件数 0 でも常時表示）。`unsafe` 列・`output_mode` 列は引き続き出さない | 4.2 / 4.3 / Step 6 |
| D4（旧 U6） | テスト基盤 | **`@testing-library/react` と `jsdom` を devDependencies に追加してよい**。`useSessions` と主要 UI 状態（loading / error / 空 / 警告バー / 新フィルタ / 推定ラベル）の描画テストを実装する。環境はファイル単位の `// @vitest-environment jsdom`（設定ファイルは変更しない） | 4.1 / 4.5 / Step 5・6・7 |
| D5 | `session_end` が複数ある場合（2026-12-09 決定） | **最後の行を採用し、`duplicate_session_end`（warn）を出す**（それまでは警告なしで最後を採用していた） | 3.1 / 3.3 / Step 9 |
| D6 | 行クリック時の詳細表示（2026-12-09 依頼） | **一覧の右に詳細パネルを出し、turn ごとの質問・回答を表示する**。ページ遷移・ルータは使わない | 4.1 / 4.2 / 4.6 / Step 9 |
| D7 | データの置き場所（2026-12-10 決定） | **`refs/` は開発で参照する資料の置き場所なので、アプリが読むデータは直下の `data/sessions/*.jsonl` に分ける**。`data/` は `data/README.md` を除き Git 管理外。`public/` は本番ビルドにコピーされるため使わない。合わせて `src/data/` を `src/mocks/` に改名（直下の `data/` との取り違え防止）。`globLogSource.test.ts` はデータを追加しても壊れない形に変更（Step 4） | 2.2〜2.4 / 4.2 / Step 4・7 |

### A. 実装前にユーザーが確認する事項
- なし（旧 A の 4 点は上記「決定事項」で確定）。ただし D2 のフラグ名・型が確定した時点で、`unanswered.ts` の `UNANSWERED_FLAG_FIELD` / `readUnansweredFlag` と fixture のキー名を更新すること（ログ側の `schema_version` 変更有無も併せて確認）。

### B. 後回しにできる事項（Phase 1 の実装を妨げない）
- **U2 最終形態**: Tauri デスクトップか、ブラウザ運用か（`LogSource` の差し替え先と、再読込・フォルダ選択の方式が決まる）。ログ保管場所（ローカル / 共有 / クラウド）も未確認。
- **U7 再読込・自動更新**: 稼働中アプリがログを追記する場合に一覧の自動更新が必要か。
- **U5 規模**: 想定ファイル数。多い場合は一覧用サマリのみ先に作り turn 本文を遅延ロード、仮想スクロール、（Tauri なら）Rust 側パース。
- **U3 moderation**: `unsafe` / `replaced` の意味（`unsafeCount` に `replaced` を含めるか）。実例が出てから確認。
- **U8 `session_end` に `session_id` が無い点**: 仕様として意図的か（ファイル結合に依存してよいか）。
- **U9 `in_progress` の異常終了判定**: 最終 turn から一定時間経過したら「異常終了」とみなすか。
