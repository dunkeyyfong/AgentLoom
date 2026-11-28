import { z } from "zod";
import { NodeId, PortName } from "./identifiers.js";

/** Connects `source.sourcePort` → `target.targetPort`. Existence and type checks happen at compile time. */
export const Edge = z.strictObject({
  id: z.string().min(1),
  source: NodeId,
  sourcePort: PortName,
  target: NodeId,
  targetPort: PortName,
});
export type Edge = z.infer<typeof Edge>;
