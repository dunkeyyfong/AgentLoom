import { extractJsonRefs, type JsonTemplateRef } from "@agentloom/expr";
import { AgentLoomError, type JsonObject, type JsonValue } from "@agentloom/schema";
import { compileError } from "../compile-error.js";
import type { ResolvedEdge } from "./check-edges.js";
import type { CompileState } from "./compile-state.js";
import { containersOf, type GraphIndex, metaOf } from "./graph-index.js";

/**
 * Nodes that finish before `nodeId` starts: a path over regular and body-in edges plus the
 * container → child link, minus the node's own containers (their outputs come after the body).
 * Body-out edges do not count: a per-item value is not visible outside its body.
 */
function upstreamOf(index: GraphIndex, edges: readonly ResolvedEdge[]) {
  const into = new Map<string, string[]>();
  const link = (from: string, to: string) => into.set(to, [...(into.get(to) ?? []), from]);
  for (const r of edges) if (r.kind !== "body-out") link(r.edge.source, r.edge.target);
  for (const [child, parent] of index.parentOf) link(parent, child);

  const memo = new Map<string, Set<string>>();
  return (nodeId: string): Set<string> => {
    const cached = memo.get(nodeId);
    if (cached) return cached;
    const seen = new Set<string>();
    const stack = [...(into.get(nodeId) ?? [])];
    for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
      if (seen.has(id)) continue;
      seen.add(id);
      stack.push(...(into.get(id) ?? []));
    }
    for (const c of containersOf(index, nodeId)) seen.delete(c);
    memo.set(nodeId, seen);
    return seen;
  };
}

interface Where {
  /** Node whose config holds the template; absent for workflow outputs. */
  nodeId?: string;
  output?: string;
}

/** Step 7: syntax, roots, node refs and ancestry for node configs and workflow outputs. */
export function checkExpressions(
  index: GraphIndex,
  edges: readonly ResolvedEdge[],
  exposedEnv: readonly string[],
  state: CompileState,
): void {
  const wf = index.workflow;
  const inputKeys = new Set(wf.inputs.map((i) => i.key));
  const upstream = upstreamOf(index, edges);
  const label = (w: Where) => (w.nodeId ? `Node '${w.nodeId}'` : `Output '${w.output}'`);

  const check = (value: JsonValue, where: Where) => {
    const { refs, errors } = extractJsonRefs(value);
    for (const err of errors) {
      state.error(
        new AgentLoomError({
          code: err.code,
          message: `${label(where)}: ${err.message}`,
          hint: err.hint,
          details: { ...err.details, ...where },
        }),
      );
    }
    for (const ref of refs) checkRef(ref, where);
  };

  const fail = (
    code: "EXPR_UNKNOWN_REF" | "EXPR_NOT_ANCESTOR",
    ref: JsonTemplateRef,
    where: Where,
    message: string,
  ) => {
    const details: JsonObject = { ...where, field: ref.field, ref: ref.segments.join(".") };
    state.error(
      compileError(code, `${label(where)}, ${ref.field || "value"}: ${message}`, details),
    );
  };

  const checkRef = (ref: JsonTemplateRef, where: Where) => {
    const first = ref.segments[0];
    const inBody = where.nodeId !== undefined && containersOf(index, where.nodeId).length > 0;
    switch (ref.root) {
      case "inputs":
        if (!inputKeys.has(String(first)))
          fail("EXPR_UNKNOWN_REF", ref, where, `no workflow input '${first}'`);
        return;
      case "vars":
        if (!Object.hasOwn(wf.vars, String(first)))
          fail("EXPR_UNKNOWN_REF", ref, where, `no variable '${first}'`);
        return;
      case "env":
        if (!exposedEnv.includes(String(first))) {
          fail("EXPR_UNKNOWN_REF", ref, where, `env.${first} is not in config.yaml exposedEnv`);
        }
        return;
      case "item":
      case "index":
        if (!inBody)
          fail("EXPR_UNKNOWN_REF", ref, where, `${ref.root} is only available inside "For each"`);
        return;
      case "nodes": {
        if (!index.nodes.has(ref.nodeId)) {
          fail("EXPR_UNKNOWN_REF", ref, where, `no node '${ref.nodeId}'`);
          return;
        }
        const meta = metaOf(index, ref.nodeId);
        if (meta && !meta.outputs[ref.port]) {
          fail("EXPR_UNKNOWN_REF", ref, where, `node '${ref.nodeId}' has no output '${ref.port}'`);
          return;
        }
        const visible = where.nodeId
          ? upstream(where.nodeId).has(ref.nodeId)
          : !index.parentOf.has(ref.nodeId);
        if (!visible) {
          fail(
            "EXPR_NOT_ANCESTOR",
            ref,
            where,
            `'${ref.nodeId}' does not run before this step; connect it first`,
          );
        }
        return;
      }
      case "run":
        return;
    }
  };

  for (const node of wf.nodes) if (!node.disabled) check(node.config, { nodeId: node.id });
  for (const out of wf.outputs ?? []) check(out.from, { output: out.key });
}
