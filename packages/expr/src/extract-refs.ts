import { AgentLoomError, formatIssuePath, type JsonValue } from "@agentloom/schema";
import type { ExprRoot, Span, Template } from "./ast.js";
import { parseTemplate } from "./parse-template.js";
import { toTemplate } from "./render-template.js";

export type TemplateRef =
  | {
      root: "nodes";
      nodeId: string;
      port: string;
      /** Full path after the root, e.g. `["fetch", "output", "text", 0]`. */
      segments: readonly (string | number)[];
      span: Span;
    }
  | { root: Exclude<ExprRoot, "nodes">; segments: readonly (string | number)[]; span: Span };

/** Variables referenced by a template, in source order (literals are skipped). */
export function extractRefs(input: string | Template): TemplateRef[] {
  const refs: TemplateRef[] = [];
  for (const seg of toTemplate(input).segments) {
    if (seg.kind !== "expr" || seg.expr.head.kind !== "path") continue;
    const { root, segments, span } = seg.expr.head;
    if (root === "nodes") {
      refs.push({ root, nodeId: String(segments[0]), port: String(segments[2]), segments, span });
    } else {
      refs.push({ root, segments, span });
    }
  }
  return refs;
}

export type JsonTemplateRef = TemplateRef & { field: string };

/**
 * Refs from every string inside a JSON value (node `config`). Collects all parse errors instead of
 * stopping at the first (engine compile step 7); each error has `details.field`.
 */
export function extractJsonRefs(value: JsonValue): {
  refs: JsonTemplateRef[];
  errors: AgentLoomError[];
} {
  const refs: JsonTemplateRef[] = [];
  const errors: AgentLoomError[] = [];
  const visit = (v: JsonValue, path: (string | number)[]): void => {
    if (typeof v === "string") {
      const field = formatIssuePath(path);
      const result = parseTemplate(v);
      if (result.ok) {
        for (const ref of extractRefs(result.template)) refs.push({ ...ref, field });
      } else {
        const err = result.error;
        errors.push(
          new AgentLoomError({
            code: err.code,
            message: `${field || "(value)"}: ${err.message}`,
            hint: err.hint,
            details: { ...err.details, field },
          }),
        );
      }
    } else if (Array.isArray(v)) {
      for (const [i, item] of v.entries()) visit(item, [...path, i]);
    } else if (v !== null && typeof v === "object") {
      for (const [k, item] of Object.entries(v)) visit(item, [...path, k]);
    }
  };
  visit(value, []);
  return { refs, errors };
}

/** Distinct node ids referenced, in first-appearance order (dependency checks). */
export function referencedNodeIds(refs: readonly TemplateRef[]): string[] {
  const ids = new Set<string>();
  for (const ref of refs) if (ref.root === "nodes") ids.add(ref.nodeId);
  return [...ids];
}
