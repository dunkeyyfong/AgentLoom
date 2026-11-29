import { type ModelProvider, type ModelProviderResolver, parseModelRef } from "@agentloom/schema";

export interface ProviderRegistry extends ModelProviderResolver {
  list(): ModelProvider[];
}

/** `ModelRef` (`providerId:model`) → provider + model, for the engine's `ctx.llm`. */
export function createProviderRegistry(providers: readonly ModelProvider[]): ProviderRegistry {
  const byId = new Map(providers.map((p) => [p.id, p]));
  return {
    resolve(ref) {
      const { providerId, model } = parseModelRef(ref);
      const provider = byId.get(providerId);
      return provider ? { provider, model } : undefined;
    },
    list: () => [...byId.values()],
  };
}
