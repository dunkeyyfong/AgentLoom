# AGENTS.md — apps/server

Read first: `docs/specs/public-api.md` (whole), `docs/specs/mcp.md §3`, `docs/specs/security.md §2`, `docs/ARCHITECTURE.md §3, §5`.

## Scope

Hono app wiring: internal Studio API (session cookie), WebSocket run events, public `/api/v1` (OpenAPI via `@hono/zod-openapi`, docs `/docs/api`), `/v1/chat/completions` + `/v1/models`, `/mcp` (mount from `packages/mcp`), webhooks in (`/hooks/...`) and out (HMAC), auth (Studio login when `AGENTLOOM_AUTH=on`, API keys sk/pk with scopes, rate limits, budgets), static Studio assets, headless mode.

## Rules

- Thin routes: validate (Zod) → call engine/services → map errors to `{ error: { code, message, hint, requestId } }`.
- Every public route has an OpenAPI definition; the `openapi.json` snapshot test must pass (no removals without ADR).
- Refuse to start on non-loopback host without auth; refuse headless without master key.
- SSE: send `id: <seq>`; support `Last-Event-ID`.
- Request ids on every response (`X-Request-Id`), structured access logs without secrets.
- Do not put business logic here; it belongs in packages.

## Tests

Route tests with in-memory engine + fake providers; auth/scope matrix; rate limit; Origin check on `/mcp`; OpenAI-compatible endpoint against the official `openai` npm client (base URL pointed at test server).
