# ADR-0007: Three doors on one engine (Studio, code SDK, public API)

- Status: Accepted
- Date: 2026-11-28
- Deciders: Phong
- Related: docs/specs/public-api.md, docs/specs/code-sdk.md

## Context

Beginners need a visual editor; developers want code (Mastra-like); businesses need to embed workflows and agents in their own apps and chatbots.

## Decision

- One execution engine and one workflow schema. Studio JSON and `@agentloom/core` code compile to the same execution plan.
- Public REST API `/api/v1` described by OpenAPI 3.1 generated from Zod; SDKs generated from it.
- An OpenAI-compatible `/v1/chat/completions` endpoint maps `model: "agent:<id>"` and `model: "workflow:<id>"`.
- Only **published** workflow/agent versions are callable from API and MCP.
- v1.0: code workflows are read-only on the canvas; JSON → TS export is one-way.

## Consequences

- API is a product surface: breaking changes require `/api/v2` or deprecation window.
- Studio uses an internal API that may evolve faster, but shares DTOs with `/api/v1` where possible.
