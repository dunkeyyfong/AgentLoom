# AGENTS.md — packages/mcp

Read first: `docs/specs/mcp.md` (whole), ADR-0005, `docs/specs/security.md §2, §4`.

## Scope

- **Hub (client):** server registry, stdio lifecycle, Streamable HTTP (2026-07-28 with 2025-11-25 fallback), tool discovery cache (`ttlMs`), `.mcp.json` import, presets, per-node facade with allowlist + approval policy, audit logging, OTel `_meta` propagation.
- **Server:** expose published workflows as `run_<slug>` + `list_workflows`, `get_run`, `cancel_run`; HTTP route factory (mounted by `apps/server` at `/mcp`) and stdio entry (`agentloom mcp`).

## Rules

- Use `@modelcontextprotocol/sdk`; do not hand-roll JSON-RPC unless the SDK lacks a feature (then ADR).
- No protocol sessions for state; use explicit handles (`run_id`).
- Validate `Origin` on HTTP; require bearer with `mcp` scope when non-loopback.
- Tool args/results are untrusted input: validate against schema, cap size (default 1 MB per result), redact secrets in logs.
- Approval decisions come from the engine/UI; the hub never auto-approves side-effect tools on its own.

## Tests

Fake stdio + HTTP servers for both protocol versions; discovery cache expiry; approval ask → approve/deny; crash restart limits; Origin rejection; server tools end-to-end with a fake engine.
