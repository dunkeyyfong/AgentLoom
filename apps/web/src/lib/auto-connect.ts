import {
  checkPortCompatibility,
  type Edge,
  type NodeInstance,
  type Workflow,
} from "@agentloom/schema";
import { checkConnection, edgeId, type MetaLookup } from "./connect-rules.js";

export const CARD_WIDTH = 260;
export const CARD_HEIGHT = 120;
export const AUTO_CONNECT_PX = 120;
export const GRID = 16;

export const snap = (v: number) => Math.round(v / GRID) * GRID;

/** Distance from a point to a card's box (0 inside). */
function distance(p: { x: number; y: number }, n: NodeInstance): number {
  const dx = Math.max(n.position.x - p.x, 0, p.x - (n.position.x + CARD_WIDTH));
  const dy = Math.max(n.position.y - p.y, 0, p.y - (n.position.y + CARD_HEIGHT));
  return Math.hypot(dx, dy);
}

/**
 * The edge to add with a new node (§7.5): to/from the nearest card within 120 px, or from `from`
 * when given (palette click next to the selected node). A card left of the new node feeds it;
 * one to the right is fed by it. First compatible free port pair wins; none → no edge.
 */
export function autoConnect(
  doc: Pick<Workflow, "nodes" | "edges">,
  metaOf: MetaLookup,
  added: NodeInstance,
  opts: { from?: string } = {},
): Edge | undefined {
  let neighbour: NodeInstance | undefined;
  if (opts.from) neighbour = doc.nodes.find((n) => n.id === opts.from);
  else {
    let best = AUTO_CONNECT_PX;
    for (const n of doc.nodes) {
      if (n.id === added.id) continue;
      const d = distance(added.position, n);
      if (d <= best) {
        best = d;
        neighbour = n;
      }
    }
  }
  if (!neighbour) return undefined;
  const upstream = opts.from !== undefined || neighbour.position.x <= added.position.x;
  const [src, dst] = upstream ? [neighbour, added] : [added, neighbour];
  const srcMeta = metaOf(src.type);
  const dstMeta = metaOf(dst.type);
  if (!srcMeta || !dstMeta) return undefined;
  const withAdded = {
    nodes: [...doc.nodes.filter((n) => n.id !== added.id), added],
    edges: doc.edges,
  };
  for (const [outName, out] of Object.entries(srcMeta.outputs)) {
    for (const [inName, inp] of Object.entries(dstMeta.inputs)) {
      if (!checkPortCompatibility(out.type, inp.type).ok) continue;
      const taken = doc.edges.some((e) => e.target === dst.id && e.targetPort === inName);
      if (taken && !inp.multiple) continue;
      const c = { source: src.id, sourcePort: outName, target: dst.id, targetPort: inName };
      if (!checkConnection(withAdded, metaOf, c).ok) continue;
      return {
        id: edgeId(
          c,
          doc.edges.map((e) => e.id),
        ),
        ...c,
      };
    }
  }
  return undefined;
}
