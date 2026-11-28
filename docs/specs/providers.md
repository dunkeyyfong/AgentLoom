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

## 3. Model references and defaults

- `ModelRef = providerId:model`. `"default"` = app default model chosen in the wizard.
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
