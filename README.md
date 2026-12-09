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

### 構成

- `src/features/sessions/` — セッション / Q&A 一覧画面
- `src/components/` — アプリ共通レイアウト（サイドバー・アイコン）
- `src/lib/` — 表示整形・フィルタ・日付グループ・KPI 集計
- `src/data/mockSessions.ts` — JSONL ローダー実装までの仮データ
- `src/styles/tokens.css` — デザイントークン（色・フォント・角丸）
