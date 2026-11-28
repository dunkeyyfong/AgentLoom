import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { compileWorkflow, isCompileErrors } from "../src/compile-workflow.js";
import { edge, node, workflow } from "./fixtures/build.js";
import { fakeRegistry } from "./fixtures/registry.js";

const registry = fakeRegistry();

/** Random DAG: node i may feed node j only when i < j; canvas positions are random. */
const dag = fc.integer({ min: 1, max: 25 }).chain((n) =>
  fc.record({
    positions: fc.array(
      fc.record({ x: fc.integer({ min: 0, max: 5 }), y: fc.integer({ min: 0, max: 5 }) }),
      {
        minLength: n,
        maxLength: n,
      },
    ),
    // Any pair, then oriented low → high and de-duplicated: always a DAG, no filter to starve.
    links: fc.array(fc.tuple(fc.nat(n - 1), fc.nat(n - 1)), { maxLength: n * 3 }).map((pairs) => {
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

describe("compileWorkflow on random DAGs (property)", () => {
  it("plans every node exactly once, after all of its dependencies", () => {
    fc.assert(
      fc.property(dag, ({ positions, links }) => {
        const id = (i: number) => `n${i}`;
        const doc = workflow({
          nodes: positions.map((p, i) => node(id(i), "logic.merge@1", p)),
          edges: links.map(([a, b], k) => edge(`e${k}`, `${id(a)}.out`, `${id(b)}.in`)),
        });
        const plan = compileWorkflow(doc, registry);
        if (isCompileErrors(plan)) throw new Error(plan.map((e) => e.message).join("\n"));

        const seq = plan.steps.map((s) => s.nodeId);
        expect([...seq].sort()).toEqual(positions.map((_, i) => id(i)).sort());
        const at = new Map(seq.map((nid, i) => [nid, i]));
        for (const [a, b] of links) expect(at.get(id(a))).toBeLessThan(at.get(id(b)) ?? -1);
        for (const s of plan.steps) {
          expect(s.order).toBe((at.get(s.nodeId) ?? 0) + 1);
          for (const d of s.dependsOn) expect(at.get(d)).toBeLessThan(at.get(s.nodeId) ?? -1);
        }
      }),
      { numRuns: 300 },
    );
  });

  it("is deterministic: the same document always gives the same plan", () => {
    fc.assert(
      fc.property(dag, ({ positions, links }) => {
        const doc = workflow({
          nodes: positions.map((p, i) => node(`n${i}`, "logic.merge@1", p)),
          edges: links.map(([a, b], k) => edge(`e${k}`, `n${a}.out`, `n${b}.in`)),
        });
        expect(compileWorkflow(doc, registry)).toEqual(
          compileWorkflow(structuredClone(doc), registry),
        );
      }),
      { numRuns: 100 },
    );
  });
});
