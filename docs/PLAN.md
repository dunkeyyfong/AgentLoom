# AgentLoom — Master Plan (condensed)

> English condensation of the Vietnamese master plan (Claude Doc "AgentLoom — Kế hoạch chi tiết nền tảng AI Agent Automation mã nguồn mở", 2026-11-28).
> Contracts are in `docs/specs/`; decisions in `docs/adr/`. If this file and a spec disagree, the spec wins (`AGENTS.md §2`).

## 1. Goals for v1.0

1. A beginner installs and runs the first template in **< 15 minutes** (`npx agentloom` or `docker compose up`).
2. **No token required** when the machine already has a logged-in CLI agent (`claude`, `codex`, `agy`).
3. One node = one clear step: typed inputs, prompt/config, typed outputs, inspectable intermediate results.
4. **Re-run from the failed node**, never the whole pipeline (media steps can take 10–30 min).
5. Every workflow is a JSON file: Git-friendly, shareable, importable as a template.
6. AgentLoom is an **MCP client** and an **MCP server**.
7. **Three doors, one engine:** Studio (visual), `@agentloom/core` (code-first, Mastra-like), Public API (REST + SDKs + OpenAI-compatible endpoint + chat widget) for business integration.

Target: ~**23 weeks** to v1.0 for one full-time developer.

## 2. Users

| Group                   | Main need                                              | How they use it                           |
| ----------------------- | ------------------------------------------------------ | ----------------------------------------- |
| **Beginners (primary)** | Learn automation, build their own first workflow       | Studio Simple mode, lessons, templates    |
| Content creators        | Video translation/dubbing, thumbnails, scripts in bulk | Templates, change inputs                  |
| Developers              | Agent chains, MCP, code-first workflows, embed in apps | `@agentloom/core`, CLI agents, API        |
| Businesses              | Put workflows/agents behind their product or chatbot   | Public API, SDKs, widget, headless server |
| GPU / own-model owners  | Fully offline                                          | Local providers, CUDA worker              |

## 3. Design principles

0. **Beginner first** — Simple/Advanced modes; one-job nodes with working defaults; plain-language descriptions, examples and "Run this node" on every node; errors come with a fix.
1. **Local-first** — bind 127.0.0.1, data in `~/.agentloom`, works offline with local models.
2. **Provider-agnostic** — every model behind one interface; switching model = one dropdown.
3. **Sequential first, parallel later** — topological order one node at a time by default; bounded parallel mode opt-in.
4. **Everything is a plugin** — core nodes use the same SDK as community nodes.
5. **Never hold subscription tokens** — only spawn the official CLI the user installed and logged into.

## 4. Out of scope for v1.0 (agents: do not build these)

- Multi-tenant SaaS, billing, paid marketplace.
- Lip-sync video.
- Mobile app; packaged desktop app (Tauri comes after v1.0).
- SSO / fine-grained RBAC (v1.0 has owner/editor/runner only).
- Chat channel adapters (Telegram/Zalo/Discord/Messenger) — after v1.0. (Telegram/Discord _notification_ nodes are in scope.)
- Continuous two-way sync between canvas and code (v1.0: code workflows are read-only on canvas; JSON → TS export is one-way).

## 5. Tech stack

| Layer             | Choice                                                        | Alternative (only via ADR) |
| ----------------- | ------------------------------------------------------------- | -------------------------- |
| Monorepo          | pnpm workspaces + Turborepo                                   | Nx                         |
| Frontend          | React 19 + Vite + TypeScript                                  | —                          |
| Canvas            | React Flow (`@xyflow/react`), elkjs auto-layout               | Rete.js                    |
| UI                | shadcn/ui + Tailwind; i18next (vi, en, ja)                    | Mantine                    |
| State             | Zustand (graph, undo/redo) + TanStack Query                   | Redux Toolkit              |
| Node config forms | Generated from JSON Schema (Zod → JSON Schema)                | —                          |
| Prompt editor     | CodeMirror 6 (or Monaco) with `{{` autocomplete               | —                          |
| Backend           | Node.js 22 LTS + Hono (`@hono/zod-openapi`)                   | Fastify                    |
| Realtime          | WebSocket for Studio; SSE for public API streams              | —                          |
| DB                | SQLite (better-sqlite3) + Drizzle; Postgres optional          | Prisma                     |
| Queue             | SQLite-table queue; BullMQ + Redis optional                   | pg-boss                    |
| Validation        | Zod                                                           | Valibot                    |
| LLM calls         | Vercel AI SDK or thin `fetch` adapters behind `ModelProvider` | LangChain.js               |
| MCP               | `@modelcontextprotocol/sdk` (TypeScript)                      | —                          |
| Process spawn     | `execa` + JSONL parser, process groups                        | —                          |
| Code node         | QuickJS (WASM) for JS; limited subprocess for Python          | isolated-vm                |
| Media worker      | Python 3.11+, uv, internal HTTP JSON API                      | —                          |
| Media tools       | FFmpeg, yt-dlp                                                | —                          |
| Storage           | Local FS; S3-compatible (R2, MinIO) optional                  | —                          |
| Vector            | sqlite-vec; pgvector with Postgres                            | —                          |
| Logs/traces       | pino + OpenTelemetry                                          | —                          |
| Docs              | Astro Starlight                                               | VitePress                  |
| Tests             | Vitest, Playwright, pytest, msw                               | —                          |
| Lint/format       | Biome                                                         | ESLint + Prettier          |

