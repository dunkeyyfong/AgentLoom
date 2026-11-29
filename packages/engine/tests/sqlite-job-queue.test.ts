import { sqliteSchema } from "@agentloom/db";
import { afterEach, describe, expect, it } from "vitest";
import { type Harness, harness } from "./fixtures/runtime.js";

let h: Harness;
afterEach(async () => {
  await h.close();
});

/** Inserts a run row so jobs can reference it. */
function seedRun(id: string) {
  h.save({ id: "wf", schemaVersion: "1.0" });
  h.db.db
    .insert(sqliteSchema.runs)
    .values({ id, workflowId: "wf", version: 1, status: "queued", trigger: "api", inputsJson: {} })
    .run();
}

const statusOf = (jobId: string) =>
  h.db.db
    .select()
    .from(sqliteSchema.jobs)
    .all()
    .find((j) => j.id === jobId)?.status;

describe("SQLite job queue (execution-engine §11)", () => {
  it("leases due jobs oldest first, never twice, and not before run_after", async () => {
    h = harness();
    for (const r of ["r1", "r2", "r3"]) seedRun(r);
    const now = h.clock.now();
    await h.queue.enqueue("r2", { runAfter: now - 10 });
    await h.queue.enqueue("r1", { runAfter: now - 20 });
    await h.queue.enqueue("r3", { runAfter: now + 5000 });
    expect((await h.queue.lease("a", 60_000))?.runId).toBe("r1");
    expect((await h.queue.lease("b", 60_000))?.runId).toBe("r2");
    expect(await h.queue.lease("c", 60_000)).toBeUndefined();
    h.clock.advance(5000);
    expect(await h.queue.lease("c", 60_000)).toMatchObject({ runId: "r3", attempts: 1 });
  });

  it("gives an expired lease to another worker and counts attempts", async () => {
    h = harness();
    seedRun("r1");
    const id = await h.queue.enqueue("r1");
    await h.queue.lease("a", 1000);
    expect(await h.queue.lease("b", 1000)).toBeUndefined();
    h.clock.advance(1001);
    expect(await h.queue.lease("b", 1000)).toEqual({ id, runId: "r1", attempts: 2 });
    expect(await h.queue.extend(id, "a", 1000)).toBe(false);
    expect(await h.queue.extend(id, "b", 1000)).toBe(true);
  });

  it("completes, fails, retries and cancels jobs", async () => {
    h = harness();
    for (const r of ["r1", "r2", "r3", "r4"]) seedRun(r);
    const done = await h.queue.enqueue("r1");
    const failed = await h.queue.enqueue("r2");
    const retry = await h.queue.enqueue("r3");
    const cancelled = await h.queue.enqueue("r4");
    for (let i = 0; i < 3; i++) await h.queue.lease("a", 1000);
    await h.queue.complete(done);
    await h.queue.fail(failed);
    await h.queue.fail(retry, { retryAt: h.clock.now() + 100 });
    await h.queue.cancelRun("r4");
    expect([statusOf(done), statusOf(failed), statusOf(retry), statusOf(cancelled)]).toEqual([
      "done",
      "failed",
      "queued",
      "cancelled",
    ]);
    expect(await h.queue.lease("a", 1000)).toBeUndefined();
    h.clock.advance(100);
    expect((await h.queue.lease("a", 1000))?.id).toBe(retry);
  });
});
