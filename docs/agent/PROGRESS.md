# PROGRESS — shared log for humans and AI agents

Rules:

- Every agent reads this file first and updates it last (see `AGENTS.md §3`).
- One line per item: `YYYY-MM-DD · <agent or person> · <what> · <link to PR/commit or file>`.
- Move items between sections; do not delete history from **Done** (archive to `PROGRESS-archive.md` when this file passes ~300 lines).
- Keep it factual. No plans here — plans go in `docs/ROADMAP.md`.

## Current milestone

**M1 — MVP: editor + sequential engine** (see `docs/ROADMAP.md`)

## In progress

_(nothing)_

## Blocked

_(nothing yet)_

## Needs human decision

_(nothing)_

## Discovered

- 2026-11-28 · claude-code · Docs site is built in CI but not deployed yet; add GitHub Pages (set `site`/`base` in `apps/docs/astro.config.mjs`) when there is something for users to read. · `apps/docs`
- 2026-11-28 · claude-code · `embeddings.vector` is raw float32 bytes; the sqlite-vec / pgvector index must come as its own migration with RAG (M5). · `packages/db/src/dialect/*/schema.ts`
- 2026-11-28 · claude-code · `AGENTLOOM_AUTH=on` is set in Docker, but auth is not enforced yet (Studio login + API keys are M2). The only route today is the public health check, so nothing is exposed; auth must land before any data route ships in Docker. · `apps/server/src/create-app.ts`
- 2026-11-28 · claude-code · App image trimmed from ~480 MB to ~276 MB: fresh `--prod --filter agentloom...` install (plain `install --prod` kept dev packages in `node_modules/.pnpm`). Further slimming (drop sources, `pnpm deploy`) in M5-11. · `Dockerfile`

- 2026-11-28 · claude-code · Vitest 5 no longer ignores `dist/`; test scripts pass an explicit `--dir` (now `vitest run --dir tests`, see `docs/CONVENTIONS.md §Tests`), and the lib `tsconfig.json` only includes `src` so tests are never emitted to `dist`. · `packages/schema/tsconfig.test.json`
- 2026-11-28 · claude-code · `docs/specs/code-sdk.md` imports node factories from `@agentloom/nodes`, but `docs/ARCHITECTURE.md` has no such package (only `nodes-core`/`nodes-media`/`nodes-image`). Decide before M5-01: facade package or re-export from `@agentloom/core`. · `docs/specs/code-sdk.md:20`
- 2026-11-28 · claude-code · Tooling requires Node ≥ 22.12 (Vite/Vitest 5); root `engines.node` set to `>=22.12`. TypeScript pinned to 6.0.x because TS 7 (native) has no classic compiler API, which dependency-cruiser needs. · `package.json`
- 2026-11-29 · claude-code · `RunStore` and `JobQueue` have SQLite implementations only; Postgres versions (headless mode, ADR-0003) are still to do. `AGENTLOOM_DB_URL=postgres://…` cannot run workflows yet. · `packages/engine/src/sqlite-*.ts`
- 2026-11-29 · claude-code · For each execution (M3) needs an item index on `node_runs` (e.g. `item_path`, unique with run/node/attempt) and an item field on node events. Human review (M3) needs a node state while it waits (spec §2 lists none). · `docs/specs/execution-engine.md §2, §9`
- 2026-11-29 · claude-code · API DTOs are in `packages/schema` scope but not added yet; add with M1-09 / M2-12. · `packages/schema/AGENTS.md`
- 2026-11-29 · claude-code · Usage accounting is not wired yet: `usage` events reach `ctx.llm.generate` results only; `node_runs.tokens_*` / `cost_usd`, run totals and `run.usage` events are still to do (budget §12 needs them). · `packages/engine/src/llm-facade.ts`
- 2026-11-29 · claude-code · Image generation (`file` provider events) needs artifact storage; local endpoint discovery (providers §4) belongs to the first-run wizard M1-15. · `docs/specs/providers.md`

## Done

