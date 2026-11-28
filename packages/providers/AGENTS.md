# AGENTS.md — packages/providers

Read first: `docs/specs/providers.md` (whole), `docs/specs/security.md §1`.

## Scope

`ModelProvider` interface, provider registry, adapters: `openai-compatible` (OpenRouter, 9Router, LiteLLM, Ollama, LM Studio, vLLM, custom), `anthropic`, `gemini`, `fake`. Model discovery + caching, capability tables, pricing, image generation (OpenRouter Image API, OpenAI, Gemini), local endpoint auto-detection.

## Rules

- One file per adapter (`src/adapters/<id>.ts`) + one mapping file for upstream → `ProviderEvent`.
- Validate every upstream payload with Zod; map HTTP status → error codes exactly as the spec table says.
- Never log request bodies containing secrets or full prompts at `info`; `debug` only, with masking.
- Gateways are generic: do **not** add 9Router-specific hacks. A preset is just `{ id: "9router", baseUrl: "http://localhost:20128/v1" }`.
- Do not bundle provider SDKs that pull large deps if a `fetch` adapter is enough; justify additions.
- Capabilities must be conservative: unknown → `false`.
- CLI agents live in `packages/cli-agents`, not here.

## Tests

msw-recorded fixtures per adapter: text stream, tool call, structured output, image output, 401, 429 (retry-after), 402/insufficient credits, 5xx, malformed chunk. No live calls unless `AGENTLOOM_LIVE=1`.
