import type { JsonObject, NodeDefinitionMeta, NodeTypeName, NodeTypeRef } from "@agentloom/schema";

/** One problem in a node config; `path` points into the config object. */
export interface ConfigIssue {
  path: readonly (string | number)[];
  message: string;
}

export type ParseConfigResult =
  | { ok: true; config: JsonObject }
  | { ok: false; issues: ConfigIssue[] };

/** A node type as the engine sees it. `@agentloom/sdk` builds these from `defineNode()`. */
export interface RegisteredNodeType {
  meta: NodeDefinitionMeta;
  /** Validates the config against the type's config schema and applies its defaults. */
  parseConfig(config: JsonObject): ParseConfigResult;
}

/** Installed node types, injected into the engine (packages/engine/AGENTS.md: dependency injection). */
export interface NodeRegistry {
  get(ref: NodeTypeRef): RegisteredNodeType | undefined;
  /** Installed versions of a type name, for the `NODE_TYPE_MISSING` hint. */
  versions(name: NodeTypeName): number[];
}
