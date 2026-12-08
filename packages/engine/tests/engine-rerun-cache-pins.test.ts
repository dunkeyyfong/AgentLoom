import { sqliteSchema } from "@agentloom/db";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { edge, node, workflow } from "./fixtures/build.js";
import { type Harness, harness } from "./fixtures/runtime.js";

let h: Harness;
afterEach(async () => {
  await h.close();
});

const rows = (runId: string) =>
  h.db.db.select().from(sqliteSchema.nodeRuns).where(eq(sqliteSchema.nodeRuns.runId, runId)).all();
const statuses = (runId: string) =>
  Object.fromEntries(rows(runId).map((r) => [r.nodeId, r.status]));

async function start(doc: { id: string }, extra: Record<string, unknown> = {}) {
  const { runId } = await h.engine.start({
    workflowId: doc.id,
    inputs: {},
    trigger: "manual",
    ...extra,
  });
  await h.engine.drain();
  return runId;
}

/** src → mid → save; `mid` is the node that fails in version 1. */
const chain = (midType: string) =>
  workflow({
    nodes: [
      node("src", "input.text@1", { config: { value: "hello" } }),
      node("mid", midType, { x: 1 }),
      node("save", "file.save@1", { x: 2 }),
    ],
    edges: [edge("e1", "src.text", "mid.text"), edge("e2", "mid.text", "save.content")],
    outputs: [{ key: "out", type: "any", from: "{{ nodes.save.output.saved }}" }],
  });

