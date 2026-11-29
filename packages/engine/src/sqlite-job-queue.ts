import { type SqliteDatabase, sqliteSchema as t } from "@agentloom/db";
import { and, asc, eq, inArray, lt, lte, or, sql } from "drizzle-orm";
import { type Clock, systemClock } from "./clock.js";
import type { JobQueue, LeasedJob } from "./job-queue.js";

type JobStatus = "queued" | "leased" | "done" | "failed" | "cancelled";

/**
 * `JobQueue` on the `jobs` table (ADR-0003). Leasing runs in one synchronous better-sqlite3
 * transaction, so two workers never get the same job.
 */
export function createSqliteJobQueue(
  database: SqliteDatabase,
  opts: { clock?: Clock; newId?: () => string } = {},
): JobQueue {
  const { db } = database;
  const clock = opts.clock ?? systemClock;
  const newId = opts.newId ?? (() => crypto.randomUUID());
  const status = (s: JobStatus) => s;

  return {
    async enqueue(runId, o = {}) {
      const id = newId();
      db.insert(t.jobs)
        .values({
          id,
          runId,
          status: status("queued"),
          runAfter: new Date(o.runAfter ?? clock.now()),
        })
        .run();
      return id;
    },

    async lease(workerId, leaseMs) {
      return db.transaction((tx): LeasedJob | undefined => {
        const now = new Date(clock.now());
        const due = or(
          and(eq(t.jobs.status, status("queued")), lte(t.jobs.runAfter, now)),
          and(eq(t.jobs.status, status("leased")), lt(t.jobs.leaseUntil, now)),
        );
        const job = tx
          .select()
          .from(t.jobs)
          .where(due)
          .orderBy(asc(t.jobs.runAfter))
          .limit(1)
          .get();
        if (!job) return undefined;
        tx.update(t.jobs)
          .set({
            status: status("leased"),
            lockedBy: workerId,
            leaseUntil: new Date(now.getTime() + leaseMs),
            attempts: sql`${t.jobs.attempts} + 1`,
          })
          .where(eq(t.jobs.id, job.id))
          .run();
        return { id: job.id, runId: job.runId, attempts: job.attempts + 1 };
      });
    },

    async extend(jobId, workerId, leaseMs) {
      const r = db
        .update(t.jobs)
        .set({ leaseUntil: new Date(clock.now() + leaseMs) })
        .where(
          and(
            eq(t.jobs.id, jobId),
            eq(t.jobs.lockedBy, workerId),
            eq(t.jobs.status, status("leased")),
          ),
        )
        .run();
      return r.changes > 0;
    },

    async complete(jobId) {
      db.update(t.jobs)
        .set({ status: status("done"), leaseUntil: null })
        .where(eq(t.jobs.id, jobId))
        .run();
    },

    async fail(jobId, o = {}) {
      const next =
        o.retryAt === undefined
          ? { status: status("failed"), leaseUntil: null }
          : {
              status: status("queued"),
              lockedBy: null,
              leaseUntil: null,
              runAfter: new Date(o.retryAt),
            };
      db.update(t.jobs).set(next).where(eq(t.jobs.id, jobId)).run();
    },

    async cancelRun(runId) {
      db.update(t.jobs)
        .set({ status: status("cancelled"), leaseUntil: null })
        .where(
          and(
            eq(t.jobs.runId, runId),
            inArray(t.jobs.status, [status("queued"), status("leased")]),
          ),
        )
        .run();
    },
  };
}
