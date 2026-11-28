# AGENTS.md — packages/sdk (`@agentloom/sdk`)

Read first: `docs/specs/plugin-sdk.md` (whole), ADR-0008, `docs/specs/security.md §6`.

## Scope

`defineNode`, `defineProvider`, `NodeContext` types re-exported from engine contracts, registration validation, `@agentloom/sdk/testing` helpers, `create-agentloom-plugin` scaffold template.

## Rules

- Permissive license (MIT/Apache) regardless of core license.
- Keep the surface small and stable; everything public is documented with TSDoc and an example.
- Validation errors at registration must be human-readable (plugin authors are often beginners too).
- Core nodes in `nodes-*` must use only this public API — if a core node needs something private, extend the SDK properly.
