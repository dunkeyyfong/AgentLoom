# ADR-0001: Local-first, TypeScript monorepo, Python only for media

- Status: Accepted
- Date: 2026-11-28
- Deciders: Phong
- Related: docs/PLAN.md §5, docs/ARCHITECTURE.md

## Context

CLI agents (Claude Code, Codex, Antigravity CLI) are local processes that use local login sessions; the engine must spawn them on the user's machine. Beginners need zero-config install. The media ecosystem (ASR, TTS, separation) is Python.

## Options

1. Cloud/serverless core (Workers/Lambda) — cannot spawn local CLIs; rejected.
2. Python everywhere — weaker web/editor ecosystem, two UIs stacks.
3. **TypeScript monorepo (web + server + engine) + optional Python media worker.**

## Decision

Option 3. One Node.js server (Hono) runs locally by default on 127.0.0.1:4777 with SQLite; React Studio; Python worker only when local media engines are installed.

## Consequences

- No mandatory Redis/Postgres/Python for beginners.
- Headless/server mode is an extension (Postgres, Redis, S3 adapters), not the default.
- Tunnels (e.g. Cloudflare Tunnel) are the documented way to expose webhooks.
