import type { NodeRegistry, NodeRunArgs, RegisteredNodeType } from "@agentloom/engine";
import {
  type ConfigUi,
  type ContainerBody,
  type JsonObject,
  type LocalizedText,
  type NodeCategory,
  NodeDefinitionMeta,
  type NodeLevel,
  type NodePermissions,
  type NodeTypeName,
  type NodeTypeRef,
  nodeTypeRefOf,
  type PortSpec,
} from "@agentloom/schema";
import { z } from "zod";

/** What a node author writes (plugin-sdk §1). `config` is a Zod object with defaults. */
export interface NodeDefinitionInput<C extends z.ZodObject> {
  type: NodeTypeName;
  version: number;
  title: LocalizedText;
  description: LocalizedText;
  category: NodeCategory;
  level: NodeLevel;
  icon?: string;
  inputs?: Record<string, PortSpec>;
  outputs?: Record<string, PortSpec>;
  body?: ContainerBody;
  config: C;
  configUi?: ConfigUi;
  resources?: string[];
  sideEffects?: boolean;
  cacheable?: boolean;
  localOnly?: boolean;
  permissions?: NodePermissions;
  suggestNext?: NodeTypeRef[];
  examples: { title: LocalizedText | string; config: JsonObject }[];
  lessonUrl?: string;
  run(args: Omit<NodeRunArgs, "config"> & { config: z.infer<C> }): Promise<Record<string, unknown>>;
}

/** A registered node type: serializable `meta` + config parsing + `run` (engine's contract). */
export type NodeDefinition = RegisteredNodeType;

/** Registration problems, written for plugin authors (often beginners too). */
export class NodeDefinitionError extends Error {
  override readonly name = "NodeDefinitionError";
  constructor(
    readonly type: string,
    readonly problems: string[],
  ) {
    super(`Node type ${type} is not valid:\n- ${problems.join("\n- ")}`);
  }
}

/**
 * Builds a node type from a definition (plugin-sdk §1): converts the Zod config to JSON Schema
 * 2020-12 (`configSchema`), validates the metadata, and checks the registration rules — a simple
 * node needs a default for every config field and must not be `localOnly`; every example config
 * must parse.
 */
export function defineNode<C extends z.ZodObject>(def: NodeDefinitionInput<C>): NodeDefinition {
  const problems: string[] = [];
  const configSchema = z.toJSONSchema(def.config, { io: "input" }) as unknown as JsonObject;
  const parsed = NodeDefinitionMeta.safeParse({
    type: def.type,
    version: def.version,
    title: def.title,
    description: def.description,
    category: def.category,
    level: def.level,
    ...(def.icon ? { icon: def.icon } : {}),
    inputs: def.inputs ?? {},
    outputs: def.outputs ?? {},
    ...(def.body ? { body: def.body } : {}),
    configSchema,
    ...(def.configUi ? { configUi: def.configUi } : {}),
    resources: def.resources ?? [],
    sideEffects: def.sideEffects ?? false,
    cacheable: def.cacheable ?? !def.sideEffects,
    localOnly: def.localOnly ?? false,
    ...(def.permissions ? { permissions: def.permissions } : {}),
    suggestNext: def.suggestNext ?? [],
    examples: def.examples,
    ...(def.lessonUrl ? { lessonUrl: def.lessonUrl } : {}),
  });
  if (!parsed.success) {
    for (const i of parsed.error.issues)
      problems.push(`${i.path.join(".") || "(definition)"}: ${i.message}`);
  }
  if (def.level === "simple" && !def.config.safeParse({}).success) {
    problems.push("a simple node needs a default value for every config field");
  }
  for (const field of def.configUi?.simple ?? []) {
    if (!(field in def.config.shape))
      problems.push(`configUi.simple names '${field}', which is not a config field`);
  }
  if (def.level === "simple" && (def.configUi?.simple?.length ?? 0) > 4) {
    problems.push("a simple node shows at most 4 fields in Simple mode (configUi.simple)");
  }
  for (const [i, ex] of def.examples.entries()) {
    const r = def.config.safeParse(ex.config);
    if (!r.success) problems.push(`examples[${i}].config does not match the config schema`);
  }
  if (!parsed.success || problems.length > 0)
    throw new NodeDefinitionError(`${def.type}@${def.version}`, problems);

  return {
    meta: parsed.data,
    parseConfig(value) {
      const r = def.config.safeParse(value);
      if (r.success) return { ok: true, config: r.data as JsonObject };
      return {
        ok: false,
        issues: r.error.issues.map((i) => ({
          path: i.path.filter((p): p is string | number => typeof p !== "symbol"),
          message: i.message,
        })),
      };
    },
    run: (args) => def.run(args as Omit<NodeRunArgs, "config"> & { config: z.infer<C> }),
  };
}

/** A `NodeRegistry` over node definitions; `list()` gives the metadata Studio shows. */
export interface NodeCatalog extends NodeRegistry {
  list(): NodeDefinitionMeta[];
}

export function createNodeRegistry(defs: readonly NodeDefinition[]): NodeCatalog {
  const byRef = new Map<string, NodeDefinition>();
  for (const d of defs) {
    const ref = nodeTypeRefOf(d.meta);
    if (byRef.has(ref)) throw new NodeDefinitionError(ref, ["registered twice"]);
    byRef.set(ref, d);
  }
  return {
    get: (ref) => byRef.get(ref),
    versions: (name) =>
      [...byRef.values()].filter((d) => d.meta.type === name).map((d) => d.meta.version),
    list: () => [...byRef.values()].map((d) => d.meta),
  };
}