describe("rerunFrom (execution-engine §4)", () => {
  it("re-runs from the failed node only, reusing earlier results", async () => {
    h = harness();
    const broken = chain("test.boom@1");
    h.save(broken);
    const failed = await start(broken);
    expect(await h.store.getRun(failed)).toMatchObject({ status: "failed" });

    h.save(chain("ai.upper@1"), { draft: true }); // the user fixes the step in the draft
    h.calls.length = 0;
    const { runId } = await h.engine.rerunFrom(failed, "mid", { version: "draft" });
    await h.engine.drain();
    expect(h.calls).toEqual(["mid", "save"]);
    expect(await h.store.getRun(runId)).toMatchObject({
      status: "succeeded",
      version: 0,
      outputs: { out: "HELLO" },
    });
    expect(statuses(runId)).toEqual({ src: "cached", mid: "succeeded", save: "succeeded" });
    const events = await h.store.listEvents(runId);
    expect(events.slice(0, 2).map((e) => e.type)).toEqual(["run.started", "node.cached"]);
    expect(events.filter((e) => e.type === "run.started")).toHaveLength(1);
  });

  it("persists the selected stop step and leaves later steps pending", async () => {
    h = harness();
    const doc = chain("ai.upper@1");
    h.save(doc);
    const { runId } = await h.engine.start({
      workflowId: doc.id,
      inputs: {},
      trigger: "manual",
      stopAfter: "mid",
    });
    expect(await h.store.getRun(runId)).toMatchObject({ status: "queued", stopAfter: "mid" });
    await h.engine.drain();
    expect(h.calls).toEqual(["src", "mid"]);
    expect(statuses(runId)).toEqual({ src: "succeeded", mid: "succeeded" });
    expect(await h.store.getRun(runId)).toMatchObject({ status: "succeeded", stopAfter: "mid" });
    expect((await h.store.getRun(runId))?.outputs).toBeUndefined();
    await expect(
      h.engine.start({
        workflowId: doc.id,
        inputs: {},
        trigger: "manual",
        stopAfter: "missing",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("reuses upstream results without copying any node beyond the stop step", async () => {
    h = harness();
    const doc = chain("ai.upper@1");
    h.save({ ...doc, nodes: doc.nodes.map((step) => ({ ...step, cache: false })) });
    const full = await start(doc);
    h.calls.length = 0;
    const { runId } = await h.engine.rerunFrom(full, "src", { stopAfter: "src" });
    await h.engine.drain();
    expect(statuses(runId)).toEqual({ src: "succeeded" });
    await expect(h.engine.rerunFrom(full, "mid", { stopAfter: "src" })).rejects.toMatchObject({
      code: "INPUT_INVALID",
    });
    const partial = await h.engine.rerunFrom(full, "mid", { stopAfter: "mid" });
    await h.engine.drain();
    expect(statuses(partial.runId)).toEqual({ src: "cached", mid: "succeeded" });
    expect(h.calls).toEqual(["src", "mid"]);
  });

  it("replaces upstream outputs with overrides and keeps skipped branches skipped", async () => {
    h = harness();
    const doc = workflow({
      nodes: [
        node("src", "input.text@1", { config: { value: "a" } }),
        node("if", "logic.if@1", { x: 1, config: { cond: true } }),
        node("yes", "ai.upper@1", { x: 2 }),
        node("no", "ai.upper@1", { x: 2, y: 1 }),
        node("save", "file.save@1", { x: 3 }),
      ],
      edges: [
        edge("e1", "src.text", "if.value"),
        edge("e2", "if.true", "yes.text"),
        edge("e3", "if.false", "no.text"),
        edge("e4", "src.text", "save.content"),
      ],
      outputs: [{ key: "saved", type: "any", from: "{{ nodes.save.output.saved }}" }],
    });
    h.save(doc);
    const first = await start(doc);
    h.calls.length = 0;
    const { runId } = await h.engine.rerunFrom(first, "save", {
      overrides: { src: { text: "đã sửa" } },
    });
    await h.engine.drain();
    expect(h.calls).toEqual(["save"]);
    expect((await h.store.getRun(runId))?.outputs).toEqual({ saved: "đã sửa" });
    expect(statuses(runId)).toMatchObject({
      src: "cached",
      if: "cached",
      yes: "cached",
      no: "skipped",
    });
  });

  it("runs upstream nodes that never finished, and lets an override stand in for one", async () => {
    h = harness();
    const doc = chain("test.boom@1");
    h.save(doc);
    const failed = await start(doc);
    h.calls.length = 0;
    const { runId } = await h.engine.rerunFrom(failed, "save", {
      overrides: { mid: { text: "manual" } },
    });
    await h.engine.drain();
    expect(h.calls).toEqual(["save"]);
    expect((await h.store.getRun(runId))?.outputs).toEqual({ out: "manual" });
  });

  it("rejects unknown runs and nodes, and bad overrides", async () => {
    h = harness();
    const doc = chain("ai.upper@1");
    h.save(doc);
    const run = await start(doc);
    await expect(h.engine.rerunFrom("ghost", "mid")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(h.engine.rerunFrom(run, "nope")).rejects.toMatchObject({
      code: "NOT_FOUND",
      details: { nodeId: "nope" },
    });
    await expect(
      h.engine.rerunFrom(run, "mid", {
        overrides: { ghost: {}, save: { saved: 1 }, src: { nope: "x", text: 3 } },
      }),
    ).rejects.toMatchObject({
      code: "INPUT_INVALID",
      details: {
        issues: [
          { key: "ghost", message: "Unknown node" },
          { key: "save", message: expect.stringContaining("runs again") },
          { key: "src.nope", message: "Unknown output" },
          { key: "src.text", message: "Expected text" },
        ],
      },
    });
  });
});

describe("output cache (execution-engine §4)", () => {
  const doc = () =>
    workflow({
      inputs: [{ key: "name", type: "text" }],
      nodes: [
        node("up", "ai.upper@1", { config: { text: "{{ inputs.name }}" } }),
        node("rand", "test.random@1", { y: 1 }),
        node("save", "file.save@1", { x: 1 }),
        node("nocache", "ai.upper@1", { x: 1, y: 1 }),
      ],
      edges: [edge("e1", "up.text", "save.content"), edge("e2", "up.text", "nocache.text")],
    });

  it("serves identical inputs from the cache; side effects, cache:false and !cacheable always run", async () => {
    h = harness();
    const d = doc();
    (d.nodes[3] as Record<string, unknown>).cache = false;
    h.save(d);
    const run = (name: string) => start(d, { inputs: { name } });

    const first = await run("an");
    expect(h.calls).toEqual(["up", "rand", "save", "nocache"]);
    h.calls.length = 0;
    const second = await run("an");
    expect(h.calls).toEqual(["rand", "save", "nocache"]);
    expect(statuses(second)).toMatchObject({ up: "cached", rand: "succeeded", save: "succeeded" });
    expect((await h.store.listEvents(second)).filter((e) => e.type === "node.cached")).toHaveLength(
      1,
    );
    expect(rows(second).find((r) => r.nodeId === "up")?.inputHash).toBe(
      rows(first).find((r) => r.nodeId === "up")?.inputHash,
    );

    h.calls.length = 0;
    await run("bình");
    expect(h.calls).toEqual(["up", "rand", "save", "nocache"]);
  });

  it("caches nothing without a cache store", async () => {
    h = harness({ cache: undefined as never });
    const d = doc();
    h.save(d);
    h.engine = h.newEngine({ cache: undefined as never });
    await start(d, { inputs: { name: "an" } });
    h.calls.length = 0;
    await start(d, { inputs: { name: "an" } });
    expect(h.calls).toContain("up");
  });
});

describe("pins (execution-engine §4)", () => {
  const pinned = (pin: unknown) => {
    const d = chain("ai.upper@1");
    (d.nodes[1] as Record<string, unknown>).pinnedOutput = pin;
    return d;
  };

  it("uses pinned outputs in Studio runs, ignores them in API runs unless usePins", async () => {
    h = harness({ cache: undefined as never });
    const d = pinned({ text: "PINNED" });
    h.save(d);
    h.engine = h.newEngine({ cache: undefined as never });

    const studio = await start(d);
    expect(h.calls).toEqual(["src", "save"]);
    expect(await h.store.getRun(studio)).toMatchObject({
      usePins: true,
      outputs: { out: "PINNED" },
    });

    h.calls.length = 0;
    const api = await start(d, { trigger: "api" });
    expect(h.calls).toEqual(["src", "mid", "save"]);
    expect(await h.store.getRun(api)).toMatchObject({ usePins: false, outputs: { out: "HELLO" } });

    h.calls.length = 0;
    await start(d, { trigger: "api", usePins: true });
    expect(h.calls).toEqual(["src", "save"]);
  });

  it("fails a node whose pin is not an object of outputs", async () => {
    h = harness();
    const d = pinned("just text");
    h.save(d);
    const runId = await start(d);
    const failed = (await h.store.listEvents(runId)).find((e) => e.type === "node.failed");
    expect(failed).toMatchObject({
      nodeId: "mid",
      error: { code: "NODE_CONFIG_INVALID", details: { field: "pinnedOutput" } },
    });
  });

  it("keeps usePins when a crashed run is leased again", async () => {
    h = harness({ cache: undefined as never });
    const d = pinned({ text: "PINNED" });
    h.save(d);
    h.engine = h.newEngine({ cache: undefined as never });
    const { runId } = await h.engine.start({
      workflowId: d.id,
      inputs: {},
      trigger: "api",
      usePins: true,
    });
    await h.queue.lease("dead-worker", 60_000);
    h.clock.advance(60_001);
    await h.engine.drain();
    expect(h.calls).toEqual(["src", "save"]);
    expect((await h.store.getRun(runId))?.outputs).toEqual({ out: "PINNED" });
  });
});
