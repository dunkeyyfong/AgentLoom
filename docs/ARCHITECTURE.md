# Architecture

## 1. Big picture

```
┌──────────────────────────┐   ┌──────────────────────────────────────────┐
│ Studio (apps/web)        │   │ External clients                          │
│ React + React Flow       │   │ • apps/backends via /api/v1 + SDKs        │
│ drag & drop, prompts,    │   │ • chat UIs via /v1/chat/completions       │
│ live run console         │   │ • websites via widget.js                  │
└────────────┬─────────────┘   │ • Claude Code / Cursor via /mcp           │
             │ REST + WS       └───────────────────┬──────────────────────┘
             ▼                                     ▼ REST / SSE / MCP
┌────────────────────────────────────────────────────────────────────────┐
│ AgentLoom Server (apps/server · Node.js 22 · Hono)                     │
│ ┌───────────────────┐ ┌──────────────────────┐ ┌─────────────────────┐ │
│ │ API & Auth        │ │ Execution engine     │ │ Node registry &     │ │
│ │ /api/v1, WS, /mcp │ │ compile → topo order │ │ runtime             │ │
│ │ /v1/chat/compl.   │ │ queue, checkpoint,   │ │ core + plugin nodes │ │
│ │ API keys, secrets │ │ cache, retry, slots  │ │ port type checks    │ │
│ └───────────────────┘ └──────────────────────┘ └─────────────────────┘ │
└──────┬───────────────────┬────────────────────┬───────────────────┬────┘
       ▼                   ▼                    ▼                   ▼
┌─────────────┐   ┌──────────────┐   ┌──────────────────┐   ┌──────────────┐
│ Provider    │   │ MCP hub      │   │ Media worker     │   │ Storage      │
│ layer       │   │ stdio + HTTP │   │ (Python, opt.)   │   │ SQLite / PG  │
│ api·gateway │   │ per-node     │   │ ASR, TTS, clone, │   │ files: local │
│ local·cli   │   │ allowlists   │   │ separation,      │   │ / S3 / R2    │
│             │   │              │   │ ComfyUI bridge   │   │              │
└─────────────┘   └──────────────┘   └──────────────────┘   └──────────────┘
```

Rule: **only the engine knows execution order.** Lower layers are called through interfaces and never call each other directly (exception: nodes may call `ctx.llm`, `ctx.mcp`, `ctx.worker` which are engine-provided facades).

## 2. Packages and dependency direction

Arrows mean "may import". No cycles. Enforced by `dependency-cruiser` in CI.

```
schema ◄── expr
schema ◄── db
schema, expr, db ◄── engine
schema ◄── providers ◄── cli-agents
schema ◄── mcp
schema, engine ◄── sdk                (plugin SDK: defineNode/defineProvider)
sdk, providers, mcp ◄── nodes-core, nodes-media, nodes-image
db, sdk, engine, providers, cli-agents, mcp, nodes-* ◄── core   (@agentloom/core: runtime from M1-09, code-first SDK in M5)
core ◄── apps/server ◄── apps/cli
schema ◄── client (generated) ◄── react
apps/web imports: schema, expr (browser-safe), client, react (never engine/providers directly)
apps/docs imports nothing from the workspace (static Astro Starlight site, en/vi/ja)
```

- `packages/schema` has **no runtime deps** besides Zod.
- `apps/web` talks to the server only over HTTP/WS using `@agentloom/client` types.
- `workers/python` is a separate process; TS talks to it via `docs/specs/media-worker.md`.

## 3. Run lifecycle

1. Trigger (Studio "Run", cron, webhook, folder watch, MCP `tools/call`, CLI `agentloom run`, `POST /api/v1/workflows/{id}/runs`, or `@agentloom/core` `.start()`).
2. API validates input against the workflow's input schema → creates `runs` row (`queued`) → enqueues job.
3. Engine compiles: Zod validation → node types/versions installed → cycle check (loops only via ForEach/Loop sub-graphs) → port type check → expression references → execution plan.
4. For each node in plan order: resolve `{{ }}` → compute cache key → hit? mark `cached` : acquire slots → call node `run(ctx)` → stream events (WS for Studio, SSE for API, buffered for MCP) → persist output + artifacts (checkpoint) → release slots.
5. Error → retry per policy → provider fallback → else run `failed`, earlier outputs kept for resume.
6. Human review node → run `waiting_human` → resume via Studio form or `POST /runs/{id}/resume`.
7. Finish → `succeeded`; totals (tokens, cost, duration); webhook callback if configured.

## 4. Data locations

`~/.agentloom/` (override `AGENTLOOM_DATA_DIR`):

| Path                           | Content                                                                                                                                                          |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `config.yaml`                  | port, host, language, slot limits                                                                                                                                |
| `agentloom.db`                 | SQLite: workflows, versions, runs, node_runs, artifacts index, credentials (encrypted), providers, mcp_servers, jobs, cache, api_keys, agents, threads, messages |
| `files/<run>/<node>/`          | artifacts                                                                                                                                                        |
| `runs/<run>/<node>/workspace/` | CLI agent workspace                                                                                                                                              |
| `models/`                      | local model weights                                                                                                                                              |
| `engines/<engine>/`            | uv venv per media engine                                                                                                                                         |
| `plugins/`                     | installed plugins                                                                                                                                                |
| `logs/`                        | rotating pino logs                                                                                                                                               |

## 5. Deployment modes

| Mode               | Command                                                 | Who                                      |
| ------------------ | ------------------------------------------------------- | ---------------------------------------- |
| Native desktop-ish | `npx agentloom` / `agentloom start`                     | Beginners, CLI-agent users               |
| Dev (code-first)   | `agentloom dev` in a project with `agentloom.config.ts` | Developers using `@agentloom/core`       |
| Docker             | `docker compose up`                                     | API-key / local-model users, small teams |
| Headless server    | `agentloom serve --headless` + Postgres + Redis + S3    | Businesses embedding via API             |

CLI-agent nodes are `localOnly`: a workflow containing them can be published to the API, but the UI warns that serving other people with a personal subscription is not appropriate and recommends switching that node to an API-key provider.

## 6. Cross-cutting concerns

- **Errors:** `AgentLoomError { code, message, hint, retryable, cause }`; codes in `packages/schema/src/errors.ts`; UI maps code → i18n message + fix action.
- **Events:** one `RunEvent` union (see `specs/execution-engine.md §Events`) used by WS, SSE, MCP progress and `@agentloom/core` streams.
- **Observability:** pino JSON logs; OpenTelemetry: run = trace, node = span; `traceparent` propagated to MCP via `_meta`.
- **i18n:** all UI strings and error messages keyed; `vi`, `en`, `ja`.
- **Config precedence:** CLI flags > env vars > `config.yaml` > defaults.
