import {
  checkPortCompatibility,
  type Edge,
  type NodeDefinitionMeta,
  type PortSpec,
  type Workflow,
} from "@agentloom/schema";

export type MetaLookup = (typeRef: string) => NodeDefinitionMeta | undefined;

/** A port of a node instance, or undefined when the node or its type is unknown. */
export function portOf(
  doc: Pick<Workflow, "nodes">,
  metaOf: MetaLookup,
  nodeId: string,
  side: "inputs" | "outputs",
  port: string,
): PortSpec | undefined {
  const node = doc.nodes.find((n) => n.id === nodeId);
  return node ? metaOf(node.type)?.[side][port] : undefined;
}

export interface Connection {
  source: string;
  sourcePort: string;
  target: string;
  targetPort: string;
}

export type ConnectCheck =
  | { ok: true; replaces?: string }
  | { ok: false; reason: "self" | "unknown" | "incompatible" | "cycle" | "duplicate" };

/** Whether `target` can reach `source` already (a new edge source → target would close a loop). */
function reaches(edges: readonly Edge[], from: string, to: string): boolean {
  const seen = new Set<string>();
  const stack = [from];
  while (stack.length > 0) {
    const id = stack.pop() as string;
    if (id === to) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const e of edges) if (e.source === id) stack.push(e.target);
  }
  return false;
}

/**
 * Connecting rules (§8.5): compatible types only (`checkPortCompatibility`, never reimplemented),
 * no self-loops, no cycles. A single (non-`multiple`) input that is taken gets its old edge replaced.
 */
export function checkConnection(
  doc: Pick<Workflow, "nodes" | "edges">,
  metaOf: MetaLookup,
  c: Connection,
): ConnectCheck {
  if (c.source === c.target) return { ok: false, reason: "self" };
  const out = portOf(doc, metaOf, c.source, "outputs", c.sourcePort);
  const inp = portOf(doc, metaOf, c.target, "inputs", c.targetPort);
  if (!out || !inp) return { ok: false, reason: "unknown" };
  if (!checkPortCompatibility(out.type, inp.type).ok) return { ok: false, reason: "incompatible" };
  const existing = doc.edges.filter((e) => e.target === c.target && e.targetPort === c.targetPort);
  if (existing.some((e) => e.source === c.source && e.sourcePort === c.sourcePort))
    return { ok: false, reason: "duplicate" };
  const replaced = inp.multiple ? undefined : existing[0];
  const remaining = replaced ? doc.edges.filter((e) => e !== replaced) : doc.edges;
  if (reaches(remaining, c.target, c.source)) return { ok: false, reason: "cycle" };
  return replaced ? { ok: true, replaces: replaced.id } : { ok: true };
}

/** Edge id: `e_<source>_<sourcePort>_<target>_<targetPort>`, unique with a suffix. */
export function edgeId(c: Connection, taken: Iterable<string>): string {
  const used = new Set(taken);
  const base = `e_${c.source}_${c.sourcePort}_${c.target}_${c.targetPort}`;
  if (!used.has(base)) return base;
  for (let i = 2; ; i++) if (!used.has(`${base}_${i}`)) return `${base}_${i}`;
}
