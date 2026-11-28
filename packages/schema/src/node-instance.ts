import { z } from "zod";
import { NodeId } from "./identifiers.js";
import { JsonObject, JsonValue } from "./json-value.js";
import { ModelRef } from "./model-ref.js";
import { NodeTypeRef } from "./node-type-ref.js";
import { Position } from "./position.js";
import { RetryPolicy } from "./retry-policy.js";

export const McpApproval = z.enum(["auto", "ask", "deny"]);
export type McpApproval = z.infer<typeof McpApproval>;

/** A node placed on the canvas (workflow-schema §2). `config` is validated later against the node type. */
export const NodeInstance = z.strictObject({
  id: NodeId,
  type: NodeTypeRef,
  label: z.string().optional(),
  /** Position on the canvas; relative to the parent container when `parentId` is set. */
  position: Position,
  /**
   * The container (ForEach / Loop) this node runs inside, once per item or iteration (ADR-0010).
   * Absent = top level.
   */
  parentId: NodeId.optional(),
  config: JsonObject,
  provider: z
    .strictObject({
      ref: z.union([z.literal("default"), ModelRef]),
      fallback: z.array(ModelRef).optional(),
    })
    .optional(),
  mcp: z
    .strictObject({
      servers: z.array(z.string().min(1)),
      tools: z.record(z.string(), z.array(z.string().min(1))).optional(),
      approval: McpApproval,
    })
    .optional(),
  retry: RetryPolicy.optional(),
  timeoutMs: z.number().int().positive().optional(),
  cache: z.boolean().optional(),
  disabled: z.boolean().optional(),
  /** Design-time only; ignored by API runs unless `usePins`. */
  pinnedOutput: JsonValue.optional(),
});
export type NodeInstance = z.infer<typeof NodeInstance>;
