# ADR-0003: SQLite as default database and job queue

- Status: Accepted
- Date: 2026-11-28
- Deciders: Phong
- Related: docs/specs/workflow-schema.md §Tables, docs/specs/execution-engine.md §Queue

## Context

Beginners must not install Redis or Postgres. Businesses running headless need horizontal scale.

## Decision

- Default: SQLite (better-sqlite3, WAL mode) via Drizzle; job queue = `jobs` table with `locked_by`, `run_after`, lease timeout.
- Optional adapters selected by env: `AGENTLOOM_DB_URL=postgres://…` (Drizzle Postgres dialect), `AGENTLOOM_REDIS_URL` (BullMQ queue).
- The engine depends on a `JobQueue` interface, never on SQLite or BullMQ directly.

## Consequences

- One Drizzle schema must work on both dialects; avoid dialect-specific SQL outside `packages/db/src/dialect/*`.
- SQLite mode is single-process; headless scale requires Postgres + Redis.
