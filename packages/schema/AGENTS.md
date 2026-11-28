# AGENTS.md — packages/schema

Read first: `docs/specs/workflow-schema.md` (whole), `docs/specs/execution-engine.md §14` (error codes), ADR-0008.

## Scope

Zod schemas and TS types shared by every package: `Workflow`, `NodeInstance`, `Edge`, `PortType`, `FileRef`, `SubtitleSegment`, `NodeDefinition` metadata, `RunEvent`, API DTOs, `AgentLoomError` + `ErrorCode` enum, schema migrations.

## Rules

- Only runtime dependency: `zod`. No Node-only APIs (must run in browser too).
- Every schema exports both the Zod object and `type X = z.infer<typeof X>`.
- Adding a field = update spec + schema + `src/migrations/` if `schemaVersion` changes + tests. Never remove a field in 1.x.
- Error codes: add to enum, add `en/vi/ja` strings in `apps/web/src/i18n/*/errors.json`, document in the engine spec.
- `toJsonSchema()` helpers must produce JSON Schema 2020-12 usable by the Studio form generator and OpenAPI.

## Tests

Tests in `tests/` (see `docs/CONVENTIONS.md §Tests`). Valid/invalid fixtures in `tests/fixtures/workflows/`; round-trip parse → serialize; every example JSON in `docs/specs/*.md` must parse (test extracts them).
