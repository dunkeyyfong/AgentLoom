import { z } from "zod";
import { NodeId } from "./identifiers.js";
import { Position } from "./position.js";

export const StickyNote = z.strictObject({
  id: z.string().min(1),
  text: z.string(),
  position: Position,
  size: z.strictObject({ width: z.number().positive(), height: z.number().positive() }).optional(),
});
export type StickyNote = z.infer<typeof StickyNote>;

/** Visual grouping of nodes on the canvas; no effect on execution. */
export const NodeGroup = z.strictObject({
  id: z.string().min(1),
  label: z.string().optional(),
  nodeIds: z.array(NodeId),
});
export type NodeGroup = z.infer<typeof NodeGroup>;

/** Studio-only canvas state. */
export const WorkflowUi = z.strictObject({
  notes: z.array(StickyNote),
  groups: z.array(NodeGroup),
  viewport: z
    .strictObject({ x: z.number(), y: z.number(), zoom: z.number().positive() })
    .optional(),
});
export type WorkflowUi = z.infer<typeof WorkflowUi>;
