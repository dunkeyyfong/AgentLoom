import { z } from "zod";
import { I18nText, LocalizedText } from "./i18n-text.js";
import { PortName } from "./identifiers.js";
import { JsonObject } from "./json-value.js";
import { NodeTypeName, NodeTypeRef } from "./node-type-ref.js";
import { PortType } from "./port-type.js";

/** Palette groups; equal to the `group` part of core node types (node-catalog). */
export const NodeCategory = z.enum([
  "trigger",
  "input",
  "ai",
  "cli",
  "mcp",
  "logic",
  "data",
  "code",
  "file",
  "image",
  "audio",
  "video",
  "notify",
  "output",
]);
export type NodeCategory = z.infer<typeof NodeCategory>;

export const NodeLevel = z.enum(["simple", "advanced"]);
export type NodeLevel = z.infer<typeof NodeLevel>;

export const PortSpec = z.strictObject({
  type: PortType,
  required: z.boolean().optional(),
  /** Accept more than one incoming edge (workflow-schema §3). */
  multiple: z.boolean().optional(),
  label: I18nText.optional(),
});
export type PortSpec = z.infer<typeof PortSpec>;

/**
 * Inner ports of a container type (ForEach / Loop, ADR-0010). `outputs` are offered to the child
 * nodes (ForEach: `item`, `index`); `inputs` are fed by the child nodes (ForEach: `result`).
 */
export const ContainerBody = z.strictObject({
  inputs: z.record(PortName, PortSpec),
  outputs: z.record(PortName, PortSpec),
});
export type ContainerBody = z.infer<typeof ContainerBody>;

/** Declared capabilities of a node/plugin (security §6). */
export const NodePermissions = z.strictObject({
  network: z.union([z.array(z.string().min(1)), z.literal("*")]).optional(),
  fs: z.enum(["workspace", "data", "none"]).optional(),
  secrets: z.array(z.string().min(1)).optional(),
  ffmpeg: z.boolean().optional(),
  worker: z.boolean().optional(),
  spawn: z.array(z.string().min(1)).optional(),
});
export type NodePermissions = z.infer<typeof NodePermissions>;

/**
 * Serializable metadata of a node type: everything in `defineNode()` except `run`/`migrate`, with the
 * Zod `config` replaced by its JSON Schema (`configSchema`). This is what the registry sends to Studio.
 */
export const NodeDefinitionMeta = z
  .strictObject({
    type: NodeTypeName,
    version: z.number().int().positive(),
    title: LocalizedText,
    description: LocalizedText,
    category: NodeCategory,
    level: NodeLevel,
    /** lucide icon name */
    icon: z.string().min(1).optional(),
    inputs: z.record(PortName, PortSpec),
    outputs: z.record(PortName, PortSpec),
    /** Present only on container types: makes the type a parent for `NodeInstance.parentId`. */
    body: ContainerBody.optional(),
    /** JSON Schema 2020-12 of the node config. */
    configSchema: JsonObject,
    configUi: z.strictObject({ simple: z.array(z.string().min(1)).optional() }).optional(),
    resources: z.array(z.string().min(1)),
    sideEffects: z.boolean(),
    cacheable: z.boolean(),
    localOnly: z.boolean(),
    permissions: NodePermissions.optional(),
    suggestNext: z.array(NodeTypeRef),
    examples: z.array(z.strictObject({ title: I18nText, config: JsonObject })).min(1),
    lessonUrl: z.url().optional(),
  })
  .superRefine((def, ctx) => {
    if (def.level === "simple" && def.localOnly) {
      ctx.addIssue({
        code: "custom",
        message: "Simple nodes must not be localOnly (plugin-sdk §1)",
        path: ["localOnly"],
      });
    }
    if (def.body) {
      // An edge names a port only, so inner and outer port names must not collide.
      const outer = new Set([...Object.keys(def.inputs), ...Object.keys(def.outputs)]);
      for (const side of ["inputs", "outputs"] as const) {
        for (const port of Object.keys(def.body[side])) {
          if (outer.has(port)) {
            ctx.addIssue({
              code: "custom",
              message: `Body port '${port}' has the same name as an outer port`,
              path: ["body", side, port],
            });
          }
        }
      }
    }
  });
export type NodeDefinitionMeta = z.infer<typeof NodeDefinitionMeta>;

export function nodeTypeRefOf(def: Pick<NodeDefinitionMeta, "type" | "version">): NodeTypeRef {
  return NodeTypeRef.parse(`${def.type}@${def.version}`);
}