We do **not** fork n8n (Sustainable Use License is fair-code, not OSI) or Flowise. We do not build on Mastra either: the engine and `@agentloom/core` are our own (ADR-0006, Accepted).

## 6. Architecture (summary — see `docs/ARCHITECTURE.md`)

One Node.js server = API & auth + execution engine + node registry. Four pluggable layers: Provider layer, MCP hub, Media worker (Python, optional), Storage. Clients: Studio (web), external apps via REST/SDK/OpenAI-compatible endpoint/widget, MCP clients via `/mcp`.

Why local-first: CLI agents are local processes using local login sessions, so the engine must run on the same machine. Serverless cannot host the core. Tunnels can expose webhooks.

## 7. Feature summary by area

- **Workflow model** — JSON with `schemaVersion`, inputs, vars, nodes (`type@N`), edges with typed ports, `{{ }}` expressions. → `specs/workflow-schema.md`
- **Engine** — compile (validate, cycle check, port types), topo order, checkpoint per node, cache by hash, pin data, retry/backoff, provider fallback chain, structured output with repair, cancel/timeout, resource slots, budget cap, triggers (manual, cron, webhook, folder watch, MCP, CLI, API). → `specs/execution-engine.md`
- **Providers** — `ModelProvider` interface; kinds api/gateway/local/cli; model ref `providerId:model`; capability-filtered model picker; labels Free/Subscription/Pay-per-token/On-device. → `specs/providers.md`, `specs/cli-agents.md`
- **MCP** — hub (stdio + Streamable HTTP, spec 2026-07-28 + backward compat), per-node tool allowlist + approval policy (auto/ask/deny), MCP Tool Call node, AgentLoom as MCP server (`run_<slug>`, `list_workflows`, `get_run`, `cancel_run`). → `specs/mcp.md`
- **Three doors** — Studio; `@agentloom/core` (`defineWorkflow().then().forEach().branch().commit()`, `defineAgent`, `new AgentLoom`); Public API `/api/v1` + `/v1/chat/completions`, client SDKs, React components, `widget.js`, API keys with scopes/rate limits/budgets, versioned publishing, headless server mode. → `specs/public-api.md`, `specs/code-sdk.md`
- **Agents** — first-class: instructions + model + tools (MCP, workflows, agents) + memory (threads, last N, summaries, semantic recall, working memory) + RAG + guardrails + evals. → `specs/code-sdk.md §Agents`
- **Node catalog** — ~55 nodes, ~20 in Simple mode. → `specs/node-catalog.md`
- **Templates** — flagship video dub; image from idea (no ComfyUI); 10 gallery templates; each with Light (API/CLI only) and Offline (local models) variants. → `specs/templates.md`
- **Media runtime** — Python worker, per-engine uv venvs, one-click engine install, hardware profiles (API-only default, CPU, CUDA, Apple Silicon), GPU slot = 1, model license labels. → `specs/media-worker.md`
- **Studio UX** — 3-step wizard, palette/canvas/inspector/console, per-node test run, next-node suggestions, workflow from natural language, explain workflow, errors with fixes, cost/time estimate, 8 in-app lessons. → `specs/ui-ux.md`
- **Security** — encrypted secrets, loopback default, CLI workspace sandbox, untrusted-content labelling, QuickJS code node, template/plugin permission review, audit log, never touch CLI tokens. → `specs/security.md`
- **Plugin SDK** — `defineNode`, `defineProvider`, Python `@node`; npm `agentloom-plugin-*`; GitHub JSON registry; node versioning + migrate. → `specs/plugin-sdk.md`
- **Packaging** — native `npx agentloom` (recommended for CLI agents), Docker Compose (app + worker cpu/cuda + optional ollama), env vars, data dir layout. → `specs/packaging.md`

## 8. Roadmap (summary — authoritative checklist in `docs/ROADMAP.md`)

| Milestone                            | Weeks | Exit gate                                                                      |
| ------------------------------------ | ----- | ------------------------------------------------------------------------------ |
| M0 Foundation                        | 1–2   | CI green on Linux/macOS/Windows; workflow schema tested; ADR-0006 spike done   |
| M1 MVP editor + sequential engine    | 3–6   | Beginner builds a 3-node chain on OpenRouter or Ollama within 10 min           |
| M2 CLI agents + MCP + public API v0  | 7–9   | Claude Code calls a workflow via `/mcp`; external app runs a workflow via REST |
| M3 Media + video dubbing             | 10–14 | 10-min EN→VI video → MP4 + SRT; editing translation re-runs from TTS only      |
| M4 Images, gallery, lessons          | 15–17 | 10 templates run in one click after wizard; testers finish lessons 1–3         |
| M5 Code SDK, agents, embedding, v1.0 | 18–23 | Beginner runs a template in 15 min; dev embeds a chatbot in 30 min             |

If M3 slips: ship v0.x with subtitle translation (no dubbing) first.

## 9. Risks (summary)

CLI flag/format changes (version-gated adapters + weekly real-CLI tests + API fallback) · subscription terms (spawn official CLI only; recommend API keys for serving others) · third-party proxies (supported as plain gateways, not bundled) · voice cloning consent · downloaded-video copyright (user responsibility) · non-commercial model weights (license labels) · scope creep (milestone gates; every feature must serve a gallery template or a door) · beginner install friction (API-only default profile) · bus factor (ADRs, docs, good-first-issues).

## 10. Open decisions

_Decided:_ ADR-0002 License → Apache-2.0 for the whole repo, attribution via `NOTICE`.

- ADR-0006 Own engine vs Mastra core: decided after the M0 spike: own engine, no Mastra code.
