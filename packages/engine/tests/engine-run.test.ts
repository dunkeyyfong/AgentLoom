import { sqliteSchema } from "@agentloom/db";
import type { RunEvent } from "@agentloom/schema";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { edge, node, workflow } from "./fixtures/build.js";
import { type Harness, harness, until } from "./fixtures/runtime.js";

let h: Harness;
afterEach(async () => {
  await h.close();
});

async function eventsOf(runId: string): Promise<RunEvent[]> {
  return h.store.listEvents(runId);
}

/** Starts a run of `doc`, drains the queue, returns the run id. */
async function runToEnd(doc: ReturnType<typeof workflow>, inputs = {}) {
  h.save(doc);
  const { runId } = await h.engine.start({ workflowId: doc.id, inputs, trigger: "manual" });
  await h.engine.drain();
  return runId;
}

const nodeStatuses = (runId: string) =>
  Object.fromEntries(
    h.db.db
      .select()
      .from(sqliteSchema.nodeRuns)
      .where(eq(sqliteSchema.nodeRuns.runId, runId))
      .all()
      .map((r) => [r.nodeId, r.status]),
  );

describe("engine: sequential runs", () => {
  it("runs nodes in plan order, records checkpoints and run outputs", async () => {
    h = harness();
    const doc = workflow({
      nodes: [
        node("src", "input.text@1", { config: { value: "xin chào" } }),
        node("up", "ai.upper@1", { x: 1 }),
        node("save", "file.save@1", { x: 2 }),
      ],
      edges: [edge("e1", "src.text", "up.text"), edge("e2", "up.text", "save.content")],
      outputs: [{ key: "result", type: "text", from: "{{ nodes.save.output.saved }}" }],
    });
    const runId = await runToEnd(doc);
    expect(h.calls).toEqual(["src", "up", "save"]);
    expect(await h.store.getRun(runId)).toMatchObject({
      status: "succeeded",
      outputs: { result: "XIN CHÀO" },
      version: 1,
      trigger: "manual",
    });
    const events = await eventsOf(runId);
    expect(events.map((e) => e.seq)).toEqual(events.map((_, i) => i + 1));
    expect(events.map((e) => ("nodeId" in e ? `${e.type}:${e.nodeId}` : e.type))).toEqual([
      "run.started",
      "node.started:src",
      "node.succeeded:src",
      "node.started:up",
      "node.succeeded:up",
      "node.started:save",
      "node.succeeded:save",
      "run.finished",
    ]);
    expect(events.at(-1)).toMatchObject({ status: "succeeded", outputs: { result: "XIN CHÀO" } });
    expect(nodeStatuses(runId)).toEqual({ src: "succeeded", up: "succeeded", save: "succeeded" });
  });

  it("applies input defaults, renders config templates and configured inputs", async () => {
    h = harness();
    const doc = workflow({
      inputs: [
        { key: "name", type: "text" },
        { key: "tone", type: "text", default: "calm", required: false } as never,
      ],
      nodes: [
        node("up", "ai.upper@1", { config: { text: "{{ inputs.name }} ({{ inputs.tone }})" } }),
        node("save", "file.save@1", { x: 1 }),
      ],
      edges: [edge("e1", "up.text", "save.content")],
      outputs: [{ key: "out", type: "text", from: "{{ nodes.up.output.text }}" }],
    });
    const runId = await runToEnd(doc, { name: "phong" });
    expect((await h.store.getRun(runId))?.outputs).toEqual({ out: "PHONG (CALM)" });
    expect((await h.store.getRun(runId))?.inputs).toEqual({ name: "phong", tone: "calm" });
  });

  it("wraps single values for list ports and gathers multiple edges in order", async () => {
    h = harness();
    const doc = workflow({
      nodes: [
        node("a", "input.text@1", { config: { value: "A" } }),
        node("b", "input.text@1", { y: 1, config: { value: "B" } }),
        node("join", "data.join@1", { x: 1 }),
        node("count", "data.count@1", { x: 1, y: 1 }),
      ],
      edges: [
        edge("e1", "b.text", "join.parts"),
        edge("e2", "a.text", "join.parts"),
        edge("e3", "a.text", "count.items"),
      ],
      outputs: [
        { key: "joined", type: "text", from: "{{ nodes.join.output.text }}" },
        { key: "n", type: "json", from: "{{ nodes.count.output.n }}" },
      ],
    });
    const runId = await runToEnd(doc);
    expect((await h.store.getRun(runId))?.outputs).toEqual({ joined: "B+A", n: 1 });
  });

  it("emits progress, text and log events before node.succeeded", async () => {
    h = harness();
    const runId = await runToEnd(workflow({ nodes: [node("c", "test.chatty@1")] }));
    const types = (await eventsOf(runId)).slice(1, -1);
    expect(types).toEqual([
      expect.objectContaining({ type: "node.started", nodeId: "c", attempt: 1 }),
      expect.objectContaining({ type: "node.progress", fraction: 0.5, message: "half" }),
      expect.objectContaining({ type: "node.progress", fraction: 1 }),
      expect.objectContaining({ type: "node.text_delta", text: "Hel" }),
      expect.objectContaining({ type: "node.log", level: "warn", message: "careful" }),
      expect.objectContaining({ type: "node.succeeded", nodeId: "c" }),
    ]);
  });
});

