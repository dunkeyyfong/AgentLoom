import type { Expression, Template } from "./ast.js";
import { getFilter } from "./filters.js";
import { lookupPath } from "./lookup-path.js";
import { parseTemplate } from "./parse-template.js";
import type { RenderOptions } from "./render-options.js";
import { stringifyValue } from "./stringify-value.js";

/** Values an expression can read. Missing parts resolve to `undefined`. */
export interface ExprScope {
  inputs?: Readonly<Record<string, unknown>> | undefined;
  vars?: Readonly<Record<string, unknown>> | undefined;
  nodes?: Readonly<Record<string, { output: Readonly<Record<string, unknown>> }>> | undefined;
  item?: unknown;
  index?: number | undefined;
  run?: { id: string; startedAt: string } | undefined;
  /** Only the names listed in `config.yaml: exposedEnv`; the engine filters them. */
  env?: Readonly<Record<string, string>> | undefined;
}

/** Parsed template, or throws the parse error (`EXPR_SYNTAX` / `EXPR_UNKNOWN_REF`). */
export function toTemplate(input: string | Template): Template {
  if (typeof input !== "string") return input;
  const result = parseTemplate(input);
  if (!result.ok) throw result.error;
  return result.template;
}

/** Value of one `{{ … }}`. Never throws. */
export function evaluateExpression(
  expr: Expression,
  scope: ExprScope,
  opts: RenderOptions = {},
): unknown {
  let value: unknown;
  if (expr.head.kind === "literal") {
    value = expr.head.value;
  } else {
    const base = Object.hasOwn(scope, expr.head.root) ? scope[expr.head.root] : undefined;
    value = lookupPath(base, expr.head.segments);
  }
  for (const f of expr.filters) value = getFilter(f.name).apply(value, f.args, opts);
  return value;
}

/**
 * Renders a template. A template that is exactly one `{{ … }}` returns the value with its type;
 * anything else returns a string (see `stringifyValue`). Throws only if `input` is a string that
 * does not parse.
 */
export function renderTemplate(
  input: string | Template,
  scope: ExprScope,
  opts: RenderOptions = {},
): unknown {
  const template = toTemplate(input);
  const [only] = template.segments;
  if (template.segments.length === 1 && only?.kind === "expr") {
    return evaluateExpression(only.expr, scope, opts);
  }
  let out = "";
  for (const seg of template.segments) {
    out +=
      seg.kind === "text" ? seg.value : stringifyValue(evaluateExpression(seg.expr, scope, opts));
  }
  return out;
}
