import type { ModelRef } from "@agentloom/schema";
import { compileError } from "../compile-error.js";
import type { CompileOptions } from "../compile-options.js";
import type { ExecutionPlan, PlanStep } from "../execution-plan.js";
import type { ResolvedEdge } from "./check-edges.js";
import type { CompileState } from "./compile-state.js";
import { type GraphIndex, metaOf, projectToScope } from "./graph-index.js";

/**
 * Step 4 (order part): a Kahn topological sort per scope (top level, then each container body).
 * Every edge counts in the innermost scope that holds both of its ends, after projecting each end
 * onto that scope; body-in/body-out edges project onto their container and so drop out. Ties go
 * to canvas x, then y, then id. A leftover set is a `GRAPH_CYCLE`.
 */
export function planScopes(
  index: GraphIndex,
  edges: readonly ResolvedEdge[],
  opts: CompileOptions,
  state: CompileState,
): ExecutionPlan {
  const wf = index.workflow;
  const version = opts.version ?? 0;

  const resourcesOf = (nodeId: string): string[] => {
    const node = index.nodes.get(nodeId);
    const own = metaOf(index, nodeId)?.resources ?? [];
    const ref = node?.provider?.ref;
    const model: ModelRef | undefined =
      ref === "default" ? (wf.defaults?.model ?? opts.defaultModel) : ref;
    const extra = model && opts.providerResources ? opts.providerResources(model) : [];
    return [...new Set([...own, ...extra])];
  };

  const plan = (scope: string | undefined): ExecutionPlan => {
    const members = wf.nodes.filter((n) => index.parentOf.get(n.id) === scope);
    const deps = new Map(members.map((n) => [n.id, new Set<string>()]));
    for (const r of edges) {
      const a = projectToScope(index, r.edge.source, scope);
      const b = projectToScope(index, r.edge.target, scope);
      if (a !== undefined && b !== undefined && a !== b) deps.get(b)?.add(a);
    }

    const rank = (a: (typeof members)[number], b: (typeof members)[number]) =>
      a.position.x - b.position.x || a.position.y - b.position.y || (a.id < b.id ? -1 : 1);
    const steps: PlanStep[] = [];
    const done = new Set<string>();
    let pending = [...members].sort(rank);
    for (;;) {
      const next = pending.find((n) => [...(deps.get(n.id) ?? [])].every((d) => done.has(d)));
      if (!next) break;
      steps.push({
        nodeId: next.id,
        order: steps.length + 1,
        dependsOn: [...(deps.get(next.id) ?? [])].sort(),
        resources: resourcesOf(next.id),
      });
      done.add(next.id);
      pending = pending.filter((n) => n !== next);
    }
    if (pending.length > 0) {
      const ids = pending.map((n) => n.id).sort();
      state.error(
        compileError("GRAPH_CYCLE", `These steps are connected in a loop: ${ids.join(", ")}`, {
          nodeId: ids[0] ?? "",
          nodeIds: ids,
          ...(scope === undefined ? {} : { parentId: scope }),
        }),
      );
    }

    const subgraphs: Record<string, ExecutionPlan> = {};
    for (const n of members) if (metaOf(index, n.id)?.body) subgraphs[n.id] = plan(n.id);
    return { workflowId: wf.id, version, steps, subgraphs };
  };

  return plan(undefined);
}
