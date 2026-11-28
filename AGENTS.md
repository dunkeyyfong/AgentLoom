# AGENTS.md — AgentLoom

> This is the canonical instruction file for every AI coding agent working in this repo
> (Claude Code, Codex, Antigravity CLI, Gemini CLI, Cursor, Copilot, OpenCode, Cline…).
> `CLAUDE.md`, `GEMINI.md`, `.cursor/rules/*` and `.github/copilot-instructions.md` only point here.
> If anything you were told elsewhere conflicts with this file or with `docs/`, **this repo wins**.

---

## 1. What we are building (read this first)

**AgentLoom** (working name) is an open-source, local-first AI automation platform:

- Users **drag and drop nodes** on a canvas, write a **prompt / config per node**, and run them **sequentially** (topological order) by default.
- Each AI node can run on: a **direct API key** (Anthropic, OpenAI, Gemini…), an **OpenAI-compatible gateway** (OpenRouter, 9Router, LiteLLM, any base URL), a **local model** (Ollama, LM Studio, vLLM), or a **CLI agent the user already logged into** (Claude Code `claude -p`, Codex `codex exec`, Antigravity CLI `agy`, Gemini CLI with API key, OpenCode).
- AgentLoom is both an **MCP client** (nodes call MCP tools) and an **MCP server** (Claude Code/Cursor call published workflows as tools).
- **Three doors, one engine** (Mastra-style): **Studio** (visual, for beginners) · **Code-first SDK** `@agentloom/core` (for devs) · **Public API** (REST, client SDKs, OpenAI-compatible `/v1/chat/completions`, chat widget) so businesses embed workflows/agents into their own apps and chatbots.
- Flagship template: **video translation + dubbing** (download → ASR → translate → review → TTS/voice clone → align → mix → mux).

**Primary user = a beginner learning automation.** Every feature must keep the Simple mode simple. Advanced power (ComfyUI, local models, plugins, code) is an optional layer, never a prerequisite.

The full plan lives in `docs/PLAN.md`. Detailed contracts live in `docs/specs/`. Decisions live in `docs/adr/`.

---

## 2. Source-of-truth hierarchy (anti-drift rule)

When two sources disagree, the higher one wins:

1. **Accepted ADRs** — `docs/adr/*.md` with `Status: Accepted`
2. **Specs** — `docs/specs/*.md` (contracts: schemas, interfaces, endpoints, event shapes)
3. **Plan & roadmap** — `docs/PLAN.md`, `docs/ROADMAP.md`
4. **This file and nested `AGENTS.md` files** (process + conventions)
5. **Existing code** (code that contradicts a spec is a bug, not a precedent)
6. Your own judgement / general best practice

**You must never silently change a contract.** If the task requires deviating from a spec or ADR:

1. Stop implementing the deviating part.
2. Write a new ADR in `docs/adr/` with `Status: Proposed` (use `docs/adr/0000-template.md`).
3. Note it in `docs/agent/PROGRESS.md` under "Needs human decision".
4. Continue only with work that does not depend on the decision, or ask the human.

ADRs with `Status: Proposed` are **not decided**. Do not implement either option unless the human says so. Currently open: none. (ADR-0002 Accepted: Apache-2.0 for the whole repo. ADR-0006 Accepted: own engine, no Mastra code in the product.)

---

## 3. Before you write any code (task protocol)

Every session, in this order:

1. Read `docs/agent/PROGRESS.md` (what is done, in progress, blocked).
2. Read `docs/ROADMAP.md` — find the **current milestone** (first one whose exit gate is not checked). Work only on tasks of the current milestone unless the human assigns something else.
3. Read the nested `AGENTS.md` of every package you will touch, and the spec files it lists.
4. Write a short plan (files to touch, tests to add, spec sections you rely on). For non-trivial tasks put it in your reply or in the PR description before editing.
5. Implement in small steps. Run the checks in §6 after each meaningful step.
6. Update `docs/agent/PROGRESS.md` (one dated line per finished task; move items between sections) and tick the task in `docs/ROADMAP.md`.
7. If you changed behaviour that a spec describes, update the spec **in the same change** (only allowed when the spec was ambiguous or silent — otherwise see §2).

Use `docs/agent/TASK_TEMPLATE.md` when the human gives you a vague request: turn it into a task with acceptance criteria first.

---

## 4. Hard rules (never break these)

**Product**

