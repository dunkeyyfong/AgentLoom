# ADR-0006: Build our own engine or build on Mastra core

- Status: **Accepted** (2026-11-28, after spike M0-08)
- Date: 2026-11-28
- Deciders: Phong
- Related: docs/specs/execution-engine.md, docs/specs/code-sdk.md, ROADMAP M0-08

## Context

AgentLoom wants Mastra-like ergonomics for developers (code-first agents/workflows, server, client SDK) while being visual-first for beginners, with CLI-agent providers and media nodes. Mastra is an open-source TypeScript framework (agents, workflows with suspend/resume, memory, evals, Studio, server, client SDK); licensing is open core (Apache-2.0 + enterprise license for some features).

## Options

1. **Own engine** (`packages/engine`) implementing `specs/execution-engine.md`; `@agentloom/core` is our own builder API inspired by Mastra.
   - Pros: full control over JSON-first visual model, checkpoint/cache semantics, slots, media long jobs; no external roadmap dependency.
   - Cons: more work (memory, evals, suspend/resume all ours).
2. **Build on Mastra core**: compile visual workflow JSON into Mastra workflows; reuse Mastra agents/memory/evals; our server wraps Mastra server.
   - Pros: agents, memory, evals, suspend/resume ready.
   - Cons: must map our port types, cache keys, slots, resume-from-any-node onto Mastra's model; duplicate Studio concepts; license boundary of enterprise features; upgrade coupling.
3. **Hybrid**: own engine for workflows; optionally use selected Mastra packages (e.g. memory) behind our interfaces.

## Spike protocol (M0-08, max 3 days)

Implement the same workflow on option 1 (minimal) and option 2:
`Input → ForEach(3 items){ Ask AI } → Human review → Save file`, with: resume after killing the process mid-ForEach, cache hit on re-run, per-node event stream, typed ports.
Record: lines of glue code, gaps vs `specs/execution-engine.md`, performance, license notes.

## Spike results (M0-08, 2026-11-28)

