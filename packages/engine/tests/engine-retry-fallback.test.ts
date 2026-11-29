import { sqliteSchema } from "@agentloom/db";
import type { RunEvent } from "@agentloom/schema";
import { asc, eq } from "drizzle-orm";
import fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";
import { node, workflow } from "./fixtures/build.js";
import { type Harness, harness } from "./fixtures/runtime.js";

let h: Harness;
afterEach(async () => {
  await h?.close();
});

const settle = async () => {
  for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r));
};

/** Starts a run and drives the fake clock until it is terminal. */
async function runWithClock(doc: { id: string }, extra: Record<string, unknown> = {}) {
  h.save(doc);
  const { runId } = await h.engine.start({
    workflowId: doc.id,
    inputs: {},
    trigger: "api",
    ...extra,
  });
  const draining = h.engine.drain();
  for (let i = 0; i < 200; i++) {
    await settle();
    const status = (await h.store.getRun(runId))?.status;
    if (status !== "queued" && status !== "running") break;
    // Jump exactly to the next timer, so measured waits are exact.
    const next = h.clock.dueTimes()[0];
    h.clock.advance(next === undefined ? 1 : Math.max(0, next - h.clock.now()));
  }
  await draining;
  return runId;
}

const attempts = (runId: string) =>
  h.db.db
    .select()
    .from(sqliteSchema.nodeRuns)
    .where(eq(sqliteSchema.nodeRuns.runId, runId))
    .orderBy(asc(sqliteSchema.nodeRuns.attempt))
    .all();

const events = (runId: string) => h.store.listEvents(runId);
const startGaps = (list: RunEvent[]) => {
  const at = list.flatMap((e) => (e.type === "node.started" ? [Date.parse(e.at)] : []));
  return at.slice(1).map((t, i) => t - (at[i] ?? 0));
};

