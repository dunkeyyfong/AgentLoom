import { openSqlite, sqliteSchema } from "@agentloom/db";
import { describe, expect, it } from "vitest";
import { createSqliteRunStore } from "../src/sqlite-run-store.js";
import { FakeClock } from "./fixtures/runtime.js";

function setup(eventsPerRun?: number) {
  const db = openSqlite(":memory:");
  db.db.insert(sqliteSchema.workflows).values({ id: "wf", name: "w", json: {} }).run();
  const store = createSqliteRunStore(db, {
    clock: new FakeClock(),
    ...(eventsPerRun ? { eventsPerRun } : {}),
  });
  return { db, store };
}

describe("SQLite run store", () => {
  it("keeps only the newest events per run (ring buffer) with growing seq", async () => {
    const { db, store } = setup(3);
    await store.createRun({
      id: "r",
      workflowId: "wf",
      version: 1,
      trigger: "api",
      inputs: {},
      usePins: false,
      apiKeyId: undefined as never,
    });
    for (let i = 0; i < 5; i++)
      await store.appendEvent("r", { type: "node.skipped", nodeId: `n${i}` });
    expect((await store.listEvents("r")).map((e) => e.seq)).toEqual([3, 4, 5]);
    expect((await store.listEvents("r", 4)).map((e) => e.seq)).toEqual([5]);
    await db.close();
  });

  it("returns the latest finished attempt per node and run details", async () => {
    const { db, store } = setup();
    await store.createRun({
      id: "r",
      workflowId: "wf",
      version: 2,
      trigger: "cli",
      inputs: { a: 1 },
      usePins: true,
    });
    await store.startNodeRun({ id: "x1", runId: "r", nodeId: "x", attempt: 1 });
    await store.finishNodeRun(
      "x1",
      { status: "failed", error: { code: "NODE_TIMEOUT", message: "t", retryable: true } },
      {
        type: "node.failed",
        nodeId: "x",
        error: { code: "NODE_TIMEOUT", message: "t", retryable: true },
        willRetry: true,
      },
    );
    await store.startNodeRun({ id: "x2", runId: "r", nodeId: "x", attempt: 2 });
    await store.finishNodeRun(
      "x2",
      { status: "succeeded", output: { o: 1 } },
      { type: "node.succeeded", nodeId: "x" },
    );
    await store.startNodeRun({ id: "y1", runId: "r", nodeId: "y", attempt: 1 });
    await store.finishNodeRun("y1", { status: "skipped" }, { type: "node.skipped", nodeId: "y" });
    expect(await store.finishedNodes("r")).toEqual(
      new Map([
        ["x", { status: "succeeded", output: { o: 1 } }],
        ["y", { status: "skipped", output: undefined }],
      ]),
    );
    await store.setRunStatus("r", "failed", {
      errorCode: "NODE_TIMEOUT",
      outputs: { k: 1 },
      finished: true,
    });
    expect(await store.getRun("r")).toMatchObject({
      status: "failed",
      version: 2,
      inputs: { a: 1 },
      outputs: { k: 1 },
      errorCode: "NODE_TIMEOUT",
      finishedAt: expect.any(Number),
    });
    expect(await store.getRun("ghost")).toBeUndefined();
    await expect(
      store.finishNodeRun(
        "ghost",
        { status: "succeeded" },
        { type: "node.succeeded", nodeId: "g" },
      ),
    ).rejects.toThrow();
    await db.close();
  });

  it("lists runs newest first with filters and paging, and every node run of a run", async () => {
    const { db, store } = setup();
    const clock = new FakeClock();
    const paged = createSqliteRunStore(db, { clock });
    for (const id of ["a", "b", "c"]) {
      await paged.createRun({
        id,
        workflowId: "wf",
        version: 0,
        trigger: "manual",
        inputs: {},
        usePins: true,
      });
      clock.advance(1000);
    }
    await paged.setRunStatus("b", "failed");
    expect((await paged.listRuns({})).map((r) => r.id)).toEqual(["c", "b", "a"]);
    expect((await paged.listRuns({ status: "failed" })).map((r) => r.id)).toEqual(["b"]);
    const c = await paged.getRun("c");
    expect(
      (await paged.listRuns({ before: c?.startedAt ?? 0, limit: 1 })).map((r) => r.id),
    ).toEqual(["b"]);
    expect(await paged.listRuns({ workflowId: "other" })).toEqual([]);
    await paged.startNodeRun({ id: "n1", runId: "a", nodeId: "x", attempt: 1 });
    await paged.finishNodeRun(
      "n1",
      {
        status: "failed",
        error: { code: "NODE_TIMEOUT", message: "t", retryable: true },
        providerUsed: "fake:echo",
        inputHash: "h",
      },
      {
        type: "node.failed",
        nodeId: "x",
        error: { code: "NODE_TIMEOUT", message: "t", retryable: true },
        willRetry: true,
      },
    );
    await paged.startNodeRun({ id: "n2", runId: "a", nodeId: "x", attempt: 2 });
    expect(await paged.nodeRunsOf("a")).toEqual([
      expect.objectContaining({
        id: "n1",
        attempt: 1,
        status: "failed",
        providerUsed: "fake:echo",
        inputHash: "h",
        error: expect.objectContaining({ code: "NODE_TIMEOUT" }),
      }),
      expect.objectContaining({ id: "n2", attempt: 2, status: "running", tokensIn: 0 }),
    ]);
    void store;
    await db.close();
  });
});
