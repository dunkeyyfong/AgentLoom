import { z } from "zod";
import { IoKey } from "./identifiers.js";
import { PortType } from "./port-type.js";

/** What a run returns to API/MCP callers; `from` is a `{{ }}` expression. */
export const WorkflowOutput = z.strictObject({
  key: IoKey,
  type: PortType,
  from: z.string().min(1),
});
export type WorkflowOutput = z.infer<typeof WorkflowOutput>;
