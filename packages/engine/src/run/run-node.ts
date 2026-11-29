import { AgentLoomError, type JsonObject } from "@agentloom/schema";
import type { Clock } from "../clock.js";
import type { NodeContext } from "../node-context.js";
import type { RegisteredNodeType } from "../node-registry.js";

/** Default per-node timeout (execution-engine §7). */
export const DEFAULT_NODE_TIMEOUT_MS = 10 * 60 * 1000;

/**
 * Calls `type.run` with its own `AbortSignal`, aborted on timeout (`NODE_TIMEOUT`) or when the run
 * is cancelled (`RUN_CANCELLED`). The result races the signal, so a node that ignores it cannot
 * hold the run.
 */
export async function runNode(
  type: RegisteredNodeType,
  args: { inputs: Record<string, unknown>; config: JsonObject },
  makeCtx: (signal: AbortSignal) => NodeContext,
  limits: { nodeId: string; timeoutMs: number; runSignal: AbortSignal; clock: Clock },
): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const timer = limits.clock.setTimeout(() => {
    controller.abort(
      new AgentLoomError({
        code: "NODE_TIMEOUT",
        message: `Node '${limits.nodeId}' took longer than ${limits.timeoutMs} ms`,
        details: { nodeId: limits.nodeId, timeoutMs: limits.timeoutMs },
      }),
    );
  }, limits.timeoutMs);
  const onCancel = () =>
    controller.abort(
      new AgentLoomError({ code: "RUN_CANCELLED", message: "The run was cancelled" }),
    );
  if (limits.runSignal.aborted) onCancel();
  limits.runSignal.addEventListener("abort", onCancel, { once: true });

  const aborted = new Promise<never>((_, reject) => {
    const fail = () => reject(controller.signal.reason);
    if (controller.signal.aborted) fail();
    controller.signal.addEventListener("abort", fail, { once: true });
  });
  try {
    const work = type.run({
      inputs: args.inputs,
      config: args.config,
      ctx: makeCtx(controller.signal),
    });
    // A node that settles after losing the race must not become an unhandled rejection.
    work.catch(() => {});
    return await Promise.race([work, aborted]);
  } finally {
    limits.clock.clearTimeout(timer);
    limits.runSignal.removeEventListener("abort", onCancel);
  }
}
