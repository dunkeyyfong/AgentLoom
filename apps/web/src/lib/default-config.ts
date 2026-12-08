import type { JsonObject, JsonValue, NodeDefinitionMeta } from "@agentloom/schema";

/**
 * Config of a new node (§7.5): `default` keywords of the config schema, merged with
 * `examples[0].config` only when a required field has no default.
 */
export function defaultConfig(
  meta: Pick<NodeDefinitionMeta, "configSchema" | "examples">,
): JsonObject {
  const schema = meta.configSchema as {
    properties?: Record<string, { default?: JsonValue }>;
    required?: string[];
  };
  const config: JsonObject = {};
  for (const [key, prop] of Object.entries(schema.properties ?? {})) {
    if (prop && prop.default !== undefined) config[key] = structuredClone(prop.default);
  }
  const missing = (schema.required ?? []).some((k) => config[k] === undefined);
  return missing ? { ...config, ...structuredClone(meta.examples[0]?.config ?? {}) } : config;
}
