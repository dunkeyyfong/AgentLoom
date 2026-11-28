# AGENTS.md — packages/core (`@agentloom/core`)

Read first: `docs/specs/code-sdk.md` (whole), ADR-0007, ADR-0006 (Accepted: our own code, no `@mastra/*` dependency), `docs/specs/public-api.md §1`.

## Scope

Code-first SDK: `defineWorkflow` builder (`.then/.forEach/.branch/.parallel/.output/.commit`, `toJSON()`), `step()`, `defineAgent`, `defineEval`, `AgentLoom` instance (`workflows.*.start/run`, `runs.events`, `agents.*.generate/stream`, `serve()`, `honoApp()`), agent memory/RAG/guardrails runtime, JSON → TS exporter.

## Rules

- The builder MUST compile to the exact `Workflow` schema; no code-only features in the JSON except `inline.*` node types for `step()`.
- Public API is a product surface: no breaking changes after v1.0 without ADR; mark experimental APIs with `/** @experimental */`.
- Must work embedded in Node, Bun, Hono, Express, Next.js route handlers (no global singletons, no process-wide side effects on import).
- Agent memory storage goes through `packages/db` tables (`agents`, `threads`, `messages`, `embeddings`).
- Milestone: M5. Do not start before M4 exit gate unless the human asks.

## Tests

Builder → JSON snapshots; export round-trip (`toJSON(export(json))`); agent memory assembly order; embedded usage example compiled in CI (`examples/embedded-hono`).
