import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { edge, node, workflow } from "./fixtures/build.js";
import { harness } from "./fixtures/runtime.js";

/** Random DAG plus a node to re-run from; pairs oriented low → high (no filter). */
const scenario = fc.integer({ min: 1, max: 12 }).chain((n) =>
  fc.record({
    n: fc.constant(n),
    from: fc.nat(n - 1),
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

describe("rerunFrom on random DAGs (property)", () => {
  it("runs exactly the chosen node and its downstream nodes, in plan order", async () => {
    await fc.assert(
      fc.asyncProperty(scenario, async ({ n, from, links }) => {
        const h = harness();
        try {
          const doc = workflow({
            nodes: Array.from({ length: n }, (_, i) => node(`n${i}`, "test.tick@1", { x: i })),
            edges: links.map(([a, b], k) => edge(`e${k}`, `n${a}.out`, `n${b}.in`)),
          });
          h.save(doc);
          const { runId } = await h.engine.start({
            workflowId: doc.id,
            inputs: {},
            trigger: "sdk",
          });
          await h.engine.drain();
          const fullOrder = [...h.calls];

          const downstream = new Set([from]);
          for (const [a, b] of links.sort((x, y) => x[0] - y[0]))
            if (downstream.has(a)) downstream.add(b);
          h.calls.length = 0;
          const re = await h.engine.rerunFrom(runId, `n${from}`);
          await h.engine.drain();
          expect(h.calls).toEqual(fullOrder.filter((id) => downstream.has(Number(id.slice(1)))));
          expect((await h.store.getRun(re.runId))?.status).toBe("succeeded");
        } finally {
          await h.close();
        }
      }),
      { numRuns: 60 },
    );
  });
});
