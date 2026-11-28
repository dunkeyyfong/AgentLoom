import { IDENTIFIER_PATTERN } from "@agentloom/schema";
import type { PathRef } from "./ast.js";
import { exprError } from "./expr-error.js";

export const ENV_NAME_PATTERN = /^[A-Z_][A-Z0-9_]*$/;
const RUN_FIELDS = new Set(["id", "startedAt"]);

function isIdentifier(seg: string | number | undefined): seg is string {
  return typeof seg === "string" && IDENTIFIER_PATTERN.test(seg);
}

/** Why `ref` has an invalid shape, or `undefined` when it is valid (workflow-schema §4 roots). */
function shapeProblem(ref: PathRef): string | undefined {
  const [first, second, third] = ref.segments;
  switch (ref.root) {
    case "inputs":
      return isIdentifier(first) ? undefined : "Use inputs.<key>";
    case "vars":
      return typeof first === "string" ? undefined : "Use vars.<key>";
    case "nodes":
      return isIdentifier(first) && second === "output" && isIdentifier(third)
        ? undefined
        : "Use nodes.<id>.output.<port>";
    case "item":
      return undefined;
    case "index":
      return ref.segments.length === 0 ? undefined : "index has no fields";
    case "run":
      return ref.segments.length === 1 && typeof first === "string" && RUN_FIELDS.has(first)
        ? undefined
        : "Use run.id or run.startedAt";
    case "env":
      return ref.segments.length === 1 && typeof first === "string" && ENV_NAME_PATTERN.test(first)
        ? undefined
        : "Use env.<NAME> (uppercase letters, digits, _)";
  }
}

/** Throws `EXPR_UNKNOWN_REF` when the path does not match its root's shape. */
export function validateRef(ref: PathRef, source: string): void {
  const problem = shapeProblem(ref);
  if (problem !== undefined) {
    throw exprError("EXPR_UNKNOWN_REF", `Unknown reference: ${problem}`, source, ref.span);
  }
}
