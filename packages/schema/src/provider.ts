import { z } from "zod";
import type { SerializedError } from "./agentloom-error.js";
import { FileRef } from "./file-ref.js";
import type { I18nText } from "./i18n-text.js";
import { JsonObject } from "./json-value.js";
import type { ModelRef } from "./model-ref.js";

/** What a model can do (providers.md §2). Unknown → `false` (conservative). */
export interface Capabilities {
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
  /** The provider runs its own tool loop (CLI agents). */
  agentic?: boolean;
}

export interface ModelInfo {
  id: string;
  name: string;
  caps: Capabilities;
  pricing?: { inPerMTok?: number; outPerMTok?: number; perImage?: number };
}

export interface HealthResult {
  ok: boolean;
  latencyMs?: number;
  error?: SerializedError;
}

export const ContentPart = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("text"), text: z.string() }),
  z.strictObject({ type: z.literal("image"), file: FileRef }),
]);
export type ContentPart = z.infer<typeof ContentPart>;

export const ToolCall = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  args: z.unknown(),
});
export type ToolCall = z.infer<typeof ToolCall>;

/** One chat turn: text or text + image parts; assistant tool calls; tool results by call id. */
export const ChatMessage = z.strictObject({
  role: z.enum(["system", "user", "assistant", "tool"]),
  content: z.union([z.string(), z.array(ContentPart)]),
  toolCalls: z.array(ToolCall).optional(),
  toolCallId: z.string().min(1).optional(),
});
export type ChatMessage = z.infer<typeof ChatMessage>;

export const ToolSpec = z.strictObject({
  name: z.string().min(1),
  description: z.string().optional(),
  /** JSON Schema of the arguments. */
  inputSchema: JsonObject,
});
export type ToolSpec = z.infer<typeof ToolSpec>;

export interface ProviderRequest {
  model: string;
  system?: string;
  messages: ChatMessage[];
  tools?: ToolSpec[];
  /** JSON Schema of the expected output (structured output). */
  outputSchema?: JsonObject;
  temperature?: number;
  maxTokens?: number;
  /** cli only */
  workspace?: string;
  /** cli only */
  mcpConfigPath?: string;
  /** cli only */
  allowedTools?: string[];
  /** cli resume */
  sessionId?: string;
  /** image generation */
  image?: { size?: string; n?: number; aspectRatio?: string };
}

/** What `ModelProvider.run` streams (providers.md §2). Exactly one `done` on success. */
export const ProviderEvent = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("text-delta"), text: z.string() }),
  z.strictObject({
    type: z.literal("tool-call"),
    id: z.string().min(1),
    name: z.string().min(1),
    args: z.unknown(),
  }),
  z.strictObject({ type: z.literal("tool-result"), id: z.string().min(1), result: z.unknown() }),
  z.strictObject({ type: z.literal("file"), file: FileRef }),
  z.strictObject({
    type: z.literal("usage"),
    inTokens: z.number().int().nonnegative(),
    outTokens: z.number().int().nonnegative(),
    costUsd: z.number().nonnegative().optional(),
  }),
  z.strictObject({ type: z.literal("log"), level: z.enum(["info", "warn"]), message: z.string() }),
  z.strictObject({
    type: z.literal("done"),
    output: z.unknown(),
    sessionId: z.string().optional(),
  }),
]);
export type ProviderEvent = z.infer<typeof ProviderEvent>;

export type ProviderKind = "api" | "gateway" | "local" | "cli" | "fake";
export type ProviderBilling = "free" | "subscription" | "per_token" | "on_device";

/** A model source (providers.md §2): API, gateway, local server, CLI agent or fake. */
export interface ModelProvider {
  /** "openrouter", "ollama", "claude-cli" — the part before `:` in a `ModelRef`. */
  id: string;
  kind: ProviderKind;
  displayName: I18nText;
  billing: ProviderBilling;
  listModels(signal?: AbortSignal): Promise<ModelInfo[]>;
  capabilities(model: string): Capabilities;
  /** Throws `AgentLoomError` (`PROVIDER_*`) on failure; yields exactly one `done` on success. */
  run(req: ProviderRequest, signal: AbortSignal): AsyncIterable<ProviderEvent>;
  healthCheck(signal?: AbortSignal): Promise<HealthResult>;
}

/** How the engine finds the provider for a `ModelRef` (dependency injection). */
export interface ModelProviderResolver {
  resolve(ref: ModelRef): { provider: ModelProvider; model: string } | undefined;
}

/** All capabilities false except text: the conservative default. */
export const TEXT_ONLY_CAPABILITIES: Capabilities = {
  text: true,
  vision: false,
  tools: false,
  jsonSchema: false,
  imageOut: false,
  imageEdit: false,
  audioIn: false,
  audioOut: false,
  embeddings: false,
};
