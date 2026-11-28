# AGENTS.md — packages/engine

Read first: `docs/specs/execution-engine.md` (whole), `docs/specs/workflow-schema.md §2–4`, ADR-0003, **ADR-0006 (Proposed — check status before writing scheduler code)**.

## Scope

Compiler (validation, cycles, port types, expression refs, execution plan), scheduler (sequential + parallel), `JobQueue` interface + SQLite implementation, checkpoint/resume/rerunFrom, cache, pins, retry/backoff, provider fallback, structured-output repair, resource slots, cancellation, human review suspension, ForEach/Loop sub-graphs, budget, `RunEvent` stream with `seq`.

## Rules

- The engine is the only place that knows execution order. It must not import `apps/*`, `packages/web`, or concrete providers — it receives a `ProviderRegistry`, `McpHub`, `WorkerClient`, `NodeRegistry`, `JobQueue`, `Storage` via constructor (dependency injection).
- Persist checkpoint **before** emitting `node.succeeded`.
- Deterministic plan order: topo, tie-break canvas x → y → id.
- Never swallow errors: classify into `AgentLoomError` with `retryable` and `ErrorClass`.
- All time/sleep/random via injected `Clock`/`Random` so tests are deterministic.
- Keep the engine free of UI wording; UI maps codes to text.

## Tests (must exist before a task is done)

- Compiler: every error code path in §1 of the spec.
- Scheduler: sequential order, branch skipping, merge, cancel mid-node, timeout.
- Resume: kill (simulated) after node k → `rerunFrom` executes only downstream; ForEach resumes per item.
- Cache: hit/miss rules incl. side-effect nodes never cached.
- Retry/fallback with fake providers and fake clock.
- Property test: random DAGs compile and execute every node exactly once.
