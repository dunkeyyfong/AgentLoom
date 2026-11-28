import { AgentLoomError } from "@agentloom/schema";
import type { Span } from "./ast.js";

export type ExprErrorCode = "EXPR_SYNTAX" | "EXPR_UNKNOWN_REF";

/** `AgentLoomError` pointing at a spot in the template (`details.offset/line/column/length`, 1-based line/column). */
export function exprError(
  code: ExprErrorCode,
  message: string,
  source: string,
  span: Span,
  hint?: string,
): AgentLoomError {
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < span.start && i < source.length; i++) {
    if (source.charCodeAt(i) === 10) {
      line++;
      lineStart = i + 1;
    }
  }
  return new AgentLoomError({
    code,
    message,
    hint,
    details: {
      offset: span.start,
      line,
      column: span.start - lineStart + 1,
      length: Math.max(span.end - span.start, 1),
    },
  });
}