const flaky = (config: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  workflow({ nodes: [{ ...node("f", "test.flaky@1", { config: config as never }), ...extra }] });

describe("retry (execution-engine §5)", () => {
  it("retries up to max, one node_runs row per attempt, then fails", async () => {
    h = harness();
    const runId = await runWithClock(
      flaky({ fails: 9 }, { retry: { max: 2, backoff: "fixed", baseMs: 100 } }),
    );
    expect(h.calls).toEqual(["f@1", "f@2", "f@3"]);
    expect(attempts(runId).map((r) => [r.attempt, r.status, r.errorCode])).toEqual([
      [1, "failed", "PROVIDER_UNAVAILABLE"],
      [2, "failed", "PROVIDER_UNAVAILABLE"],
      [3, "failed", "PROVIDER_UNAVAILABLE"],
    ]);
    const failed = (await events(runId)).flatMap((e) =>
      e.type === "node.failed" ? [e.willRetry] : [],
    );
    expect(failed).toEqual([true, true, false]);
    expect(await h.store.getRun(runId)).toMatchObject({
      status: "failed",
      errorCode: "PROVIDER_UNAVAILABLE",
    });
  });

  it("succeeds on a later attempt", async () => {
    h = harness();
    const runId = await runWithClock(flaky({ fails: 2 }));
    expect(h.calls).toEqual(["f@1", "f@2", "f@3"]);
    expect(await h.store.getRun(runId)).toMatchObject({ status: "succeeded" });
  });

  it.each([
    ["exponential + full jitter", { backoff: "exponential", baseMs: 1000 }, {}, 0.5, [500, 1000]],
    ["fixed", { backoff: "fixed", baseMs: 300 }, {}, 0.5, [300, 300]],
    ["capped at 60 s", { backoff: "exponential", baseMs: 50_000 }, {}, 1, [50_000, 60_000]],
    [
      "retryAfterMs wins",
      { backoff: "exponential", baseMs: 1000 },
      { retryAfterMs: 7000 },
      0.5,
      [7000, 7000],
    ],
  ])("waits between attempts: %s", async (_name, retry, err, random, gaps) => {
    h = harness({ random: () => random });
    h.engine = h.newEngine({ random: () => random });
    const runId = await runWithClock(flaky({ fails: 2, ...err }, { retry: { max: 2, ...retry } }));
    expect(startGaps(await events(runId))).toEqual(gaps);
  });

  it.each([
    ["not retryable", { fails: 9, retryable: false }, {}],
    ["class not in `on`", { fails: 9, errorClass: "quota" }, {}],
    ["max 0", { fails: 9 }, { retry: { max: 0 } }],
    ["no class (e.g. a config error)", { fails: 9, code: "NODE_CONFIG_INVALID" }, {}],
  ])("does not retry: %s", async (_name, config, extra) => {
    h = harness();
    await runWithClock(flaky(config, extra));
    expect(h.calls).toEqual(["f@1"]);
  });

  it("uses node.retry over defaults.retry", async () => {
    h = harness();
    const doc = {
      ...flaky({ fails: 9 }, { retry: { max: 1, baseMs: 1 } }),
      defaults: { retry: { max: 0 } },
    };
    await runWithClock(doc);
    expect(h.calls).toEqual(["f@1", "f@2"]);
  });

  it("stops waiting and cancels the run when cancelled during a backoff", async () => {
    h = harness();
    const doc = flaky({ fails: 9 }, { retry: { max: 3, backoff: "fixed", baseMs: 30_000 } });
    h.save(doc);
    const { runId } = await h.engine.start({ workflowId: doc.id, inputs: {}, trigger: "api" });
    const draining = h.engine.drain();
    await settle();
    expect(h.calls).toEqual(["f@1"]);
    await h.engine.cancel(runId);
    await draining;
    expect(h.calls).toEqual(["f@1"]);
    expect(await h.store.getRun(runId)).toMatchObject({ status: "cancelled" });
  });
});

describe("provider fallback (execution-engine §5)", () => {
  const model = (
    config: Record<string, unknown>,
    provider: { ref: string; fallback?: string[] },
    retry = { max: 1, backoff: "fixed", baseMs: 10 },
  ) =>
    workflow({
      nodes: [{ ...node("m", "test.model@1", { config: config as never }), provider, retry }],
      outputs: [{ key: "out", type: "text", from: "{{ nodes.m.output.text }}" }],
    });

  it("moves to the next model once retries are used up, recording provider_used", async () => {
    h = harness();
    const doc = model({ failFor: ["a:1"] }, { ref: "a:1", fallback: ["b:2", "c:3"] });
    const runId = await runWithClock(doc);
    expect(h.calls).toEqual(["m@a:1", "m@a:1", "m@b:2"]);
    expect(attempts(runId).map((r) => [r.attempt, r.status, r.providerUsed])).toEqual([
      [1, "failed", "a:1"],
      [2, "failed", "a:1"],
      [3, "succeeded", "b:2"],
    ]);
    expect((await h.store.getRun(runId))?.outputs).toEqual({ out: "b:2" });
    // A fallback result is not cached for the primary model's key.
    expect(h.db.db.select().from(sqliteSchema.cache).all()).toEqual([]);
  });

  it("caches a result of the primary model", async () => {
    h = harness();
    await runWithClock(model({}, { ref: "a:1", fallback: ["b:2"] }));
    expect(h.db.db.select().from(sqliteSchema.cache).all()).toHaveLength(1);
  });

  it("skips retries for a non-retryable provider error and goes straight to the fallback", async () => {
    h = harness();
    await runWithClock(
      model({ failFor: ["a:1"], code: "PROVIDER_AUTH" }, { ref: "a:1", fallback: ["b:2"] }),
    );
    expect(h.calls).toEqual(["m@a:1", "m@b:2"]);
  });

  it("fails when every model fails, and does not fall back on other errors", async () => {
    h = harness();
    const all = await runWithClock(
      model({ failFor: ["a:1", "b:2"] }, { ref: "a:1", fallback: ["b:2"] }),
    );
    expect(h.calls).toEqual(["m@a:1", "m@a:1", "m@b:2", "m@b:2"]);
    expect(
      (await events(all))
        .filter((e) => e.type === "node.failed")
        .map((e) => "willRetry" in e && e.willRetry),
    ).toEqual([true, true, true, false]);
    h.calls.length = 0;
    const other = model(
      { failFor: ["a:1"], code: "CLI_FAILED" },
      { ref: "a:1", fallback: ["b:2"] },
    );
    await runWithClock({ ...other, id: "other-wf" });
    expect(h.calls).toEqual(["m@a:1"]);
  });

  it("resolves the default model for ctx.model", async () => {
    h = harness();
    const doc = { ...model({}, { ref: "default" }), defaults: { model: "d:1" } };
    const runId = await runWithClock(doc);
    expect(h.calls).toEqual(["m@d:1"]);
    expect(attempts(runId)[0]?.providerUsed).toBe("d:1");
  });
});

describe("resume after a crash mid-node", () => {
  it("continues with the next attempt number instead of reusing attempt 1", async () => {
    h = harness();
    const doc = flaky({ fails: 0 });
    h.save(doc);
    const { runId } = await h.engine.start({ workflowId: doc.id, inputs: {}, trigger: "api" });
    await h.queue.lease("dead-worker", 60_000);
    await h.store.setRunStatus(runId, "running");
    await h.store.startNodeRun({ id: "left-running", runId, nodeId: "f", attempt: 1 });
    h.clock.advance(60_001);
    await h.engine.drain();
    expect(h.calls).toEqual(["f@2"]);
    expect(await h.store.getRun(runId)).toMatchObject({ status: "succeeded" });
  });
});

describe("retry counts (property)", () => {
  it("calls = min(failures, max) + 1 and the run succeeds iff failures ≤ max", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 4 }),
        fc.integer({ min: 0, max: 6 }),
        async (max, fails) => {
          h = harness();
          try {
            const runId = await runWithClock(
              flaky({ fails }, { retry: { max, backoff: "fixed", baseMs: 1 } }),
            );
            expect(h.calls).toHaveLength(Math.min(fails, max) + 1);
            expect((await h.store.getRun(runId))?.status).toBe(
              fails <= max ? "succeeded" : "failed",
            );
          } finally {
            await h.close();
          }
        },
      ),
      { numRuns: 40 },
    );
  });
});
