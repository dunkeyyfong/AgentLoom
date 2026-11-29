import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { compileWorkflow, isCompileErrors } from "../src/compile-workflow.js";
import { edge, node, workflow } from "./fixtures/build.js";
import { harness, runtimeRegistry, runtimeTypes } from "./fixtures/runtime.js";

/** Random DAG of tick nodes: pairs are oriented low → high, so there is never a cycle. */
const dag = fc.integer({ min: 1, max: 15 }).chain((n) =>
  fc.record({
    n: fc.constant(n),
    links: fc.array(fc.tuple(fc.nat(n - 1), fc.nat(n - 1)), { maxLength: n * 2 }).map((pairs) => {
      const seen = new Map<string, [number, number]>();
      for (const [a, b] of pairs) {
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        if (lo !== hi) seen.set(`${lo}-${hi}`, [lo, hi]);
      }
      return [...seen.values()];
    }),
  }),
);

describe("engine on random DAGs (property)", () => {
  it("runs every node exactly once, in plan order", async () => {
    await fc.assert(
      fc.asyncProperty(dag, async ({ n, links }) => {
        const h = harness();
        try {
          const doc = workflow({
            nodes: Array.from({ length: n }, (_, i) =>
              node(`n${i}`, "test.tick@1", { x: (i * 7) % 5 }),
            ),
            edges: links.map(([a, b], k) => edge(`e${k}`, `n${a}.out`, `n${b}.in`)),
          });
          h.save(doc);
          const { runId } = await h.engine.start({
            workflowId: doc.id,
            inputs: {},
            trigger: "sdk",
          });
          await h.engine.drain();
          expect((await h.store.getRun(runId))?.status).toBe("succeeded");
          const plan = compileWorkflow(doc, runtimeRegistry(runtimeTypes([])));
          if (isCompileErrors(plan)) throw new Error("plan expected");
          expect(h.calls).toEqual(plan.steps.map((s) => s.nodeId));
        } finally {
          await h.close();
        }
      }),
      { numRuns: 60 },
    );
  });
});
