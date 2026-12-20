# dh-loganalyzer
dh実証実験用のログ解析ツール

## 開発

React 19 + TypeScript + Vite。

```sh
npm install
npm run dev        # http://localhost:1420
npm run build      # 型チェック + 本番ビルド
npm test           # ユニットテスト（vitest）
```

### ログデータ

- 開発時（`npm run dev`）は `data/sessions/*.jsonl` を Vite の `import.meta.glob` で読み込んで一覧に表示する。データを追加するときは、ここに `<session_id>.jsonl` を置いてブラウザを再読込する（詳細は `data/README.md`）。
- `data/` は `data/README.md` を除いて Git 管理外（`.gitignore`）。実データは個人情報を含みうるため、各自の手元に置き、コミットしないこと。
- `refs/` は開発で参照する資料の置き場所（Git 管理外）。アプリは読まない。`refs/rowdata_sample/` は形式確認用のサンプルで、同じものを `data/sessions/` に置けば表示できる。
- `data/sessions/` が無い・ファイル 0 件のときは空状態（「ログファイルが見つかりません」）を表示する。モックデータへのフォールバックはしない。
- 本番ビルド（`npm run build`）には実データを含めない（読込元は未設定 = 空状態）。
- **エラー解析画面は開発時に `data/sessions/*.jsonl` へ書き込む**。各エラーカードの「期待」欄で保存すると、`<session_id>.jsonl` の該当 turn 行（`record_type: "turn"` かつ `turn_index` 一致）に `expected_answer`（本来返すべき回答。ボットの回答 `answer` とは別のキー）を追加・更新する。書き込むのは dev サーバのプラグイン（`POST /api/expected-answer`）だけで、本番ビルドには入力欄も API も無い（保存済みの値は読み取り専用で表示）。
  - 対象行の `expected_answer` の値（無ければ行末の `}` の直前への `,"expected_answer":"…"`）以外は 1 バイトも変えない（他の行・改行コード・末尾改行・`0.0` などの数値表記はそのまま）。一時ファイルに書いてから置き換える。
  - 対象の turn が無い・複数ある、行の `session_id` がファイル名と違う、読み込み後にファイルが変わった（追記など）場合は書き込まずにエラーを表示する。
  - 保存しても HMR（ログの全件読み直し）は起こさない（他カードの入力中テキストや絞り込みを保つため）。保存した値は画面に反映済みで、ブラウザを再読込するとファイルから読み直す。
  - 各カードの「解決済み」チェックボックスも同じ仕組みで書き込む（`POST /api/resolved`）。チェックすると該当 turn 行に `resolved: true` を追加し、外すとキーごと削除する（`resolved: false` は書かない）。本番ビルドではチェックボックスを出さず、解決済みならラベルだけ表示する。一覧は「全件 / 未解決 / 解決済み」のチップで絞り込める。
  - 実データを書き換えるので、元に戻せるよう必要ならバックアップを取ってから使うこと。

### 構成

- `src/features/sessions/` — セッション / Q&A 一覧画面（`#/sessions`。未知のハッシュもここ）
- `src/features/errors/` — エラー解析画面（`#/errors`）。回答不可と判定された turn だけを一覧・分類・CSV 出力する。各カードの「期待する回答」の入力・保存（`ExpectedAnswerForm.tsx`、保存 API の呼び出しは `expectedAnswerApi.ts`、保存した値の画面への反映は `useExpectedAnswers.ts`）と「解決済み」のチェック（`ResolvedToggle.tsx`・`useResolvedFlags.ts`）
- `src/components/` — アプリ共通レイアウト（サイドバー・アイコン）と画面間で共有する部品（見出し・KPI カード・絞り込みチップ・日付グループ見出し・読込状態の出し分け）
- `src/lib/` — 表示整形・フィルタ・日付グループ・KPI 集計・画面ルーティング（`route.ts`）
- `src/lib/errorAnalysis.ts` — 回答不可 Q&A の抽出・分類パターン・CSV。回答不可かどうかは `unanswered.ts` の判定に従い、ここでは再判定しない
- `src/lib/logs/` — JSONL ログの読込元（`LogSource`）・パース・正規化・回答不可判定（`unanswered.ts`）
- `src/lib/logs/expectedAnswer.ts` / `expectedAnswerEdit.ts` — `expected_answer` のキー名・値の制約・保存 API の入出力と、JSONL の該当行の属性だけを書き換える純関数（`setTurnFieldInJsonl`。ブラウザと dev サーバの両方から使う）
- `src/lib/logs/resolvedFlag.ts` — `resolved` 属性の読み取りと保存 API（`/api/resolved`）の入出力
- `src/devServer/` — dev サーバ専用の Vite プラグイン（`expectedAnswerPlugin.ts`。`vite.config.ts` で登録、`apply: 'serve'`）。Node 側のコードなのでブラウザ側から import しない。`vite.config.ts` から読み込まれるファイルの相対 import は拡張子 `.ts` 付き（Vite の native config loader 対応。`allowImportingTsExtensions`）
- `tsconfig.json` — 型チェックの入口（`npm run typecheck` = `tsc -b`）。`tsconfig.app.json`（ブラウザ側: `src/` から `src/devServer/` を除いたもの。Node の型は見えない）と `tsconfig.node.json`（dev サーバ側: `vite.config.ts` と `src/devServer/`。`@types/node` を使う）を参照する。ブラウザ側のコードで `process` などを使うと型エラーになる
- `src/lib/logs/__fixtures__/` — テスト用の合成 JSONL（実データの文面は転記しない）
- `src/mocks/mockSessions.ts` — テスト・プレビュー用の固定データ（`sessionStats.test.ts` が依存。画面では使わない）
- `data/` — アプリが読むデータ（実ログ）。Git 管理外。開発時はエラー解析画面から `expected_answer`・`resolved` を書き込む
- `src/styles/tokens.css` — デザイントークン（色・フォント・角丸）

### テスト

- 純関数のテスト（`*.test.ts`）は vitest 既定の node 環境で動く。
- DOM を使うテスト（`*.test.tsx`）はファイル先頭に `// @vitest-environment jsdom` を書き、`@testing-library/react` を使う。`globals` は無効のため、各ファイルで `afterEach(cleanup)` を明示する。
- `src/lib/logs/globLogSource.test.ts` は `data/sessions/` にファイルがある環境でのみ実行され、無ければ skip される。ファイルを追加しても失敗しない（既知の 3 サンプルは名前で取り出して値を確かめ、ほかのファイルは警告なく読めることだけを確かめる）。
- `src/devServer/expectedAnswerPlugin.test.ts` は OS の一時フォルダに合成 fixture（`__fixtures__/expected-answer.jsonl`）を置いて書き換える。テストで `data/sessions/` の実データを書き換えないこと。
