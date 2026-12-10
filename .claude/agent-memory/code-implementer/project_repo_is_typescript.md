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
