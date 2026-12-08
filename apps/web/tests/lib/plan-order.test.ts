import type { Workflow } from "@agentloom/schema";
import { describe, expect, it } from "vitest";
import { planOrder } from "../../src/lib/plan-order.js";
import fixture from "../fixtures/plan-order.json" with { type: "json" };

type Case = (typeof fixture.cases)[number];

const docOf = (c: Case): Pick<Workflow, "nodes" | "edges"> => ({
  nodes: c.nodes.map((n) => ({
    id: n.id,
    type: n.type as Workflow["nodes"][number]["type"],
    position: { x: n.x, y: n.y },
    config: {},
    ...("disabled" in n && n.disabled ? { disabled: true } : {}),
  })),
  edges: c.edges.map(([from = "", to = ""], i) => {
    const [source = "", sourcePort = ""] = from.split(".");
    const [target = "", targetPort = ""] = to.split(".");
    return { id: `e${i}`, source, sourcePort, target, targetPort };
  }),
});

describe("planOrder (same cases as the engine compiler, tests/fixtures/plan-order.json)", () => {
  it.each(fixture.cases.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    const order = planOrder(docOf(c));
    expect([...order.entries()].sort((a, b) => a[1] - b[1]).map(([id]) => id)).toEqual(c.order);
  });

  it("gives no number to nodes in a cycle and ignores children of containers", () => {
    const c = fixture.cases[0] as Case;
    const doc = docOf(c);
    doc.edges.push({
      id: "back",
      source: "save",
      sourcePort: "file",
      target: "input",
      targetPort: "x",
    });
    doc.nodes.push({
      id: "child",
      type: "ai.prompt@1",
      position: { x: -999, y: 0 },
      config: {},
      parentId: "ask",
    });
    expect(planOrder(doc).size).toBe(0);
    doc.edges.pop();
    expect(planOrder(doc).has("child")).toBe(false);
    expect(
      planOrder({
        nodes: doc.nodes,
        edges: [
          ...doc.edges,
          { id: "self", source: "ask", sourcePort: "text", target: "ask", targetPort: "text" },
        ],
      }).get("ask"),
    ).toBe(2);
  });
});
