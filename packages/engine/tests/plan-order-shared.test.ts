import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { compileWorkflow, isCompileErrors } from "../src/compile-workflow.js";
import { edge, node, workflow } from "./fixtures/build.js";
import { fakeRegistry } from "./fixtures/registry.js";

// The Studio draws step numbers with its own copy of the ordering rule (apps/web/src/lib/plan-order.ts);
// this file keeps both in step (studio-ui.md §9.1, §22).
const fixture = JSON.parse(
  readFileSync(
    fileURLToPath(new URL("../../../apps/web/tests/fixtures/plan-order.json", import.meta.url)),
    "utf8",
  ),
) as {
  cases: {
    name: string;
    nodes: { id: string; type: string; x: number; y: number; disabled?: boolean }[];
    edges: [string, string][];
    order: string[];
  }[];
};

describe("plan order shared with the Studio", () => {
  it.each(fixture.cases.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    const doc = workflow({
      nodes: c.nodes.map((n) =>
        node(n.id, n.type, {
          x: n.x,
          y: n.y,
          config: n.type === "ai.prompt@1" ? { prompt: "hi" } : {},
          ...(n.disabled ? { disabled: true } : {}),
        }),
      ),
      edges: c.edges.map(([from, to], i) => edge(`e${i}`, from, to)),
    });
    const plan = compileWorkflow(doc, fakeRegistry());
    if (isCompileErrors(plan)) throw new Error(plan.map((e) => e.message).join("\n"));
    expect(plan.steps.map((s) => s.nodeId)).toEqual(c.order);
  });
});
