import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Tauri 連携を見据え、dev サーバは 1420 固定（Tauri テンプレートの既定値）。
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
  },
});
