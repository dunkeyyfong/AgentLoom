import { checkPortCompatibility, type Edge, type PortSpec } from "@agentloom/schema";
import { compileError } from "../compile-error.js";
import { suggestConverter } from "../port-converters.js";
import type { CompileState } from "./compile-state.js";
import { containersOf, type GraphIndex, metaOf } from "./graph-index.js";

/**
 * An edge that passed the structure checks.
 * - `regular`: an outer output → an outer input, within a scope or from an outer scope inward;
 * - `body-in`: a container's body output (`item`, `index`) → a node inside it;
 * - `body-out`: a direct child → its container's body input (`result`).
 */
export interface ResolvedEdge {
  edge: Edge;
  kind: "regular" | "body-in" | "body-out";
  from: PortSpec;
  to: PortSpec;
}

function invalid(
  state: CompileState,
  edge: Edge,
  reason: string,
  message: string,
  extra: Record<string, string> = {},
): undefined {
  state.error(
    compileError("GRAPH_INVALID", `Edge '${edge.id}': ${message}`, {
      edgeId: edge.id,
      reason,
      ...extra,
    }),
  );
  return undefined;
}

/** Classifies one edge per ADR-0010, or reports why it is invalid. */
function resolve(index: GraphIndex, edge: Edge, state: CompileState): ResolvedEdge | undefined {
  for (const id of [edge.source, edge.target]) {
    if (!index.nodes.has(id)) {
      return invalid(state, edge, "dangling_edge", `node '${id}' does not exist`, { nodeId: id });
    }
  }
  const src = metaOf(index, edge.source);
  const dst = metaOf(index, edge.target);
  if (!src || !dst) return undefined; // NODE_TYPE_MISSING already reported

  const targetContainers = containersOf(index, edge.target);
  const sourceScope = index.parentOf.get(edge.source);
  const unknownPort = (nodeId: string, port: string) =>
    invalid(state, edge, "unknown_port", `node '${nodeId}' has no port '${port}'`, {
      nodeId,
      port,
    });

  const bodyOut = src.body?.outputs[edge.sourcePort];
  if (bodyOut && targetContainers.includes(edge.source)) {
    const to = dst.inputs[edge.targetPort];
    if (!to) return unknownPort(edge.target, edge.targetPort);
    return { edge, kind: "body-in", from: bodyOut, to };
  }
  const bodyIn = dst.body?.inputs[edge.targetPort];
  if (bodyIn && sourceScope === edge.target) {
    const from = src.outputs[edge.sourcePort];
    if (!from) return unknownPort(edge.source, edge.sourcePort);
    return { edge, kind: "body-out", from, to: bodyIn };
  }

  const from = src.outputs[edge.sourcePort];
  if (!from) return unknownPort(edge.source, edge.sourcePort);
  const to = dst.inputs[edge.targetPort];
  if (!to) return unknownPort(edge.target, edge.targetPort);
  const visible = sourceScope === undefined || targetContainers.includes(sourceScope);
  if (!visible || targetContainers.includes(edge.source)) {
    return invalid(
      state,
      edge,
      "edge_crosses_scope",
      `'${edge.source}' cannot connect to '${edge.target}': a step inside "For each" can only reach steps in the same body, and its container only through the body ports`,
    );
  }
  return { edge, kind: "regular", from, to };
}

/**
 * Step 4 (edge part) and step 5: edge structure, at most one edge per input port unless
 * `multiple`, and port type compatibility (ADR-0009). Returns the edges later steps can trust.
 */
export function checkEdges(index: GraphIndex, state: CompileState): ResolvedEdge[] {
  const resolved: ResolvedEdge[] = [];
  for (const edge of index.workflow.edges) {
    const r = resolve(index, edge, state);
    if (r) resolved.push(r);
  }

  const byPort = new Map<string, ResolvedEdge[]>();
  for (const r of resolved) {
    const key = `${r.edge.target}\u0000${r.edge.targetPort}`;
    byPort.set(key, [...(byPort.get(key) ?? []), r]);
  }
  for (const group of byPort.values()) {
    const first = group[0];
    if (!first || group.length < 2 || first.to.multiple) continue;
    state.error(
      compileError(
        "GRAPH_INVALID",
        `Node '${first.edge.target}': port '${first.edge.targetPort}' accepts one connection, has ${group.length}`,
        {
          nodeId: first.edge.target,
          port: first.edge.targetPort,
          edgeIds: group.map((g) => g.edge.id),
          reason: "port_has_many_edges",
        },
      ),
    );
  }

  for (const r of resolved) {
    if (checkPortCompatibility(r.from.type, r.to.type).ok) continue;
    const converter = suggestConverter(r.from.type, r.to.type);
    state.error(
      compileError(
        "PORT_TYPE_MISMATCH",
        `Edge '${r.edge.id}': ${r.from.type} cannot connect to ${r.to.type}`,
        {
          edgeId: r.edge.id,
          expected: r.to.type,
          actual: r.from.type,
          ...(converter ? { converter } : {}),
        },
        converter ? `Put a ${converter} node between them.` : undefined,
      ),
    );
  }
  return resolved;
}

/** Step 6: required inputs are connected, or set in the config under the port name. */
export function checkRequiredInputs(
  index: GraphIndex,
  edges: readonly ResolvedEdge[],
  state: CompileState,
): void {
  const connected = new Set(edges.map((r) => `${r.edge.target}\u0000${r.edge.targetPort}`));
  for (const node of index.workflow.nodes) {
    const meta = metaOf(index, node.id);
    if (!meta || node.disabled) continue;
    const ports: [string, PortSpec, boolean][] = [
      ...Object.entries(meta.inputs).map(([p, s]): [string, PortSpec, boolean] => [p, s, true]),
      ...Object.entries(meta.body?.inputs ?? {}).map(([p, s]): [string, PortSpec, boolean] => [
        p,
        s,
        false,
      ]),
    ];
    for (const [port, spec, configurable] of ports) {
      if (!spec.required || connected.has(`${node.id}\u0000${port}`)) continue;
      const v = node.config[port];
      if (configurable && v !== undefined && v !== null && v !== "") continue;
      state.error(
        compileError("PORT_REQUIRED", `Node '${node.id}': input '${port}' is not connected`, {
          nodeId: node.id,
          port,
        }),
      );
    }
  }
}
