import { z } from "zod";

/** `^[a-z0-9][a-z0-9_-]{2,63}$` — workflow id and publish slug (workflow-schema §1). */
export const WORKFLOW_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{2,63}$/;
/** `^[a-z][a-z0-9_]*$` — node ids, input/output keys and port names. */
export const IDENTIFIER_PATTERN = /^[a-z][a-z0-9_]*$/;

export const WorkflowId = z
  .string()
  .regex(WORKFLOW_ID_PATTERN, "Use 3-64 lowercase letters, digits, '_' or '-'");
export type WorkflowId = z.infer<typeof WorkflowId>;

export const NodeId = z
  .string()
  .regex(IDENTIFIER_PATTERN, "Start with a lowercase letter; use lowercase letters, digits or '_'");
export type NodeId = z.infer<typeof NodeId>;

/** Workflow input/output key. Same rule as node ids. */
export const IoKey = NodeId;
export type IoKey = NodeId;

/** Port name on a node type (`text`, `audio`, `content`…). Same rule as node ids. */
export const PortName = NodeId;
export type PortName = NodeId;
