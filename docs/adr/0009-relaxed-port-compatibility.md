# ADR-0009: Relaxed port compatibility (`any` sources, element-wise lists)

- Status: Accepted
- Date: 2026-11-28
- Deciders: Phong
- Related: docs/specs/workflow-schema.md §3, docs/specs/execution-engine.md §1, ROADMAP M0-03 / M1-01

## Context

The original rules in `workflow-schema.md §3` were strict. An `any` **source** could not feed a typed target, so `logic.if@1` / `logic.loop_until@1` (whose outputs are `any`) could not connect to a `text` input. Lists were not element-wise either: `list<image>` → `list<file>` was rejected even though `image` → `file` is allowed. A beginner hits both cases in their first workflows and gets no useful explanation.

## Options

1. **Keep strict rules.** Every mismatch is caught on the canvas. But pass-through logic nodes need per-type variants or converters, which is confusing in Simple mode.
2. **Relax `any` sources and make list rules element-wise.** Edges from `any` are accepted at compile time and checked against the actual value at run time. Some mismatches surface only when the workflow runs.

## Decision

Option 2. `any` → anything is allowed, with a runtime check that fails the target node with `PORT_TYPE_MISMATCH`. List compatibility follows item compatibility (`list<A>` → `list<B>` iff `A` → `B`), and auto-wrap generalizes to `A` → `list<B>` iff `A` → `B`. A list still never feeds a single-value port other than `any`.

## Consequences

- `checkPortCompatibility()` returns `{ ok, wrap, runtimeCheck }`. The engine (M1-01) must run the value check for `runtimeCheck` edges.
- Studio can draw `runtimeCheck` edges differently, for example dashed, in Advanced mode.
- A mismatch from an `any` source now appears at run time rather than when the edge is drawn. The error message names the edge and the expected and actual types.
