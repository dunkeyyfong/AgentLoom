// @agentloom/providers — ModelProvider adapters (providers.md). Types live in @agentloom/schema.

export { createFakeProvider, type FakeScript } from "./adapters/fake.js";
export {
  createOpenAiCompatibleProvider,
  type OpenAiCompatibleOptions,
} from "./adapters/openai-compatible.js";
export { type ErrorClassifier, maskSecrets, parseRetryAfter } from "./http-errors.js";
export { findPreset, PROVIDER_PRESETS, type ProviderPreset } from "./presets.js";
export { createProviderRegistry, type ProviderRegistry } from "./provider-registry.js";
