# Spec: Provider layer

Owner package: `packages/providers` (api, gateway, local) + `packages/cli-agents` (cli, see `cli-agents.md`).

## 1. Kinds

| Kind      | Examples                                                                                              | User configures         | Adapter                                                             |
| --------- | ----------------------------------------------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------- |
| `api`     | Anthropic, OpenAI, Google Gemini, DeepSeek, Groq, xAI, Mistral                                        | API key                 | native `anthropic`, native `gemini`; others via `openai-compatible` |
| `gateway` | OpenRouter `https://openrouter.ai/api/v1`, 9Router `http://localhost:20128/v1`, LiteLLM, any base URL | base URL + key          | `openai-compatible`                                                 |
| `local`   | Ollama `http://localhost:11434/v1`, LM Studio `http://localhost:1234/v1`, vLLM, llama.cpp server      | nothing (auto-detected) | `openai-compatible` (+ Ollama extras: pull models)                  |
| `cli`     | Claude Code, Codex, Antigravity CLI, Gemini CLI (API-key users), OpenCode                             | nothing if logged in    | `packages/cli-agents`                                               |
| `fake`    | `fake:echo`, `fake:script`                                                                            | —                       | tests and E2E only                                                  |

A user's own fine-tuned or company model joins through `gateway` (any OpenAI-compatible endpoint) or a provider plugin (`plugin-sdk.md`).

## 2. Interface

```ts
interface ModelProvider {
  id: string; // "openrouter", "ollama", "claude-cli"
  kind: "api" | "gateway" | "local" | "cli" | "fake";
  displayName: I18nText;
  billing: "free" | "subscription" | "per_token" | "on_device"; // badge in model picker
  listModels(signal?: AbortSignal): Promise<ModelInfo[]>;
  capabilities(model: string): Capabilities;
  run(req: ProviderRequest, signal: AbortSignal): AsyncIterable<ProviderEvent>;
  healthCheck(signal?: AbortSignal): Promise<HealthResult>;
}

type Capabilities = {
  text: boolean;
  vision: boolean;
  tools: boolean;
  jsonSchema: boolean;
  imageOut: boolean;
  imageEdit: boolean;
  audioIn: boolean;
  audioOut: boolean;
  embeddings: boolean;
  contextTokens?: number;
  agentic?: boolean; // agentic = provider runs its own tool loop (CLI)
};

type ModelInfo = {
  id: string;
  name: string;
  caps: Capabilities;
  pricing?: { inPerMTok?: number; outPerMTok?: number; perImage?: number };
};

type ProviderRequest = {
  model: string;
  system?: string;
  messages: ChatMessage[]; // text + image FileRefs
  tools?: ToolSpec[]; // for API agent loop (engine supplies MCP tools)
  outputSchema?: JsonSchema;
  temperature?: number;
  maxTokens?: number;
  workspace?: string; // cli only
  mcpConfigPath?: string; // cli only
  allowedTools?: string[]; // cli only
  sessionId?: string; // cli resume
  image?: { size?: string; n?: number; aspectRatio?: string }; // image generation
};

type ProviderEvent =
  | { type: "text-delta"; text: string }
  | { type: "tool-call"; id: string; name: string; args: unknown }
  | { type: "tool-result"; id: string; result: unknown } // cli: tools executed by the CLI itself
  | { type: "file"; file: FileRef }
  | { type: "usage"; inTokens: number; outTokens: number; costUsd?: number }
  | { type: "log"; level: "info" | "warn"; message: string }
  | { type: "done"; output: unknown; sessionId?: string };
```

Rules:

- `run` MUST yield exactly one `done` on success, or throw an `AgentLoomError` (`PROVIDER_*`).
- Adapters MUST validate upstream responses with Zod; unknown fields ignored, missing required fields → `PROVIDER_INVALID_OUTPUT`.
- HTTP 401/403 → `PROVIDER_AUTH`; 429 → `PROVIDER_RATE_LIMIT` (parse `retry-after`); 402/insufficient credits → `PROVIDER_QUOTA`; 5xx → `PROVIDER_UNAVAILABLE`.

**Details (clarified in M1-05):**

