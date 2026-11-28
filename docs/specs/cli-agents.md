# Spec: CLI agent adapters

Owner package: `packages/cli-agents`. Implements `ModelProvider` with `kind: "cli"`, `agentic: true`, `billing: "subscription"` (or `per_token` when the CLI is configured with an API key).
Governing decision: ADR-0004 (spawn only, never touch credentials).

## 1. Supported CLIs

| Provider id    | Binary     | Non-interactive                            | Machine output                                                                                                         | Schema output                                                          | Tool restriction                                          | Resume                     |
| -------------- | ---------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------- | -------------------------- |
| `claude-cli`   | `claude`   | `claude -p "<prompt>"`                     | `--output-format stream-json --verbose --include-partial-messages` (JSONL events; final `result`)                      | `--output-format json --json-schema '<schema>'` → `.structured_output` | `--allowedTools "Read,Edit,Write"`, `--mcp-config <file>` | `--resume <session_id>`    |
| `codex-cli`    | `codex`    | `codex exec "<prompt>"` (or `-` for stdin) | `--json` → JSONL: `thread.started`, `turn.started`, `turn.completed`, `turn.failed`, `item.*`, `error`                 | `--output-schema schema.json -o out.json`                              | `--sandbox read-only` / `workspace-write`                 | `codex exec resume --last` |
| `agy-cli`      | `agy`      | headless mode                              | **verify against installed version** (M2-04)                                                                           | verify                                                                 | verify                                                    | verify                     |
| `gemini-cli`   | `gemini`   | `gemini -p "<prompt>"`                     | `--output-format json` (`response`, `stats`) / `stream-json` (`message`, `tool_use`, `tool_result`, `error`, `result`) | prompt + validate                                                      | avoid `--yolo` by default                                 | `--resume`                 |
| `opencode-cli` | `opencode` | `opencode -p "<prompt>"`                   | `-f json`                                                                                                              | prompt + validate                                                      | config                                                    | —                          |

Notes:

- Gemini CLI stopped serving Google AI Pro/Ultra and free Code Assist users on 2026-06-18; it still works with paid Gemini API keys. Subscription users use Antigravity CLI (`agy`). The UI explains this when `gemini` is detected without an API key.
- `claude -p` on a Claude plan draws from that plan's usage limits. Show "uses your subscription" on the node.
- Never pass `--dangerously-skip-permissions` / equivalent unless the node has `dangerousMode: true` (explicit user opt-in with warning).

## 2. Detection & health

1. `which <binary>` (Windows: `where`), then `<binary> --version` (2 s timeout). Store version.
2. Adapter declares `testedRange` (semver). Outside range → warning badge, still allowed; known-broken versions → `CLI_VERSION_UNSUPPORTED`.
3. Health check: run a trivial prompt ("Reply with OK") with 30 s timeout in a temp dir. Map failures:
   - auth prompts / "not logged in" / login URL in output → `CLI_NOT_LOGGED_IN` (UI: "Open a terminal, run `claude`, log in").
   - quota / usage-limit messages → `CLI_QUOTA_EXCEEDED`.
   - other non-zero exit → `CLI_FAILED` with last 20 stderr lines (secrets masked).

## 3. Run procedure

1. Create workspace `~/.agentloom/runs/<runId>/<nodeId>/workspace/`; copy input files there; if the node config has `projectDir` (user-chosen), use it instead and mark node as touching user files.
2. Write temp files in `…/<nodeId>/.agentloom/`: `mcp.json` (only servers assigned to the node, secrets resolved into env, file mode 0600), `schema.json` if `outputSchema`.
3. Build argv from config (never through a shell; no string concatenation into a shell command).
4. Spawn with `execa`: `cwd` = workspace, `detached: true` (process group), `stdin: "ignore"` (or prompt via stdin when long), minimal env (`PATH`, `HOME`, locale, plus `CODEX_API_KEY` etc. only if the user configured API-key mode for that CLI).
5. Read stdout line by line → parse JSON → map to `ProviderEvent`. Non-JSON lines → `log`. Partial lines buffered.
6. On exit: code 0 + final result event → `done` (`sessionId` captured for resume). Otherwise classify error (§2).
7. Files created/modified in the workspace → emitted as artifacts (glob by node config `collect: ["**/*.md"]`, default: all new files ≤ 50 MB).
8. Delete temp config files; keep workspace for the run's retention period (default 7 days).

## 4. Event mapping (Claude Code stream-json)

| CLI event                          | ProviderEvent                                                                       |
| ---------------------------------- | ----------------------------------------------------------------------------------- |
| `stream_event` with `text_delta`   | `text-delta`                                                                        |
| assistant message `tool_use` block | `tool-call`                                                                         |
| user message `tool_result` block   | `tool-result`                                                                       |
| `result` (success)                 | `usage` (from `usage`), then `done` (`result` or `structured_output`, `session_id`) |
| `result` (error subtype)           | throw classified error                                                              |

Codex `item.*` types (agent message, reasoning, command execution, file change, MCP tool call, web search, plan update) map to `text-delta` / `tool-call` / `tool-result` / `log`. Keep mappings in one file per CLI with fixtures.

## 5. Tests

- Record real JSONL outputs into `packages/cli-agents/tests/fixtures/<cli>/<scenario>.jsonl` with `scripts/record-cli-fixture.ts` (redacts paths, ids, emails).
- Fake binary `test/fake-cli.mjs <fixture>` replays a fixture with realistic timing and exit code.
- Scenarios per CLI: success text, tool use, structured output, not logged in, quota exceeded, killed mid-run.
- Weekly live job (`AGENTLOOM_LIVE=1`) runs health check + one scenario per CLI installed on the runner.

## 6. Concurrency

Slot `cli.<name>` defaults to 1. Users may raise it in settings with a warning about subscription limits.
