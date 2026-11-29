import {
  AgentLoomError,
  checkPortCompatibility,
  type Edge,
  matchesPortType,
  type NodeInstance,
  type PortType,
  type Workflow,
} from "@agentloom/schema";
import type { NodeRegistry } from "../node-registry.js";

/** What the scheduler knows about finished nodes while a run executes. */
export interface RunState {
  /** Outputs by node id; a port missing from an object is inactive (branch not taken). */
  outputs: Map<string, Record<string, unknown> | undefined>;
  /** Nodes skipped because no live edge reached them. Disabled nodes are not in here. */
  skipped: Set<string>;
}

function describeValue(value: unknown): string {
  if (Array.isArray(value)) return "list";
  if (value === null) return "null";
  if (typeof value === "object")
    return (value as { kind?: unknown }).kind === "file" ? "file" : "json";
  return typeof value;
}

/** An edge carries a value unless its source was skipped or its port is inactive. */
export function isLive(edge: Edge, state: RunState, nodes: Map<string, NodeInstance>): boolean {
  if (nodes.get(edge.source)?.disabled) return true; // disabled = skipped with undefined outputs
  if (state.skipped.has(edge.source)) return false;
  const out = state.outputs.get(edge.source);
  return out !== undefined && Object.hasOwn(out, edge.sourcePort);
}

/**
 * Input values of `node` from its live incoming edges (execution-engine §2): auto-wrap and
 * run-time type checks per ADR-0009, arrays for `multiple` ports, edge order kept.
 */
export function gatherInputs(
  wf: Workflow,
  node: NodeInstance,
  registry: NodeRegistry,
  state: RunState,
  nodes: Map<string, NodeInstance>,
): Record<string, unknown> {
  const meta = registry.get(node.type)?.meta;
  const byPort = new Map<string, unknown[]>();
  for (const edge of wf.edges) {
    if (edge.target !== node.id || !isLive(edge, state, nodes)) continue;
    const to = meta?.inputs[edge.targetPort];
    const sourceNode = nodes.get(edge.source);
    const from = sourceNode && registry.get(sourceNode.type)?.meta.outputs[edge.sourcePort];
    let value = state.outputs.get(edge.source)?.[edge.sourcePort];
    if (to && from && value !== undefined) value = convert(edge, value, from.type, to.type);
    byPort.set(edge.targetPort, [...(byPort.get(edge.targetPort) ?? []), value]);
  }
  const inputs: Record<string, unknown> = {};
  for (const [port, values] of byPort) {
    inputs[port] = meta?.inputs[port]?.multiple ? values : values[0];
  }
  return inputs;
}

function convert(edge: Edge, value: unknown, from: PortType, to: PortType): unknown {
  const compat = checkPortCompatibility(from, to);
  if (!compat.ok) return value; // compile step 5 rejects these
  if (compat.runtimeCheck) {
    const v = to.startsWith("list<") && !Array.isArray(value) ? [value] : value;
    if (!matchesPortType(v, to)) {
      throw new AgentLoomError({
        code: "PORT_TYPE_MISMATCH",
        message: `Edge '${edge.id}': expected ${to}, got ${describeValue(value)}`,
        details: { edgeId: edge.id, expected: to, actual: describeValue(value) },
      });
    }
    return v;
  }
  return compat.wrap ? [value] : value;
}
