# ADR-0006: Build our own engine or build on Mastra core

- Status: **Proposed** (blocked on spike M0-08, then human decision)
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

## Decision

_(pending spike results)_

## Consequences

Until accepted, agents implement only engine-agnostic packages (`schema`, `expr`, `db`, `providers`, `cli-agents`, `mcp`) and must not hard-wire either option.
