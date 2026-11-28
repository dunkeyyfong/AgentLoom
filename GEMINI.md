# GEMINI.md

This file exists for backward compatibility with Gemini CLI. Antigravity CLI reads `AGENTS.md` directly.

**Read and follow `AGENTS.md` at the repo root.** It is the single source of instructions for all coding agents. Then read `docs/agent/PROGRESS.md` and the current milestone in `docs/ROADMAP.md` before writing code.

Antigravity / Gemini specifics:

- Do not run with auto-approve ("yolo") when executing commands that touch files outside the repo.
- Do not read Google/Antigravity credential files; AgentLoom only spawns the `agy` / `gemini` binaries (see `packages/cli-agents/AGENTS.md`).
