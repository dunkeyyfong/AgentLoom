import { AgentLoomError, type ErrorCode, type JsonObject } from "@agentloom/schema";

/**
 * A compile problem: an `AgentLoomError` whose `details` point at the place in the workflow
 * (`nodeId`, `edgeId`, `field`, `port`, `output`, …) so Studio can highlight it.
 */
export type CompileError = AgentLoomError;

export function compileError(
  code: ErrorCode,
  message: string,
  details: JsonObject,
  hint?: string,
): CompileError {
  return new AgentLoomError({ code, message, details, ...(hint === undefined ? {} : { hint }) });
}