describe("engine: branches and disabled nodes", () => {
  const branchDoc = (cond: boolean) =>
    workflow({
      nodes: [
        node("src", "input.text@1", { config: { value: "v" } }),
        node("if", "logic.if@1", { x: 1, config: { cond } }),
        node("yes", "ai.upper@1", { x: 2 }),
        node("no", "ai.upper@1", { x: 2, y: 1 }),
        node("after_no", "ai.upper@1", { x: 3, y: 1 }),
        node("merge", "data.join@1", { x: 4 }),
      ],
      edges: [
        edge("e1", "src.text", "if.value"),
        edge("e2", "if.true", "yes.text"),
        edge("e3", "if.false", "no.text"),
        edge("e4", "no.text", "after_no.text"),
        edge("e5", "yes.text", "merge.parts"),
        edge("e6", "after_no.text", "merge.parts"),
      ],
      outputs: [{ key: "merged", type: "text", from: "{{ nodes.merge.output.text }}" }],
    });

  it("skips the branch not taken, transitively, and still runs a merge with one live parent", async () => {
    h = harness();
    const runId = await runToEnd(branchDoc(true));
    expect(h.calls).toEqual(["src", "if", "yes", "merge"]);
    expect(nodeStatuses(runId)).toMatchObject({
      no: "skipped",
      after_no: "skipped",
      merge: "succeeded",
    });
    expect((await h.store.getRun(runId))?.outputs).toEqual({ merged: "V" });
    const skipped = (await eventsOf(runId)).filter((e) => e.type === "node.skipped");
    expect(skipped.map((e) => "nodeId" in e && e.nodeId)).toEqual(["no", "after_no"]);
  });

  it("takes the other branch when the condition is false", async () => {
    h = harness();
    const runId = await runToEnd(branchDoc(false));
    expect(h.calls).toEqual(["src", "if", "no", "after_no", "merge"]);
    expect((await h.store.getRun(runId))?.outputs).toEqual({ merged: "V" });
  });

  it("skips a disabled node but keeps its edges live (outputs undefined)", async () => {
    h = harness();
    const doc = workflow({
      nodes: [
        node("src", "input.text@1", { config: { value: "v" }, disabled: true }),
        node("save", "file.save@1", { x: 1 }),
      ],
      edges: [edge("e1", "src.text", "save.content")],
    });
    const runId = await runToEnd(doc);
    expect(h.calls).toEqual(["save"]);
    expect(nodeStatuses(runId)).toEqual({ src: "skipped", save: "succeeded" });
  });
});

