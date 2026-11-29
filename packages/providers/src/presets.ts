import type { I18nText, ProviderBilling, ProviderKind } from "@agentloom/schema";

/** Data only: every preset uses the generic OpenAI-compatible adapter (no per-gateway code). */
export interface ProviderPreset {
  id: string;
  displayName: I18nText;
  kind: Extract<ProviderKind, "gateway" | "local">;
  billing: ProviderBilling;
  baseUrl: string;
  needsKey: boolean;
}

/** providers.md §1 gateways and local servers. A custom gateway is any base URL. */
export const PROVIDER_PRESETS: readonly ProviderPreset[] = [
  {
    id: "openrouter",
    displayName: "OpenRouter",
    kind: "gateway",
    billing: "per_token",
    baseUrl: "https://openrouter.ai/api/v1",
    needsKey: true,
  },
  {
    id: "9router",
    displayName: "9Router",
    kind: "gateway",
    billing: "subscription",
    baseUrl: "http://localhost:20128/v1",
    needsKey: true,
  },
  {
    id: "litellm",
    displayName: "LiteLLM",
    kind: "gateway",
    billing: "per_token",
    baseUrl: "http://localhost:4000/v1",
    needsKey: false,
  },
  {
    id: "ollama",
    displayName: "Ollama",
    kind: "local",
    billing: "on_device",
    baseUrl: "http://localhost:11434/v1",
    needsKey: false,
  },
  {
    id: "lmstudio",
    displayName: "LM Studio",
    kind: "local",
    billing: "on_device",
    baseUrl: "http://localhost:1234/v1",
    needsKey: false,
  },
  {
    id: "vllm",
    displayName: "vLLM",
    kind: "local",
    billing: "on_device",
    baseUrl: "http://localhost:8000/v1",
    needsKey: false,
  },
];

export function findPreset(id: string): ProviderPreset | undefined {
  return PROVIDER_PRESETS.find((p) => p.id === id);
}