The spike code ran on a throw-away branch and was not merged (owner's request); only these results are kept. Versions: `@mastra/core` 1.86.0, `@mastra/libsql` 1.32.0, Node 22.23, Linux x64. The model is a deterministic fake (no network). The same test file runs both options. **All 6 protocol checks pass on both.**

| Check (protocol)                        | Option 1: own minimal engine                                  | Option 2: Mastra workflows                                                                                                                                                                                                                                                              |
| --------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kill (SIGKILL) mid-ForEach, then resume | ✅ continues at item 3; items 1–2 not re-asked                | ✅ `run.restart()` continues at item 3 (foreach results are stored per item). A new process must first **wait out Mastra's run-ownership lease (~15 s, a constant, not configurable)**; otherwise it fails with `WORKFLOW_RESTART_RUN_OWNED`. The glue retries until the lease expires. |
| Human review                            | ✅ `waiting_human` → resume with data                         | ✅ native `suspend()` / `run.resume({ step, resumeData })` with a Zod `resumeSchema`; status `suspended` is mapped to `waiting_human`                                                                                                                                                   |
| Cache hit on re-run                     | ✅ 3 × `node.cached`, 0 model calls                           | ✅ the same, but **all glue**: Mastra has no step cache, so the glue adds its own table and the shared `cacheKey`                                                                                                                                                                       |
| Per-node event stream                   | ✅ `RunEvent` with gap-free `seq`, stored for replay          | ✅ the same, but **all glue**. Mastra's `watch`/`stream` events have no `seq`, are not stored for replay, and have no `cached` event. The glue writes our own event log from inside the steps.                                                                                          |
| Typed ports                             | ✅ `PORT_TYPE_MISMATCH` at compile (`checkPortCompatibility`) | ✅ the same check, done by **our** compiler. Mastra only validates Zod schemas at run time, so the glue needs a `PortType → Zod` mapping too.                                                                                                                                           |

**Lines of code** (code lines only, no blanks or comments):

- **Needed by both options: 201 lines.** Compiling our JSON (schema, node types, ports, cycles, ForEach bodies, topological order), node logic, cache key and the fake model.
- **Option 1 engine: 239 lines.** Scheduler 142 + SQLite store 97.
- **Option 2 glue: 264 lines.** Plan → Mastra builder 248 + port→Zod 16.

The glue is _not_ smaller than the minimal engine at this scope.

**Performance.** ForEach over N items, fake model at 0 ms, start → `waiting_human`, one engine per process:

| Measure                                   | Own engine                    | Mastra + glue                             | Bare Mastra foreach, no glue (control) |
| ----------------------------------------- | ----------------------------- | ----------------------------------------- | -------------------------------------- |
| N=200 run                                 | 151 ms (0.76 ms/item)         | 649 ms (3.3 ms/item)                      | 324 ms (1.6 ms/item)                   |
| N=1000 run                                | 770 ms (0.77 ms/item)         | 5.7 s (5.7 ms/item)                       | 2.2 s (2.2 ms/item)                    |
| N=1000 cached re-run                      | 452 ms                        | 5.4 s                                     | —                                      |
| Cold CLI process to `waiting_human` (tsx) | 0.4–0.5 s                     | 3.9 s                                     | —                                      |
| Process RSS after N=1000                  | 134 MB                        | 782 MB                                    | —                                      |
| Import time / RSS of the library          | better-sqlite3: 18 ms / 52 MB | `@mastra/core/workflows`: 843 ms / 159 MB | —                                      |

How to read these numbers:

- Mastra's cost per item grows with N (1.6 → 2.2 ms per item even without glue). Each item rewrites part of the stored run state.
- The own engine is minimal. It has no lease, retry, parallel mode or slots, so its numbers are a floor, not a final figure.
- With real models (seconds per call), engine overhead only matters for large ForEach lists (subtitle segments: 500–2,000 items) and for cold start (`npx agentloom`, `agentloom run`).

**Gaps against `specs/execution-engine.md` found while mapping to Mastra:**

1. **Our JSON graph is not Mastra's model.** Mastra is a code-first chain (`.then/.foreach/.branch/.parallel`). Edges between arbitrary ports do not exist there, so every step rebuilds its inputs from `getStepResult()` of its ancestors. Our compiler (§1) is needed in both options.
2. **ForEach** (§9):
   - Mastra's `.foreach` iterates over the previous step's output, so the glue adds a `.map` step to feed the list port.
   - There is no hook when a foreach finishes, so a second `.map` step emits the ForEach node's `node.succeeded`.
   - A body with more than one node would need a nested workflow (not tested).
   - Per-item checkpointing works natively.
3. **Two sources of truth.** Mastra keeps its own run snapshots in its own LibSQL tables. Studio, `/api/v1/runs` and `rerunFrom` read `runs` and `node_runs` from `packages/db`, so the glue would have to mirror every step into our tables. Mastra also brings a second SQLite driver (libsql) next to better-sqlite3.
4. **Lease.** Spec §11 uses a 60 s lease. Mastra's lease is fixed, and the queue (`JobQueue`, slots §6) is still ours either way. The own engine still has to implement leases (not in the spike).
5. **Not covered by Mastra and not tested:**
   - `rerunFrom` with overrides (Mastra's `timeTravel` may fit; untested);
   - our `ErrorClass` retry with jitter and provider fallback (§5);
   - resource slots (§6);
   - CLI process-group kill (§7);
   - budget pause (§12);
   - pins (§4).
6. **What Mastra gives that we would otherwise write:**
   - suspend/resume with a schema;
   - durable snapshots, per-item foreach state and a crash-restart sweep;
   - nested workflows;
   - `timeTravel`;
   - (outside this spike) agents, memory, evals and the observability integrations.

**License and dependencies.**

- `@mastra/core` and `@mastra/libsql` are Apache-2.0. The exception is every `ee/` directory (in core: `auth/ee`, `agent-builder/ee`), which is under the Mastra Enterprise License. The workflows and storage code used here are outside `ee/`.
- Installing `@mastra/core` + `@mastra/libsql` adds 112 MB of `node_modules` (core alone 47 MB). Every installed package has an OSI-approved license: MIT 128, Apache-2.0 15, ISC 7, BSD-2/BSD-3 4 (one is `AFL-2.1 OR BSD-3-Clause`), BlueOak-1.0.0 2.
- Our app image is ~276 MB today.
- Upgrade pace: 1.0.0 shipped 2026-01-20. There have been 210 stable releases in total, 23 in the last 90 days and 6 in the last 30.

**Agent's recommendation before the decision:** Option 3, hybrid. Own engine for workflows (option 1); keep the door open to use selected Mastra packages (e.g. memory, evals) behind our interfaces in M5. The reasons:

- Our compiler, cache, event log, port types and DB tables are needed either way.
- The glue is already bigger than a minimal engine.
- Mastra adds a second store, a fixed lease, ~3.5 s cold start and ~110 MB of dependencies.

What option 1 costs us is writing suspend/resume, durable per-item state and crash recovery ourselves. The spike shows that core in ~240 lines, but leases, retry, slots, parallel mode and `rerunFrom` are still to do (M1).

## Decision

**Option 1: own engine, and no Mastra code anywhere in the product** (Phong, 2026-11-28). The owner rejected the hybrid option 3: no Mastra package is used, now or later (not memory, not evals). Mastra stays a design reference only.

## Consequences

- `packages/engine` implements `specs/execution-engine.md` in full, written by us:
  - compiler, scheduler, checkpoints (per ForEach item);
  - suspend/resume for human review;
  - crash recovery via the `JobQueue` lease (§11);
  - cache, retry/fallback, slots;
  - `rerunFrom`, cancellation, budget.
- `@agentloom/core` (`specs/code-sdk.md`) is our own builder API. Its Mastra-like ergonomics are written by us on top of `packages/engine`. Agents, memory and evals are ours too (M5).
- No `@mastra/*` dependency may be added to `apps/` or `packages/`. dependency-cruiser enforces this.
- One store: run state lives only in `packages/db` (`runs`, `node_runs`, …).