- **Where the types live.** The types above are in `packages/schema` (`provider.ts`): `ProviderEvent`, `ChatMessage` and `ToolSpec` as Zod schemas, the rest type-only. The engine takes a `ModelProviderResolver` (`resolve(ref) → { provider, model }`) by injection. `packages/providers` builds one with `createProviderRegistry`.
- **Shapes:**
  - `ChatMessage = { role: "system" | "user" | "assistant" | "tool"; content: string | ({ type: "text"; text } | { type: "image"; file: FileRef })[]; toolCalls?: { id, name, args }[]; toolCallId? }`;
  - `ToolSpec = { name, description?, inputSchema }`;
  - `HealthResult = { ok, latencyMs?, error?: SerializedError }`.
- **Done and tool calls.** `done.output` is the full text for chat models. Tool calls are collected over the stream and emitted as `tool-call` events (args parsed from JSON) before `done`.
- **OpenAI-compatible adapter** (`createOpenAiCompatibleProvider`):
  - Calls `POST {baseUrl}/chat/completions` with `stream: true` and `stream_options.include_usage`.
  - Image parts are sent as base64 data URLs read from `FileRef.path`; `outputSchema` becomes `response_format: { type: "json_schema" }`.
  - A stream must end with `[DONE]` or a `finish_reason`.
  - `usage` events carry tokens, plus `costUsd` when the upstream returns `usage.cost` (OpenRouter).
- **Error mapping** (every error has `details: { providerId, status }`):

  | Upstream                                                                             | Code                      | Notes                                                            |
  | ------------------------------------------------------------------------------------ | ------------------------- | ---------------------------------------------------------------- |
  | 401, 403                                                                             | `PROVIDER_AUTH`           |                                                                  |
  | 402, or a message/code like `insufficient_quota` / insufficient credits (any status) | `PROVIDER_QUOTA`          |                                                                  |
  | 429                                                                                  | `PROVIDER_RATE_LIMIT`     | `details.retryAfterMs` from `Retry-After` (seconds or HTTP date) |
  | 408, 504                                                                             | `PROVIDER_TIMEOUT`        |                                                                  |
  | other 5xx, or an `error` object inside the stream                                    | `PROVIDER_UNAVAILABLE`    |                                                                  |
  | other 4xx                                                                            | `PROVIDER_UNAVAILABLE`    | `retryable: false`, so a fallback model is still tried           |
  | network failure                                                                      | `PROVIDER_UNAVAILABLE`    | `errorClass: "network"`                                          |
  | malformed / cut-off stream, bad tool arguments, bad model list                       | `PROVIDER_INVALID_OUTPUT` |                                                                  |

