import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { expectedAnswerPlugin } from './src/devServer/expectedAnswerPlugin.ts';

// Tauri 連携を見据え、dev サーバは 1420 固定（Tauri テンプレートの既定値）。
export default defineConfig({
  // expectedAnswerPlugin: エラー解析画面の「期待する回答」「解決済み」を data/sessions/*.jsonl に書き込む API（dev サーバ専用）
  plugins: [react(), expectedAnswerPlugin()],
  clearScreen: false,
  server: {
    host: true,
    allowedHosts: ['.ts.net'],
    port: 1420,
    strictPort: true,
  },
});