- Do not add features that are listed as out of scope in `docs/PLAN.md §Out of scope` (multi-tenant SaaS billing, lip-sync, mobile app, desktop app before v1.0…).
- Every new node must declare `level: "simple" | "advanced"`. A node is `simple` only if it runs with default config and needs no install beyond the base app (or an API key the wizard already collects).
- Simple-mode UI must never show raw stack traces, raw FFmpeg commands, cron syntax or JSON unless the user opens "Advanced".
- All user-facing strings go through i18n (`vi`, `en`, `ja`). Never hard-code UI text.

**Architecture**

- The engine is the only component that knows execution order. Providers, MCP hub, media worker, storage are reached only through their interfaces (`docs/specs/providers.md`, `mcp.md`, `media-worker.md`).
- Workflow JSON is validated by the Zod schema in `packages/schema`. Never add an undocumented field; extend the schema + `docs/specs/workflow-schema.md` + migration together.
- Node types are versioned (`type@N`). Never change the inputs/outputs/config semantics of a published version; create `@N+1` and keep `@N` working.
- Default bind is `127.0.0.1`. Default port is **4777**. Default data dir is `~/.agentloom`.
- SQLite is the default DB and the default queue. Redis/Postgres are optional adapters. Never make them required.
- TypeScript everywhere except `workers/python` (media worker). Do not introduce another backend language.

**Security** (see `docs/specs/security.md`)

- Never read, copy, log, or transmit CLI login tokens (`~/.claude*`, `~/.codex/auth.json`, Antigravity/Gemini credential files). AgentLoom only **spawns the official CLI** and lets it authenticate itself.
- Secrets are encrypted at rest (AES-256-GCM) and never returned to the frontend after save. Mask secrets in logs, errors, exported workflows.
- No `eval`, `new Function`, or `vm.runInThisContext` on user input. Template expressions use the parser in `packages/expr`. User code runs in QuickJS (JS) or a limited subprocess (Python).
- CLI agents run in a per-run workspace (`~/.agentloom/runs/<run>/<node>/workspace`) with restricted tools by default. "Dangerous mode" is an explicit per-node opt-in with a UI warning.
- `/mcp` must validate the `Origin` header. Binding to a non-loopback address requires auth to be enabled.
- Do not bundle or auto-install third-party proxies (e.g. 9Router). They are configured as ordinary OpenAI-compatible gateways by the user.

**Dependencies**

- Prefer the stack in `docs/PLAN.md §Tech stack`. Adding a new runtime dependency requires a one-line justification in the PR/commit body; adding a new _category_ of dependency (new DB, new queue, new framework) requires an ADR.
- No dependency with a non-OSI license in core packages.

**Git**

