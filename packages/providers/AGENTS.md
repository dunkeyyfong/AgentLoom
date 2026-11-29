# AGENTS.md — packages/providers

Read first: `docs/specs/providers.md` (whole), `docs/specs/security.md §1`.

## Scope

`ModelProvider` interface, provider registry, adapters: `openai-compatible` (OpenRouter, 9Router, LiteLLM, Ollama, LM Studio, vLLM, custom), `anthropic`, `gemini`, `fake`. Model discovery + caching, capability tables, pricing, image generation (OpenRouter Image API, OpenAI, Gemini), local endpoint auto-detection.

## Rules

- One folder per adapter, `src/adapters/<id>/` (owner's rule, 2026-11-29):
  - `provider.ts` holds the `create…Provider` factory;
  - `map.ts` maps requests and turns upstream payloads into `ProviderEvent`s (with their Zod schemas);
  - an adapter's own error rules go in `errors.ts` (e.g. `gemini/errors.ts`);
  - one OpenAI-compatible adapter serves OpenAI, OpenRouter, Ollama and the other gateways, so there is no `openai/` folder.
- Shared code lives at `src/` level: `http-client.ts`, `http-errors.ts` (the spec error table), `sse.ts`, `read-file.ts`. Adapters never import from each other.
- Validate every upstream payload with Zod; map HTTP status → error codes exactly as the spec table says.
- Never log request bodies containing secrets or full prompts at `info`; `debug` only, with masking.
- Gateways are generic: do **not** add 9Router-specific hacks. A preset is just `{ id: "9router", baseUrl: "http://localhost:20128/v1" }`.
- Do not bundle provider SDKs that pull large deps if a `fetch` adapter is enough; justify additions.
- Capabilities must be conservative: unknown → `false`.
- CLI agents live in `packages/cli-agents`, not here.

## Tests

Tests mirror `src/`: `tests/adapters/<id>/provider.test.ts` with that adapter's recorded fixtures in `tests/adapters/<id>/fixtures/`. msw-recorded fixtures per adapter: text stream, tool call, structured output, image output, 401, 429 (retry-after), 402/insufficient credits, 5xx, malformed chunk. No live calls unless `AGENTLOOM_LIVE=1`.