- **Cancel.** When the caller's signal aborts, the adapter rethrows the signal's reason (the engine's `RUN_CANCELLED` / `NODE_TIMEOUT`) instead of a provider error.
- **Secrets.** Error messages mask the configured API key and common key formats (`sk-…`, `Bearer …`) as `••••` (security §1).
- **Capabilities.** They are conservative: text only until `listModels` reports more. OpenRouter listings give modalities, `supported_parameters` (`tools`, `structured_outputs`), `context_length` and per-token prices (→ per MTok).
- **Health.** `healthCheck` = `GET /models` with a 5 s timeout.

**Details (clarified in M1-06): native adapters.** Both share the HTTP client and error table above. Every stream event is Zod-validated, and the key is masked in every error.

- **Anthropic** (`createAnthropicProvider`).
  - **Request.** `POST {https://api.anthropic.com/v1}/messages` with headers `x-api-key` and `anthropic-version: 2023-06-01`. `max_tokens` is required by the API (default 4096).
    - `system` text and `system` messages join the `system` field.
    - Consecutive turns of one role are merged, so turns alternate.
    - Image parts become base64 `image` blocks; assistant `toolCalls` become `tool_use` blocks; `tool` messages become user `tool_result` blocks.
    - `outputSchema` is not sent: there is no native JSON-schema output (`jsonSchema: false`; structured output prompts and parses, M1-07).
  - **Stream.**
    - `message_start` / `message_delta` give the usage.
    - `text_delta` → `text-delta`. `input_json_delta` is collected per tool-use block and parsed into `tool-call` events after `message_stop`.
    - An `error` event (`overloaded_error` → treated as 529) uses the table.
    - Unknown event types are ignored. A stream without `message_stop` → `PROVIDER_INVALID_OUTPUT`.
  - **Errors.** 529 → `PROVIDER_UNAVAILABLE`; "credit balance is too low" → `PROVIDER_QUOTA`.
  - **Capabilities.** `claude-*` models have `vision` and `tools`.
- **Gemini** (`createGeminiProvider`).
  - **Request.** `POST {https://generativelanguage.googleapis.com/v1beta}/models/{model}:streamGenerateContent?alt=sse`. The key goes in the `x-goog-api-key` header, never in the URL.
    - Roles become `user` / `model`; images and audio go as `inlineData`; tool calls as `functionCall`.
    - A tool result becomes a `functionResponse` named after the call it answers. Gemini matches by name, so the name comes from the earlier `toolCalls` id, else the id is used.
    - System text goes in `systemInstruction`; tools in `functionDeclarations`.
    - `generationConfig` carries `temperature`, `maxOutputTokens`, and for `outputSchema`, `responseMimeType: application/json` + `responseJsonSchema`.
  - **Stream.**
    - Each SSE event is a `GenerateContentResponse`. Text parts → `text-delta`. `functionCall` parts → `tool-call` with generated ids `call_<n>`, since Gemini sends none.
    - The last `usageMetadata` gives the usage.
    - `finishReason` `SAFETY` / `PROHIBITED_CONTENT` / `RECITATION` / `BLOCKLIST` / `SPII` → a `log` warning, then `done` with the text so far.
    - An `error` object in the stream uses the table. An empty stream → `PROVIDER_INVALID_OUTPUT`.
  - **Errors.**
    - A 400 "API key not valid" → `PROVIDER_AUTH`.
    - 429 / `RESOURCE_EXHAUSTED` → `PROVIDER_RATE_LIMIT`, with `retryAfterMs` taken from `details[].retryDelay` (else `Retry-After`). It is `PROVIDER_QUOTA` instead when the message names a daily or billing limit ("per day", "billing", "limit: 0").
  - **Models and capabilities.** `listModels` keeps models with `generateContent`; the `id` drops the `models/` prefix. `gemini-*` models have `vision`, `audioIn`, `tools` and `jsonSchema`, plus `contextTokens` = `inputTokenLimit`. Other models stay conservative.

## 3. Model references and defaults

- `ModelRef = providerId:model`. `"default"` = app default model chosen in the wizard.
- Gateway and local presets (`PROVIDER_PRESETS`: openrouter, 9router, litellm, ollama, lmstudio, vllm) are plain data `{ id, displayName, kind, billing, baseUrl, needsKey }` for the one OpenAI-compatible adapter. No per-gateway code.
- Model picker filters by capabilities the node type requires (e.g. `image.generate` requires `imageOut`).
- Labels in UI: Free / Subscription / Pay-per-token (with estimated price) / On device.

## 4. Discovery

- On startup: probe `localhost:11434` (Ollama), `localhost:1234` (LM Studio), `localhost:20128` (9Router) with 500 ms timeout; show found providers in the wizard (user confirms before enabling 9Router, and enters its key from the 9Router dashboard).
- Model lists cached in `providers.models_cache_json` for 24 h; refresh button.

## 5. Image generation

- OpenRouter: dedicated Image API `POST /api/v1/images` (model + prompt; list via `GET /api/v1/images/models`), or chat completions with `modalities: ["image","text"]` / `["image"]`.
- OpenAI: images endpoint; Gemini: native image output.
- Images are returned as `file` events (saved as artifacts).

## 6. Agent loop (API/gateway/local providers)

When a node has MCP tools and the provider has `tools: true` but is not `agentic`, the engine runs the loop: send tools → receive `tool-call` → check approval policy → call MCP → append result → repeat until `done` or `maxSteps` (default 10, max 50). CLI providers (`agentic: true`) run their own loop; the engine only passes MCP config.

## 7. Cost

`usage` events carry tokens; cost computed from `ModelInfo.pricing` when the provider doesn't return cost. CLI subscription usage is recorded as tokens with `costUsd: 0` and flagged `subscription: true` for the UI.