describe("engine: failures", () => {
  it.each([
    [false, "PROVIDER_AUTH"],
    [true, "INTERNAL_ERROR"],
  ])("fails the node and the run when a node throws (plain=%s)", async (plain, code) => {
    h = harness();
    const doc = workflow({
      nodes: [
        node("boom", "test.boom@1", { config: { plain } }),
        node("save", "file.save@1", { x: 1 }),
      ],
      edges: [edge("e1", "boom.text", "save.content")],
    });
    const runId = await runToEnd(doc);
    expect(await h.store.getRun(runId)).toMatchObject({ status: "failed", errorCode: code });
    expect(h.calls).toEqual(["boom"]);
    const events = await eventsOf(runId);
    expect(events.at(-2)).toMatchObject({
      type: "node.failed",
      nodeId: "boom",
      error: { code },
      willRetry: false,
    });
    expect(events.at(-1)).toMatchObject({ type: "run.finished", status: "failed" });
  });

  it("fails with NODE_CONFIG_INVALID when a rendered config does not validate", async () => {
    h = harness();
    const doc = workflow({
      inputs: [{ key: "flag", type: "json" }],
      nodes: [node("if", "logic.if@1", { config: { cond: "{{ inputs.flag }}" } })],
    });
    const runId = await runToEnd(doc, { flag: "yes" });
    expect(await h.store.getRun(runId)).toMatchObject({
      status: "failed",
      errorCode: "NODE_CONFIG_INVALID",
    });
  });

  it("fails with PORT_TYPE_MISMATCH when an `any` value does not fit at run time", async () => {
    h = harness();
    const doc = workflow({
      nodes: [
        node("any", "test.any@1", { config: { value: 42 } }),
        node("up", "ai.upper@1", { x: 1 }),
      ],
      edges: [edge("e1", "any.value", "up.text")],
    });
    const runId = await runToEnd(doc);
    const failed = (await eventsOf(runId)).find((e) => e.type === "node.failed");
    expect(failed).toMatchObject({
      nodeId: "up",
      error: {
        code: "PORT_TYPE_MISMATCH",
        details: { edgeId: "e1", expected: "text", actual: "number" },
      },
    });
  });

  it("passes a fitting `any` value on, wrapping it for a list port", async () => {
    h = harness();
    const doc = workflow({
      nodes: [
        node("any", "test.any@1", { config: { value: "one" } }),
        node("count", "data.count@1", { x: 1 }),
      ],
      edges: [edge("e1", "any.value", "count.items")],
      outputs: [{ key: "n", type: "json", from: "{{ nodes.count.output.n }}" }],
    });
    const runId = await runToEnd(doc);
    expect((await h.store.getRun(runId))?.outputs).toEqual({ n: 1 });
  });

  it.each([
    ["array", "INTERNAL_ERROR"],
    ["function", "INTERNAL_ERROR"],
  ])("rejects a node result that is not a JSON object (%s)", async (mode, code) => {
    h = harness();
    const runId = await runToEnd(
      workflow({ nodes: [node("w", "test.weird@1", { config: { mode } })] }),
    );
    expect(await h.store.getRun(runId)).toMatchObject({ status: "failed", errorCode: code });
  });

  it("stores an undefined port as null and keeps it active", async () => {
    h = harness();
    const doc = workflow({
      nodes: [
        node("w", "test.weird@1", { config: { mode: "undefined" } }),
        node("save", "file.save@1", { x: 1 }),
      ],
      edges: [edge("e1", "w.value", "save.content")],
    });
    const runId = await runToEnd(doc);
    expect(nodeStatuses(runId)).toEqual({ w: "succeeded", save: "succeeded" });
  });

  it("fails a run whose plan has a For each container (runs from M3)", async () => {
    h = harness();
    const doc = workflow({
      inputs: [{ key: "l", type: "list<text>" }],
      nodes: [
        node("each", "logic.foreach@1", { config: { list: "{{ inputs.l }}" } }),
        node("up", "ai.upper@1", { parentId: "each" }),
      ],
      edges: [edge("e1", "each.item", "up.text"), edge("e2", "up.text", "each.result")],
    });
    const runId = await runToEnd(doc, { l: ["a"] });
    expect(await h.store.getRun(runId)).toMatchObject({
      status: "failed",
      errorCode: "INTERNAL_ERROR",
    });
  });
});

