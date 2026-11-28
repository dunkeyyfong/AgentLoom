# Spec: Public API

Owner: `apps/server` (routes), `packages/schema` (DTOs), `packages/client` (generated), `packages/react`. Governing decision: ADR-0007.

## 1. Principles

- REST under `/api/v1`, JSON, OpenAPI 3.1 generated from Zod via `@hono/zod-openapi`; interactive docs at `/docs/api`; raw spec at `/api/v1/openapi.json`.
- Only **published** workflow/agent versions are callable. `version` param: integer or `latest` (default).
- Streaming via **SSE** (`text/event-stream`), events = `RunEvent` (`execution-engine.md §10`).
- Errors: `{ "error": { "code": "API_SCOPE_DENIED", "message": "...", "hint": "...", "requestId": "..." } }` with proper HTTP status.
- Idempotency: `Idempotency-Key` header on POST run/generate endpoints (24 h).
- Pagination: cursor (`?cursor=&limit=`, max 100).

## 2. Auth

- `Authorization: Bearer sk_live_…` (server keys) or `pk_live_…` (publishable).
- Keys stored hashed (sha256 + prefix for lookup). Shown once on creation.
- `sk_` scopes: `workflows:read`, `workflow:run:<id|*>`, `runs:read`, `runs:write` (resume/cancel), `files:write`, `files:read`, `agent:chat:<id|*>`, `threads:read`, `threads:write`, `mcp`.
- `pk_`: exactly one `agent:chat:<id>`; requires `allowedOrigins`; rate-limited per IP + per key; cannot read other threads (thread ids are signed tokens bound to the key + end-user id).
- Loopback requests from Studio use a session cookie, not API keys.

## 3. Endpoints

| Method & path                            | Scope                      | Description                                                                                                                                                         |
| ---------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/health`                     | none                       | `{ ok: true, version }` for Docker healthchecks and uptime monitors. No auth, no secrets.                                                                           |
| `GET /api/v1/workflows`                  | workflows:read             | List published workflows (slug, name, description, inputs schema, versions)                                                                                         |
| `GET /api/v1/workflows/{id}`             | workflows:read             | Detail incl. input/output JSON Schema                                                                                                                               |
| `POST /api/v1/workflows/{id}/runs`       | workflow:run               | Body `{ inputs, version?, wait?: boolean (≤60 s), callbackUrl?, metadata? }` → `202 { runId, status }` or `200 { runId, status, outputs }` when `wait` and finished |
| `GET /api/v1/runs/{runId}`               | runs:read                  | Status, outputs, error, usage, artifacts (signed URLs)                                                                                                              |
| `GET /api/v1/runs/{runId}/events`        | runs:read                  | SSE stream; `Last-Event-ID` = `seq` for resume                                                                                                                      |
| `POST /api/v1/runs/{runId}/resume`       | runs:write                 | `{ nodeId, decision, data }` for Human review                                                                                                                       |
| `POST /api/v1/runs/{runId}/cancel`       | runs:write                 | Cancel                                                                                                                                                              |
| `POST /api/v1/files`                     | files:write                | multipart upload → `{ fileId, mime, bytes }`; use `{ "$file": "<fileId>" }` in inputs                                                                               |
| `GET /api/v1/files/{fileId}`             | files:read                 | Download (or 302 to signed S3 URL)                                                                                                                                  |
| `GET /api/v1/agents` · `/agents/{id}`    | agent:chat                 | List / detail                                                                                                                                                       |
| `POST /api/v1/agents/{id}/generate`      | agent:chat                 | `{ messages, threadId?, resourceId?, outputSchema? }` → `{ message, toolCalls, usage, threadId }`                                                                   |
| `POST /api/v1/agents/{id}/stream`        | agent:chat                 | Same body, SSE of `text-delta`, `tool-call`, `tool-result`, `usage`, `done`                                                                                         |
| `GET/POST /api/v1/threads`               | threads:*                  | List/create threads (`agentId`, `resourceId`)                                                                                                                       |
| `GET/POST /api/v1/threads/{id}/messages` | threads:*                  | History / append                                                                                                                                                    |
| `DELETE /api/v1/threads/{id}`            | threads:write              | Delete thread + memory                                                                                                                                              |
| `GET /api/v1/usage`                      | runs:read                  | Usage per key/day (runs, tokens, cost); `?format=csv`                                                                                                               |
| `POST /v1/chat/completions`              | agent:chat or workflow:run | OpenAI-compatible (see §4)                                                                                                                                          |
| `GET /v1/models`                         | any                        | Lists `agent:<id>` and `workflow:<id>` callable by this key                                                                                                         |

## 4. OpenAI-compatible endpoint

- Request: standard Chat Completions body. `model: "agent:<id>"` → agent turn (messages passed through; `user` field → `resourceId`; optional header `X-AgentLoom-Thread` → thread). `model: "workflow:<id>"` → the last user message is mapped to the workflow's first `text` input (or JSON parsed into inputs if the message is a JSON object); response content = output marked `primary` or JSON of outputs.
- `stream: true` → OpenAI-style SSE chunks; `[DONE]` terminator.
- Unsupported OpenAI params are ignored, never error.
- Purpose: any app/UI/library that speaks OpenAI (Open WebUI, LibreChat, Dify, n8n, OpenAI SDKs) can use AgentLoom agents by changing base URL.

## 5. Webhooks out

- `callbackUrl` on run start → POST on `run.finished` with `{ runId, status, outputs, error, usage }`.
- Headers: `X-AgentLoom-Signature: t=<unix>,v1=<hex hmac-sha256(secret, t + "." + body)>`, `X-AgentLoom-Event: run.finished`.
- Retries: 5 attempts, exponential (1 s → 16 s); delivery log in run detail.

## 6. Limits

- Per key: `rateLimit` (req/min, default 60), `budgetUsdPerDay` (default none), max concurrent runs (default 5).
- Exceeded → `429 API_RATE_LIMITED` with `Retry-After`; budget → `402 BUDGET_EXCEEDED`.

## 7. Client SDKs and embeds

| Package             | Contents                                                                                                                                                 |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@agentloom/client` | Generated from OpenAPI (types) + hand-written helpers: `workflows.run()`, `runs.stream()` (async iterator over SSE), `files.upload()`, `agents.stream()` |
| `agentloom` (PyPI)  | Same surface for Python                                                                                                                                  |
| `@agentloom/react`  | `<AgentChat agent="support-bot" apiKey="pk_…" />`, `useAgentChat()`, `useWorkflowRun()`; compatible with AI SDK UI / assistant-ui message shapes         |
| `widget.js`         | `<script src="https://<host>/widget.js" data-agent="support-bot" data-key="pk_…" data-lang="vi" defer></script>` floating chat bubble                    |
| Other languages     | Generated with openapi-generator (PHP, Java, Go, Dart/Flutter…) — documented, not maintained in-repo                                                     |

## 8. Versioning & compatibility

- Additive changes allowed in v1. Removing/renaming fields or changing semantics requires `/api/v2` and ≥ 6 months deprecation with `Deprecation`/`Sunset` headers.
- Contract tests snapshot `openapi.json`; a diff that removes anything fails CI unless an ADR is referenced.

## 9. Headless mode

`agentloom serve --headless`: API + `/mcp` + `/v1` only; no Studio assets; requires `AGENTLOOM_AUTH=on`. Recommended with Postgres, Redis, S3. Workflows containing `localOnly` nodes (CLI agents) are refused at publish time in headless mode unless `allowLocalOnly` is set, with a warning about subscription terms.