- 2026-11-28 · planning · Master plan written (Vietnamese Claude Doc) and condensed into `docs/PLAN.md`, specs, ADRs, agent instruction files
- 2026-11-28 · claude-code · M0-01 Monorepo: pnpm workspaces, Turborepo, TS project references (`tsc -b`), Biome, strict `tsconfig.base.json` · `package.json`, `turbo.json`, `tsconfig.base.json`, `biome.json`
- 2026-11-28 · claude-code · M0-02 Package skeletons for all 14 packages + 3 apps (`src/index.ts`, `package.json`, `tsconfig.json` with references per ARCHITECTURE §2) and `workers/python` (uv, ruff, mypy strict, pytest) · `packages/*`, `apps/*`, `workers/python`
- 2026-11-28 · dunkeyyfong + claude-code · M0-09 ADR-0002 Accepted: Apache-2.0 for the whole repo, `LICENSE` + `NOTICE` (Copyright 2026 dunkeyyfong), `license` field in every package · `docs/adr/0002-license.md`
- 2026-11-28 · claude-code · Local dev Node upgraded to 22.23.5 (nvm default) · —
- 2026-11-28 · claude-code · M0-03 `packages/schema`: Workflow v1.0, NodeInstance, Edge, PortType + compatibility, FileRef, SubtitleSegment, RetryPolicy, NodeDefinitionMeta, ErrorCode (37) + AgentLoomError/SerializedError, parseWorkflow + migrations, toJsonSchema; 100 tests, 99% line coverage; vi/en/ja error strings; spec clarifications in workflow-schema §7, execution-engine §14, plugin-sdk §1 · `packages/schema/src`
- 2026-11-28 · claude-code · ADR-0009 (Accepted by Phong): relaxed port compatibility — `any` → T with runtime check, element-wise list rules, `A` → `list<B>` auto-wrap; `checkPortCompatibility` now returns `runtimeCheck` · `packages/schema/src/port-type.ts`, `workflow-schema.md §3`
- 2026-11-28 · claude-code · M0-04 `packages/expr`: hand-written `{{ }}` lexer/parser (no eval), root shape checks, 12 filters, `renderTemplate`/`renderJson`, `extractRefs`/`extractJsonRefs`; 85 tests incl. fast-check properties, 99% line coverage; grammar + filter semantics clarified in workflow-schema §4; depcruise rule `expr-browser-safe` · `packages/expr/src`
- 2026-11-28 · claude-code · Docker Compose runnable now (human request, ahead of M5-11): app image (server + CLI) and worker:cpu image, shared entrypoint (uid/gid drop), `docker-compose.yml` per packaging §2 + `build:`, CI job `docker`. Includes the first slices of M1-09 (`apps/server`: config loading with loopback/auth rule, `GET /api/v1/health`, error shape, graceful stop; `agentloom start`) and M3-01 (worker `GET /health` + token auth/file). New codes `CONFIG_INVALID`, `NOT_FOUND` · `docker-compose.yml`, `apps/server/src`, `workers/python/agentloom_worker`
- 2026-11-28 · claude-code · Convention change (owner's request): tests moved from `src/**/*.test.ts` to `<package>/tests/` mirroring `src/`, fixtures in `tests/fixtures/`; `tsconfig.test.json` + `vitest --dir tests` everywhere; `apps/web` test no longer compiled into `dist/` · `docs/CONVENTIONS.md §Tests`
- 2026-11-28 · claude-code · Convention (owner's rule): one branch per task `agent/<what-it-does>`, never roadmap ids in branch names · `AGENTS.md §4 Git`
- 2026-11-28 · claude-code · M0-05 `packages/db` (branch `agent/db-drizzle-schema`): Drizzle schemas for all 16 tables in SQLite + Postgres, drizzle-kit migrations for both, `openDatabase`/`openSqlite`/`openPostgres` (WAL, FKs, migrate on open); 53 tests incl. spec contract, dialect parity, migration drift, every-table inserts on SQLite and PGlite; 100% lines; mapping/keys/indexes clarified in workflow-schema §6 · `packages/db/src`
- 2026-11-28 · claude-code · M0-06 CI: green on GitHub for `edc35bb` (run 46144078137): TS on ubuntu/macos/windows × Node 22 (lint, typecheck, test, depcruise), Python worker, Docker Compose. CI now also runs on pushes to `agent/**` branches · `.github/workflows/ci.yml`
- 2026-11-28 · claude-code · M0-07 (branch `agent/docs-site-and-community-files`): docs site `apps/docs` (Astro Starlight, en default + vi/ja, 5 pages each: home, Docker, develop, concepts, contributing; built in CI), `CONTRIBUTING.md` (branch/merge rules, Conventional Commits, DCO sign-off per ADR-0002), `CODE_OF_CONDUCT.md` (Contributor Covenant 2.1, private contact via GitHub), `SECURITY.md` (GitHub Security Advisories, 72 h) · `apps/docs`, repo root
- 2026-11-28 · claude-code · M0-08 spike for ADR-0006: the same 5-node workflow (ForEach + Human review + Save) on a minimal own engine and on Mastra 1.86 workflows; one scenario test passed on both (SIGKILL mid-ForEach then per-item resume, review, cache hit, event `seq`, typed ports); lines of glue, speed, cold start, footprint and licenses written into ADR-0006. Spike code stayed on a throw-away branch, not merged (owner's request) · `docs/adr/0006-engine-own-vs-mastra.md`
- 2026-11-28 · dunkeyyfong · ADR-0006 Accepted: option 1, own engine, no Mastra code anywhere in the product (hybrid rejected); specs, PLAN and AGENTS files updated · `docs/adr/0006-engine-own-vs-mastra.md`
- 2026-11-28 · dunkeyyfong · M0 exit gate met and ticked: CI green on ubuntu/macos/windows (run 46157107989), schema + expr 99% line coverage, ADR-0002 + ADR-0006 Accepted · `docs/ROADMAP.md`
- 2026-11-28 · dunkeyyfong + claude-code · ADR-0010 Accepted: For each / Loop bodies are child nodes with `parentId`; container types declare `body: { inputs, outputs }`; new code `GRAPH_INVALID` (vi/en/ja); workflow-schema §2–3/§7, plugin-sdk §1, node-catalog updated · `docs/adr/0010-container-bodies-parent-id.md`
- 2026-11-28 · claude-code · M1-01 engine compiler (branch `agent/engine-compiler`): `compileWorkflow(doc, registry, opts)` → `ExecutionPlan` (per-scope Kahn order, nested sub-plans, resources) or every `CompileError` (schema, node types, config, graph + container scopes, ports with converter hints, required inputs, expressions + ancestry); `NodeRegistry` interface for the SDK; 34 tests incl. fast-check random DAGs, 100% lines; execution-engine §1 details clarified · `packages/engine/src`
- 2026-11-29 · claude-code · M1-02 engine scheduler (branch `agent/engine-scheduler`): `createEngine` with `start` (compile + input checks), `drain`/`runWorker`, `events` (replay + live), `cancel`; sequential execution with node run states, branch skipping and Merge, disabled nodes, run-time port checks, config rendering, per-node timeout and cancel (signal races the node), crash resume from checkpoints via expired leases; SQLite `JobQueue` and `RunStore`; `RunEvent` and `matchesPortType` in schema; `run_events` table with migrations for both dialects; new code `INPUT_INVALID` (vi/en/ja); 71 engine tests incl. random-DAG property, 99% lines · `packages/engine/src`
- 2026-11-29 · claude-code · M1-03 (branch `agent/engine-rerun-cache-pins`): `rerunFrom(run, node, { overrides, version })` copies the results of nodes that are not downstream (as `cached`/`skipped`), overrides replace upstream outputs (owner's choice), drafts can be re-run; node output cache (`CacheStore` on `cache`, spec key with sorted input hashes, `node_runs.input_hash`, side-effect / `cache:false` / non-cacheable nodes always run); pins via the new column `runs.use_pins` (Studio runs by default, API with `usePins`); run finish and `run.finished` in one transaction; 84 engine tests incl. rerun property, 99% lines · `packages/engine/src`
- 2026-11-29 · claude-code · M1-04 (branch `agent/engine-retry-fallback`): retry per `RetryPolicy` (node → defaults → schema defaults) on retryable errors whose class is in `on`; backoff fixed / exponential full jitter capped at 60 s, `details.retryAfterMs` honoured, cancel stops the wait; provider fallback chain via the new `ctx.model` (each model has its own retries, non-retryable provider errors move on at once), one `node_runs` row per attempt with `provider_used`, `willRetry` on `node.failed`; fallback results are not cached; fixed a resume bug (a crash mid-node re-used attempt 1 → unique-key error); `events()` no longer misses `run.finished` when a run ends between reads; 103 engine tests incl. retry-count property, 99% lines · `packages/engine/src/run`
- 2026-11-29 · claude-code · M1-05 (branch `agent/providers-openai-compatible`): provider contract in `packages/schema` (`ModelProvider`, `ProviderEvent`, `ChatMessage`, `ModelProviderResolver`); `packages/providers` with one fetch adapter for every OpenAI-compatible endpoint (streaming, tool calls, usage/cost, structured-output request, image parts, spec error table incl. retry-after, key masking, model listing with conservative capabilities, health check), fake provider, gateway/local presets as data, registry; engine `ctx.llm` (`stream` / `generate`) on `ctx.model` with the retry/fallback chain; 37 provider tests on recorded fixtures (msw), 111 engine tests · `packages/providers/src`
- 2026-11-29 · claude-code · M1-06 (branch `agent/providers-anthropic-gemini`): native Anthropic Messages API and Gemini `streamGenerateContent` adapters on a shared HTTP client / error table (refactor first, OpenAI-compatible tests unchanged); message mapping (merged turns, tool use / results, Gemini function-response names, generated call ids, images / audio inline), Gemini native JSON schema output, Anthropic 529 / credit-balance and Gemini invalid-key / RESOURCE_EXHAUSTED rate-vs-quota / retryDelay rules, safety stops as a warning; 63 provider tests on recorded fixtures · `packages/providers/src/adapters`
- 2026-11-29 · claude-code · M1-07 (branch `agent/structured-output-repair`): `ctx.llm.generateObject` — native JSON-schema output when the model has `jsonSchema`, else a schema instruction + parse (whole text, ```json fence or outermost braces); Ajv 2020-12 validation; up to 2 repairs with the validation errors sent back; then `PROVIDER_INVALID_OUTPUT`, which moves to the fallback model; usage summed; 129 engine tests · `packages/engine/src/structured-output.ts`
