# AGENTS.md — packages/cli-agents

Read first: `docs/specs/cli-agents.md` (whole), ADR-0004, `docs/specs/security.md §3`, `docs/specs/providers.md §2`.

## Scope

Adapters `claude-cli`, `codex-cli`, `agy-cli`, `gemini-cli`, `opencode-cli` implementing `ModelProvider` (`kind: "cli"`, `agentic: true`). Detection, version gating, health check, workspace setup, temp MCP/schema config files, spawning, JSONL parsing, error classification, artifact collection.

## Non-negotiable

- **Never** read, copy, print, or upload anything from CLI credential locations (`~/.claude*`, `~/.codex/auth.json`, Antigravity/Gemini credential stores). If a test or feature seems to need it, stop and ask.
- Spawn with an argv array via `execa` — never through a shell, never string-concatenate user input into a command.
- `cwd` = per-run workspace; minimal env; process group; kill tree on cancel.
- Never pass permission-bypass flags unless `dangerousMode` is true on the node.
- Antigravity (`agy`) flags are **not yet documented in this repo**: before implementing, run `agy --help` / read its headless docs, record the exact flags in `docs/specs/cli-agents.md §1` in the same PR, and add fixtures.

## Structure

```
src/
  detect.ts            which + --version + testedRange
  health.ts
  workspace.ts         create, copy inputs, collect artifacts, cleanup
  spawn.ts             execa wrapper, line reader, kill tree (POSIX + Windows)
  claude/adapter.ts  claude/map-events.ts  claude/errors.ts
  codex/...  agy/...  gemini/...  opencode/...
tests/fake-cli.mjs     replays tests/fixtures/<cli>/<scenario>.jsonl
scripts/record-cli-fixture.ts  (redacts paths/ids/emails)
```

## Tests

Per CLI: success text, tool use, structured output, not logged in, quota exceeded, killed mid-run, non-JSON noise lines. Windows path handling covered in CI matrix.
