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

### 構成

- `src/features/sessions/` — セッション / Q&A 一覧画面（`#/sessions`。未知のハッシュもここ）
- `src/features/errors/` — エラー解析画面（`#/errors`）。回答不可と判定された turn だけを一覧・分類・CSV 出力する
- `src/components/` — アプリ共通レイアウト（サイドバー・アイコン）と画面間で共有する部品（見出し・KPI カード・絞り込みチップ・日付グループ見出し・読込状態の出し分け）
- `src/lib/` — 表示整形・フィルタ・日付グループ・KPI 集計・画面ルーティング（`route.ts`）
- `src/lib/errorAnalysis.ts` — 回答不可 Q&A の抽出・分類パターン・CSV。回答不可かどうかは `unanswered.ts` の判定に従い、ここでは再判定しない
- `src/lib/logs/` — JSONL ログの読込元（`LogSource`）・パース・正規化・回答不可判定（`unanswered.ts`）
- `src/lib/logs/__fixtures__/` — テスト用の合成 JSONL（実データの文面は転記しない）
- `src/mocks/mockSessions.ts` — テスト・プレビュー用の固定データ（`sessionStats.test.ts` が依存。画面では使わない）
- `data/` — アプリが読むデータ（実ログ）。Git 管理外
- `src/styles/tokens.css` — デザイントークン（色・フォント・角丸）

### テスト

- 純関数のテスト（`*.test.ts`）は vitest 既定の node 環境で動く。
- DOM を使うテスト（`*.test.tsx`）はファイル先頭に `// @vitest-environment jsdom` を書き、`@testing-library/react` を使う。`globals` は無効のため、各ファイルで `afterEach(cleanup)` を明示する。
- `src/lib/logs/globLogSource.test.ts` は `data/sessions/` にファイルがある環境でのみ実行され、無ければ skip される。ファイルを追加しても失敗しない（既知の 3 サンプルは名前で取り出して値を確かめ、ほかのファイルは警告なく読めることだけを確かめる）。
