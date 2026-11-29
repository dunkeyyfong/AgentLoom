import type { JsonObject, NodeDefinitionMeta, NodeTypeName, NodeTypeRef } from "@agentloom/schema";
import type { NodeContext } from "./node-context.js";

/** One problem in a node config; `path` points into the config object. */
export interface ConfigIssue {
  path: readonly (string | number)[];
  message: string;
}

export type ParseConfigResult =
  | { ok: true; config: JsonObject }
  | { ok: false; issues: ConfigIssue[] };

export interface NodeRunArgs {
  /** Values arriving on the input ports (missing key = nothing connected). */
  inputs: Record<string, unknown>;
  /** Rendered (`{{ }}` resolved) and parsed config. */
  config: JsonObject;
  ctx: NodeContext;
}

/** A node type as the engine sees it. `@agentloom/sdk` builds these from `defineNode()`. */
export interface RegisteredNodeType {
  meta: NodeDefinitionMeta;
  /** Validates the config against the type's config schema and applies its defaults. */
  parseConfig(config: JsonObject): ParseConfigResult;
  /**
   * Runs the node and returns its outputs by port. A port left out of the result is inactive:
   * its edges carry nothing and downstream nodes fed only by inactive ports are skipped
   * (If / Switch, execution-engine §2).
   */
  run(args: NodeRunArgs): Promise<Record<string, unknown>>;
}

/** Installed node types, injected into the engine (packages/engine/AGENTS.md: dependency injection). */
export interface NodeRegistry {
  get(ref: NodeTypeRef): RegisteredNodeType | undefined;
  /** Installed versions of a type name, for the `NODE_TYPE_MISSING` hint. */
  versions(name: NodeTypeName): number[];
}
