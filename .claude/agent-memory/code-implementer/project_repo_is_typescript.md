---
name: project-repo-is-typescript
description: dh-loganalyzer is a Vite+React+TS frontend; the agent definition's Python 3.14 / ASR / LLM rules do not apply here
metadata:
  type: project
---

dh-loganalyzer is a Vite 8 + React 19 + TypeScript 7 + vitest 5 frontend (Windows dev env). The agent definition describes a Python ASR/LLM project, but the user said explicitly (2026-12-09) that the Python rules do not apply. Follow the repo's own conventions instead: features/*, lib/*, types/*, CSS Modules, vitest.

**Why:** The agent definition is shared with another project (dh-core), so its rules do not fit this repo.

**How to apply:**
- Keep the general discipline: no guessing, no deps without approval, and fix the root cause.
- Ignore the Python-specific rules (pathlib, dataclass, prompts dir, and so on).
- Only add devDependencies the user has explicitly approved.
- refs/ holds real log data, is gitignored and may contain personal info. Never copy its text into source or fixtures, and never print its contents. Inspect it by keys and lengths only.
- A user-owned Vite dev server may already be running on port 1420, and Vite's command-lock will refuse a second one. Do not kill it. Verify through it, or render `<App/>` in a temporary jsdom test.
- Editing `vite.config.ts` (or a file it imports) restarts the user's 1420 server in place. That is expected; probe it afterwards with read-only requests.
- To observe dev-server or HMR behaviour without touching real data (verified 2026-12-10), copy src, index.html, vite.config.ts, package.json and tsconfig*.json to a scratch folder.
- Since 2026-12-11 the type check is split: `tsconfig.json` references `tsconfig.app.json` (browser code) and `tsconfig.node.json` (`vite.config.ts` plus `src/devServer`), and runs via `tsc -b`. `@types/node` is visible only in the node project. Any file that imports the `vite` types pulls Node globals into the whole program, so a `/// <reference>` comment alone cannot isolate them.
  - Add a `node_modules` junction, created with PowerShell `New-Item -ItemType Junction`. Remove it with `[System.IO.Directory]::Delete`, never `rm -rf`.
  - Put synthetic jsonl files in `data/sessions`.
  - Run programmatic `createServer` on another port with its own `cacheDir`.
  - Read the HMR socket with Node's global WebSocket: `ws://host/?token=<wsToken from /@vite/client>`, subprotocol `vite-hmr`.
- Changing a `data/sessions/*.jsonl` file causes a `js-update` of `/src/App.tsx`. The logs are reloaded and the page briefly shows the loading state.
- Multi-line replacements done through `node -e` or heredoc scripts failed silently several times here. Use the Edit tool for multi-line edits.
