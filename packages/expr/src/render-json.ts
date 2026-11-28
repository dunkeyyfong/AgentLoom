import { AgentLoomError, formatIssuePath, type JsonValue } from "@agentloom/schema";
import type { RenderOptions } from "./render-options.js";
import { type ExprScope, renderTemplate } from "./render-template.js";

function walk(
  value: JsonValue,
  scope: ExprScope,
  opts: RenderOptions,
  path: (string | number)[],
): unknown {
  if (typeof value === "string") {
    try {
      return renderTemplate(value, scope, opts);
    } catch (err) {
      if (!(err instanceof AgentLoomError)) throw err;
      throw new AgentLoomError({
        code: err.code,
        message: `${formatIssuePath(path) || "(value)"}: ${err.message}`,
        hint: err.hint,
        details: { ...err.details, field: formatIssuePath(path) },
      });
    }
  }
  if (Array.isArray(value)) return value.map((v, i) => walk(v, scope, opts, [...path, i]));
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, walk(v, scope, opts, [...path, k])]),
    );
  }
  return value;
}

/**
 * Renders every string inside a JSON value (node `config`), keeping keys and non-string values.
 * Throws the first parse error with `details.field` (e.g. `"args.url"`).
 */
export function renderJson(value: JsonValue, scope: ExprScope, opts: RenderOptions = {}): unknown {
  return walk(value, scope, opts, []);
}
