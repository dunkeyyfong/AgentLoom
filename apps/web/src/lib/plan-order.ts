import type { Workflow } from "@agentloom/schema";

/**
 * Step order shown on the cards (§9.1 ①). Same rule as the engine compiler (`plan-scopes.ts`):
 * repeatedly take the first ready node by canvas x, then y, then id. Top level only (containers
 * are M3). Disabled nodes keep their number like in the engine plan (the card hides the badge).
 * Nodes in a cycle get none.
 */
export function planOrder(doc: Pick<Workflow, "nodes" | "edges">): Map<string, number> {
  const members = doc.nodes.filter((n) => n.parentId === undefined);
  const ids = new Set(members.map((n) => n.id));
  const deps = new Map(members.map((n) => [n.id, new Set<string>()]));
  for (const e of doc.edges) {
    if (ids.has(e.source) && ids.has(e.target) && e.source !== e.target)
      deps.get(e.target)?.add(e.source);
  }
  let pending = [...members].sort(
    (a, b) => a.position.x - b.position.x || a.position.y - b.position.y || (a.id < b.id ? -1 : 1),
  );
  const done = new Set<string>();
  const order = new Map<string, number>();
  let n = 0;
  for (;;) {
    const next = pending.find((node) => [...(deps.get(node.id) ?? [])].every((d) => done.has(d)));
    if (!next) break;
    done.add(next.id);
    pending = pending.filter((node) => node !== next);
    order.set(next.id, ++n);
  }
  return order;
}
