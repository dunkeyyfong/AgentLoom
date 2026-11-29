import { z } from "zod";
import { SerializedError } from "./agentloom-error.js";

const Seq = z.number().int().positive();
const At = z.iso.datetime();

/**
 * What a human review asks for (execution-engine §8). The form shape (`fields` / `table`) is fixed
 * with `logic.human_review@1` in M3; until then any JSON object with a title.
 */
export const ReviewRequest = z.looseObject({ title: z.string().min(1) });
export type ReviewRequest = z.infer<typeof ReviewRequest>;

/**
 * One event of a run (execution-engine §10). `seq` grows by one per run; clients reconnect with
 * `sinceSeq`. Shared by WS (Studio), SSE (API), MCP progress and `@agentloom/core` streams.
 */
export const RunEvent = z.discriminatedUnion("type", [
  z.strictObject({ seq: Seq, type: z.literal("run.started"), runId: z.string().min(1), at: At }),
  z.strictObject({
    seq: Seq,
    type: z.literal("node.started"),
    nodeId: z.string().min(1),
    attempt: z.number().int().positive(),
    at: At,
  }),
  z.strictObject({
    seq: Seq,
    type: z.literal("node.progress"),
    nodeId: z.string().min(1),
    fraction: z.number().min(0).max(1),
    message: z.string().optional(),
  }),
  z.strictObject({
    seq: Seq,
    type: z.literal("node.text_delta"),
    nodeId: z.string().min(1),
    text: z.string(),
  }),
  z.strictObject({
    seq: Seq,
    type: z.literal("node.tool_call"),
    nodeId: z.string().min(1),
    tool: z.string().min(1),
    args: z.unknown(),
    approval: z.enum(["pending", "auto"]).optional(),
  }),
  z.strictObject({
    seq: Seq,
    type: z.literal("node.tool_result"),
    nodeId: z.string().min(1),
    tool: z.string().min(1),
    ok: z.boolean(),
  }),
  z.strictObject({
    seq: Seq,
    type: z.literal("node.log"),
    nodeId: z.string().min(1),
    level: z.enum(["info", "warn", "error"]),
    message: z.string(),
  }),
  ...(["node.succeeded", "node.cached", "node.skipped"] as const).map((type) =>
    z.strictObject({
      seq: Seq,
      type: z.literal(type),
      nodeId: z.string().min(1),
      outputSummary: z.unknown().optional(),
    }),
  ),
  z.strictObject({
    seq: Seq,
    type: z.literal("node.failed"),
    nodeId: z.string().min(1),
    error: SerializedError,
    willRetry: z.boolean(),
  }),
  z.strictObject({
    seq: Seq,
    type: z.literal("run.waiting_human"),
    nodeId: z.string().min(1),
    request: ReviewRequest,
  }),
  z.strictObject({
    seq: Seq,
    type: z.literal("run.usage"),
    tokensIn: z.number().int().nonnegative(),
    tokensOut: z.number().int().nonnegative(),
    costUsd: z.number().nonnegative(),
  }),
  z.strictObject({
    seq: Seq,
    type: z.literal("run.finished"),
    status: z.enum(["succeeded", "failed", "cancelled"]),
    outputs: z.unknown().optional(),
  }),
]);
export type RunEvent = z.infer<typeof RunEvent>;
export type RunEventType = RunEvent["type"];

/** Same as `RunEvent` before the store gives it a `seq`. */
export type RunEventBody = RunEvent extends infer E
  ? E extends RunEvent
    ? Omit<E, "seq">
    : never
  : never;