describe("engine: start", () => {
  it("rejects unknown workflows, compile errors and invalid inputs", async () => {
    h = harness();
    await expect(
      h.engine.start({ workflowId: "ghost", inputs: {}, trigger: "api" }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    const broken = workflow({ nodes: [node("save", "file.save@1")] });
    h.save({ ...broken, id: "broken" });
    await expect(
      h.engine.start({ workflowId: "broken", inputs: {}, trigger: "api" }),
    ).rejects.toMatchObject({
      code: "WORKFLOW_INVALID",
      details: { errors: [expect.objectContaining({ code: "PORT_REQUIRED" })] },
    });

    const doc = workflow({
      inputs: [
        { key: "name", type: "text" },
        { key: "size", type: "json", enum: ["s", "m"] } as never,
      ],
      nodes: [node("up", "ai.upper@1", { config: { text: "{{ inputs.name }}" } })],
    });
    h.save(doc);
    const start = (inputs: Record<string, unknown>) =>
      h.engine.start({ workflowId: doc.id, inputs: inputs as never, trigger: "api" });
    await expect(start({ size: "s" })).rejects.toMatchObject({
      code: "INPUT_INVALID",
      details: { issues: [{ key: "name", message: "Required" }] },
    });
    await expect(start({ name: 3, size: "xl", extra: 1 })).rejects.toMatchObject({
      details: {
        issues: [
          { key: "extra", message: "Unknown input" },
          { key: "name", message: "Expected text" },
          { key: "size", message: "Not one of the allowed values" },
        ],
      },
    });
  });

  it("starts a draft version", async () => {
    h = harness();
    const doc = workflow({ nodes: [node("src", "input.text@1")] });
    h.save(doc);
    const { runId } = await h.engine.start({
      workflowId: doc.id,
      version: "draft",
      inputs: {},
      trigger: "sdk",
    });
    expect((await h.store.getRun(runId))?.version).toBe(0);
  });
});

describe("engine: cancel and timeout", () => {
  const slowDoc = (type: string, extra = {}) =>
    workflow({
      nodes: [node("slow", type, extra), node("save", "file.save@1", { x: 1 })],
      edges: [edge("e1", "slow.text", "save.content")],
    });

  it.each(["test.slow@1", "test.stubborn@1"])("cancels a run mid-node (%s)", async (type) => {
    h = harness();
    h.save(slowDoc(type));
    const { runId } = await h.engine.start({
      workflowId: "test-wf",
      inputs: {},
      trigger: "manual",
    });
    const draining = h.engine.drain();
    await until(() => h.calls.includes("slow"));
    await h.engine.cancel(runId);
    await draining;
    expect(await h.store.getRun(runId)).toMatchObject({ status: "cancelled" });
    const events = await eventsOf(runId);
    expect(events.at(-2)).toMatchObject({ type: "node.failed", error: { code: "RUN_CANCELLED" } });
    expect(events.at(-1)).toMatchObject({ type: "run.finished", status: "cancelled" });
    expect(h.calls).toEqual(["slow"]);
  });

  it("cancels a queued run; it never starts", async () => {
    h = harness();
    h.save(slowDoc("test.slow@1"));
    const { runId } = await h.engine.start({
      workflowId: "test-wf",
      inputs: {},
      trigger: "manual",
    });
    await h.engine.cancel(runId);
    await h.engine.drain();
    expect(h.calls).toEqual([]);
    expect((await eventsOf(runId)).map((e) => e.type)).toEqual(["run.finished"]);
    await h.engine.cancel(runId); // terminal: no-op
    await expect(h.engine.cancel("ghost")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("stops between nodes when another process cancelled the run", async () => {
    h = harness();
    h.save(slowDoc("test.slow@1"));
    const { runId } = await h.engine.start({
      workflowId: "test-wf",
      inputs: {},
      trigger: "manual",
    });
    await h.store.setRunStatus(runId, "running");
    const job = await h.queue.lease("other", 60_000);
    await h.store.setRunStatus(runId, "cancelled", { finished: true });
    h.clock.advance(61_000);
    await h.queue.fail(job?.id ?? "", { retryAt: h.clock.now() });
    await h.engine.drain();
    expect(h.calls).toEqual([]);
  });

  it("times a node out with NODE_TIMEOUT", async () => {
    h = harness();
    h.save(slowDoc("test.slow@1", { config: {} }));
    const doc = slowDoc("test.slow@1");
    (doc.nodes[0] as Record<string, unknown>).timeoutMs = 5000;
    (doc.nodes[0] as Record<string, unknown>).retry = { max: 0 }; // NODE_TIMEOUT is retryable
    h.save(doc);
    const { runId } = await h.engine.start({
      workflowId: "test-wf",
      inputs: {},
      trigger: "manual",
    });
    const draining = h.engine.drain();
    await until(() => h.calls.includes("slow"));
    h.clock.advance(4999);
    expect((await h.store.getRun(runId))?.status).toBe("running");
    h.clock.advance(1);
    await draining;
    expect(await h.store.getRun(runId)).toMatchObject({
      status: "failed",
      errorCode: "NODE_TIMEOUT",
    });
  });

  it("keeps its lease while a run executes", async () => {
    h = harness();
    h.save(slowDoc("test.slow@1"));
    const { runId } = await h.engine.start({
      workflowId: "test-wf",
      inputs: {},
      trigger: "manual",
    });
    const draining = h.engine.drain();
    await until(() => h.calls.includes("slow"));
    const lease = () => h.db.db.select().from(sqliteSchema.jobs).get()?.leaseUntil?.getTime();
    const first = lease() ?? 0;
    h.clock.advance(20_000);
    await until(() => (lease() ?? 0) > first);
    expect((lease() ?? 0) - h.clock.now()).toBe(60_000);
    await h.engine.cancel(runId);
    await draining;
  });
});

describe("engine: crash resume", () => {
  it("re-leases an expired job and skips nodes that already finished", async () => {
    h = harness();
    const doc = workflow({
      nodes: [
        node("src", "input.text@1", { config: { value: "v" } }),
        node("up", "ai.upper@1", { x: 1 }),
      ],
      edges: [edge("e1", "src.text", "up.text")],
    });
    h.save(doc);
    const { runId } = await h.engine.start({ workflowId: doc.id, inputs: {}, trigger: "manual" });
    // A worker that dies after finishing `src`: lease held, src checkpointed, no complete().
    await h.queue.lease("dead-worker", 60_000);
    await h.store.setRunStatus(runId, "running");
    await h.store.appendEvent(runId, {
      type: "run.started",
      runId,
      at: new Date(h.clock.now()).toISOString(),
    });
    await h.store.startNodeRun({ id: "nr-src", runId, nodeId: "src", attempt: 1 });
    await h.store.finishNodeRun(
      "nr-src",
      { status: "succeeded", output: { text: "v" } },
      { type: "node.succeeded", nodeId: "src" },
    );

    await h.engine.drain();
    expect(h.calls).toEqual([]); // lease still held
    h.clock.advance(60_001);
    await h.engine.drain();
    expect(h.calls).toEqual(["up"]);
    expect(await h.store.getRun(runId)).toMatchObject({ status: "succeeded" });
    expect((await eventsOf(runId)).filter((e) => e.type === "run.started")).toHaveLength(1);
  });
});

describe("engine: events()", () => {
  it("replays from sinceSeq and follows a live run until run.finished", async () => {
    h = harness();
    const doc = workflow({
      nodes: [node("src", "input.text@1"), node("c", "test.chatty@1", { x: 1 })],
    });
    h.save(doc);
    const { runId } = await h.engine.start({ workflowId: doc.id, inputs: {}, trigger: "manual" });
    const live: RunEvent[] = [];
    const reading = (async () => {
      for await (const e of h.engine.events(runId)) live.push(e);
    })();
    await h.engine.drain();
    await reading;
    expect(live.map((e) => e.seq)).toEqual(live.map((_, i) => i + 1));
    expect(live.at(-1)?.type).toBe("run.finished");

    const replay: RunEvent[] = [];
    for await (const e of h.engine.events(runId, { sinceSeq: live.length - 2 })) replay.push(e);
    expect(replay).toEqual(live.slice(-2));

    const after: RunEvent[] = [];
    for await (const e of h.engine.events(runId, { sinceSeq: live.length })) after.push(e);
    expect(after).toEqual([]);
  });

  it("stops on abort, polls for other processes, and rejects unknown runs", async () => {
    h = harness();
    const doc = workflow({ nodes: [node("src", "input.text@1")] });
    h.save(doc);
    const { runId } = await h.engine.start({ workflowId: doc.id, inputs: {}, trigger: "manual" });
    const controller = new AbortController();
    const seen: string[] = [];
    const reading = (async () => {
      for await (const e of h.engine.events(runId, { signal: controller.signal }))
        seen.push(e.type);
    })();
    await until(() => h.clock.pending() > 0);
    h.clock.advance(1000); // poll tick with nothing new
    controller.abort();
    await reading;
    expect(seen).toEqual([]);

    const iterator = h.engine.events("ghost")[Symbol.asyncIterator]();
    await expect(iterator.next()).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("engine: runWorker", () => {
  it("leases work in a loop until its signal aborts", async () => {
    h = harness();
    const doc = workflow({ nodes: [node("src", "input.text@1")] });
    h.save(doc);
    const controller = new AbortController();
    const worker = h.engine.runWorker({ signal: controller.signal });
    await until(() => h.clock.pending() > 0); // idle: sleeping on the clock
    const { runId } = await h.engine.start({ workflowId: doc.id, inputs: {}, trigger: "manual" });
    h.clock.advance(1000);
    await until(async () => (await h.store.getRun(runId))?.status === "succeeded");
    controller.abort();
    await worker;
  });
});

describe("engine: unexpected errors", () => {
  it("marks the run failed with INTERNAL_ERROR when execution itself throws", async () => {
    h = harness();
    const doc = workflow({ nodes: [node("src", "input.text@1")] });
    h.save(doc);
    const { runId } = await h.engine.start({ workflowId: doc.id, inputs: {}, trigger: "manual" });
    const broken = h.newEngine({
      workflows: { load: async () => Promise.reject(new Error("disk gone")) },
    });
    await broken.drain();
    expect(await h.store.getRun(runId)).toMatchObject({
      status: "failed",
      errorCode: "INTERNAL_ERROR",
    });
    expect((await h.store.listEvents(runId)).at(-1)).toMatchObject({
      type: "run.finished",
      status: "failed",
    });
  });
});