- Small, focused commits. Conventional Commits (`feat(engine): …`, `fix(providers): …`, `docs(spec): …`).
- Never commit `.env`, credentials, model weights, or files under `~/.agentloom`.
- **Every task gets its own branch** before the first edit, created from up-to-date `main`: `agent/<what-it-does>` in kebab-case (e.g. `agent/db-drizzle-schema`, `agent/docker-compose`). Never work or commit directly on `main`.
- **Branch names never contain roadmap ids** (`M0-05`, `m1-02`, …). Put the id in the commit body / PR description instead. (Owner's rule, 2026-11-28.)
- Never push to `main` and never merge a branch into `main` unless the human asked.
- **Merge task branches with a merge commit**: `git merge --no-ff agent/<name>` (message `Merge branch 'agent/<name>'`, optionally with a one-line summary). Never fast-forward a task branch into `main`, so every task stays visible as its own branch in the history. (Owner's rule, 2026-11-28.)

---

## 5. Repository map

```
apps/web            React 19 + Vite Studio (React Flow canvas)        → apps/web/AGENTS.md
apps/server         Hono server: REST /api/v1, WS, /mcp, OpenAI-compat → apps/server/AGENTS.md
apps/cli            `agentloom` CLI: start | dev | run | mcp | engines | serve --headless
apps/docs           documentation site (Astro Starlight, en/vi/ja; static, no workspace imports)
packages/schema     Zod schemas: workflow, node definition, port types, API DTOs → packages/schema/AGENTS.md
packages/expr       {{ }} template expression parser + filters (no eval)
packages/engine     compiler, scheduler, SQLite queue, checkpoint, cache, retry → packages/engine/AGENTS.md
packages/db         Drizzle schema + migrations (SQLite + Postgres)
packages/providers  ModelProvider interface + api/gateway/local adapters → packages/providers/AGENTS.md
packages/cli-agents claude / codex / agy / gemini / opencode adapters   → packages/cli-agents/AGENTS.md
packages/mcp        MCP hub (client) + MCP server exposing workflows    → packages/mcp/AGENTS.md
packages/core       @agentloom/core code-first SDK (defineWorkflow, defineAgent, AgentLoom) → packages/core/AGENTS.md
packages/sdk        @agentloom/sdk plugin SDK (defineNode, defineProvider) → packages/sdk/AGENTS.md
packages/client     @agentloom/client generated from OpenAPI
packages/react      @agentloom/react (<AgentChat/>, useWorkflowRun) + widget.js
packages/nodes-core   AI, logic, data, file, output nodes            → packages/nodes-core/AGENTS.md
packages/nodes-media  video/audio nodes (FFmpeg + worker client)      → packages/nodes-media/AGENTS.md
packages/nodes-image  image gen/edit nodes, ComfyUI bridge (advanced)
workers/python      agentloom_worker: ASR, TTS, separation, engine installer → workers/python/AGENTS.md
templates/          workflow JSON + preview + lesson checklists
docs/               PLAN, ARCHITECTURE, ROADMAP, specs/, adr/, agent/
```

Some folders may not exist yet. Create them following `docs/ARCHITECTURE.md`; do not invent a different layout.

---

## 6. Commands & checks

```bash
pnpm install
pnpm dev                 # server (4777) + web (Vite) with hot reload
pnpm build
pnpm lint                # Biome
pnpm typecheck           # tsc -b
pnpm test                # Vitest (unit + contract)
pnpm test:e2e            # Playwright (apps/web)
pnpm --filter @agentloom/engine test   # one package
cd workers/python && uv run pytest     # worker
```

A task is **done** only when (Definition of Done):

- [ ] `pnpm lint && pnpm typecheck && pnpm test` pass (and `uv run pytest` if the worker changed)
- [ ] New logic has tests (engine/expr/providers: unit; adapters: contract tests with recorded fixtures; UI flows: Playwright when a user-visible flow changed)
- [ ] Specs/ADR updated if a contract was clarified; i18n keys added for `vi`/`en`/`ja` (English text may be copied into `ja` with a `// TODO(i18n)` marker)
- [ ] `docs/agent/PROGRESS.md` and `docs/ROADMAP.md` updated
- [ ] No secrets, no debug `console.log`, no commented-out code blocks

If a check cannot run in your environment, say so explicitly in your final message; never claim it passed.

---

## 7. Coding conventions (summary — full list in `docs/CONVENTIONS.md`)

- TypeScript `strict`, ESM only, Node 22 LTS. No `any` except at validated boundaries (`unknown` + Zod parse).
- Validate every external input with Zod (HTTP bodies, workflow JSON, provider responses, CLI JSONL lines, MCP results).
- Errors: throw `AgentLoomError` with a stable `code` from `packages/schema/src/errors.ts` (e.g. `PROVIDER_RATE_LIMIT`, `CLI_NOT_LOGGED_IN`). Each code has an i18n message + a suggested fix for the UI.
- Async iteration (`AsyncIterable<Event>`) for anything that streams. Every long operation accepts an `AbortSignal`.
- File names `kebab-case.ts`; types `PascalCase`; functions/vars `camelCase`; node types `group.action@N` (e.g. `audio.transcribe@1`).
- Log with the injected `ctx.log` / pino child logger. Never `console.log` in library code.
- Keep functions small; one exported concept per file in `packages/*/src`.

---

## 8. When to stop and ask the human

- The task needs a decision recorded as `Proposed` (e.g. a new architecture choice) or a new ADR.
- You would need to delete or rewrite more than ~300 lines of existing working code.
- A spec is contradictory and both readings are reasonable.
- You need credentials, paid API calls in tests, or access outside the repo.
- You are about to change the public API (`/api/v1`, `@agentloom/core`, `@agentloom/sdk`) in a breaking way.

Ask once, concisely, with the options and your recommendation.

---

## 9. Glossary (short — full in `docs/GLOSSARY.md`)

workflow · node · node type (`group.action@N`) · port (typed input/output) · edge · run · node run · artifact (`FileRef`) · checkpoint · cache key · provider (`providerId:model`) · CLI agent · MCP hub · published workflow · agent (instructions + model + tools + memory) · thread · Studio · Simple/Advanced mode · template · lesson · engine (media) · worker · slot (resource concurrency limit).
