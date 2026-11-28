import { type ErrorCode, serializeError } from "@agentloom/schema";

export interface ErrorResponseBody {
  error: { code: ErrorCode; message: string; hint?: string; requestId: string };
}

/**
 * Public error shape `{ error: { code, message, hint?, requestId } }` (apps/server/AGENTS.md).
 * Messages of unexpected errors are replaced so internals (paths, SQL…) never reach clients.
 */
export function errorResponseBody(err: unknown, requestId: string): ErrorResponseBody {
  const s = serializeError(err);
  const message = s.code === "INTERNAL_ERROR" ? "Internal error" : s.message;
  return {
    error: { code: s.code, message, ...(s.hint === undefined ? {} : { hint: s.hint }), requestId },
  };
}
