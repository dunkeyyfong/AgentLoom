import { type SqliteDatabase, sqliteSchema as t } from "@agentloom/db";
import type { JsonValue, RunEvent, RunEventBody, SerializedError } from "@agentloom/schema";
import { and, asc, desc, eq, gt, inArray, lt, lte, sql } from "drizzle-orm";
import { type Clock, systemClock } from "./clock.js";
import type { FinishedNode, NodeRunRecord, RunRecord, RunStatus, RunStore } from "./run-store.js";

/** Events kept per run (execution-engine §10 ring buffer). */
export const EVENTS_PER_RUN = 5000;

type Tx = Parameters<Parameters<SqliteDatabase["db"]["transaction"]>[0]>[0];

function toRecord(r: typeof t.runs.$inferSelect): RunRecord {
  const record: RunRecord = {
    id: r.id,
    workflowId: r.workflowId,
    version: r.version,
    status: r.status as RunStatus,
    trigger: r.trigger,
    inputs: r.inputsJson as Record<string, JsonValue>,
    usePins: r.usePins,
    startedAt: r.startedAt.getTime(),
  };
  if (r.stopAfter !== null) record.stopAfter = r.stopAfter;
  if (r.outputsJson !== null) record.outputs = r.outputsJson;
  if (r.finishedAt) record.finishedAt = r.finishedAt.getTime();
  if (r.errorCode) record.errorCode = r.errorCode;
  return record;
}

/** `RunStore` on the SQLite tables `runs`, `node_runs`, `run_events` (synchronous transactions). */
export function createSqliteRunStore(
  database: SqliteDatabase,
  opts: { clock?: Clock; eventsPerRun?: number } = {},
): RunStore {
  const { db } = database;
  const clock = opts.clock ?? systemClock;
  const keep = opts.eventsPerRun ?? EVENTS_PER_RUN;

  const append = (tx: Tx, runId: string, body: RunEventBody): RunEvent => {
    const row = tx
      .select({ next: sql<number>`coalesce(max(${t.runEvents.seq}), 0) + 1` })
      .from(t.runEvents)
      .where(eq(t.runEvents.runId, runId))
      .get();
    const seq = row?.next ?? 1;
    const event = { ...body, seq } as RunEvent;
    tx.insert(t.runEvents)
      .values({
        runId,
        seq,
        type: event.type,
        eventJson: event as unknown as JsonValue,
        at: new Date(clock.now()),
      })
      .run();
    if (seq > keep) {
      tx.delete(t.runEvents)
        .where(and(eq(t.runEvents.runId, runId), lte(t.runEvents.seq, seq - keep)))
        .run();
    }
    return event;
  };

  return {
    async createRun(run) {
      db.insert(t.runs)
        .values({
          id: run.id,
          workflowId: run.workflowId,
          version: run.version,
          status: "queued",
          trigger: run.trigger,
          inputsJson: run.inputs,
          usePins: run.usePins,
          stopAfter: run.stopAfter ?? null,
          ...(run.apiKeyId ? { apiKeyId: run.apiKeyId } : {}),
          startedAt: new Date(clock.now()),
        })
        .run();
    },

    async getRun(id) {
      const r = db.select().from(t.runs).where(eq(t.runs.id, id)).get();
      return r ? toRecord(r) : undefined;
    },

    async listRuns(q) {
      const where = and(
        q.workflowId ? eq(t.runs.workflowId, q.workflowId) : undefined,
        q.status ? eq(t.runs.status, q.status) : undefined,
        q.before ? lt(t.runs.startedAt, new Date(q.before)) : undefined,
      );
      return db
        .select()
        .from(t.runs)
        .where(where)
        .orderBy(desc(t.runs.startedAt))
        .limit(Math.min(q.limit ?? 50, 200))
        .all()
        .map(toRecord);
    },

    async nodeRunsOf(runId) {
      return db
        .select()
        .from(t.nodeRuns)
        .where(eq(t.nodeRuns.runId, runId))
        .orderBy(asc(t.nodeRuns.nodeId), asc(t.nodeRuns.attempt))
        .all()
        .map((r) => {
          const rec: NodeRunRecord = {
            id: r.id,
            nodeId: r.nodeId,
            attempt: r.attempt,
            status: r.status as NodeRunRecord["status"],
            tokensIn: r.tokensIn,
            tokensOut: r.tokensOut,
            costUsd: r.costUsd,
          };
          if (r.outputJson !== null) rec.output = r.outputJson;
          if (r.errorJson !== null) rec.error = r.errorJson as unknown as SerializedError;
          if (r.providerUsed) rec.providerUsed = r.providerUsed;
          if (r.inputHash) rec.inputHash = r.inputHash;
          if (r.startedAt) rec.startedAt = r.startedAt.getTime();
          if (r.finishedAt) rec.finishedAt = r.finishedAt.getTime();
          return rec;
        });
    },

    async setRunStatus(id, status, patch = {}) {
      db.update(t.runs)
        .set({
          status,
          ...(patch.outputs === undefined ? {} : { outputsJson: patch.outputs }),
          ...(patch.errorCode === undefined ? {} : { errorCode: patch.errorCode }),
          ...(patch.finished ? { finishedAt: new Date(clock.now()) } : {}),
        })
        .where(eq(t.runs.id, id))
        .run();
    },

    async finishRun(id, status, patch = {}) {
      return db.transaction((tx) => {
        tx.update(t.runs)
          .set({
            status,
            finishedAt: new Date(clock.now()),
            ...(patch.outputs === undefined ? {} : { outputsJson: patch.outputs }),
            ...(patch.errorCode === undefined ? {} : { errorCode: patch.errorCode }),
          })
          .where(eq(t.runs.id, id))
          .run();
        return append(tx, id, {
          type: "run.finished",
          status,
          ...(patch.outputs === undefined ? {} : { outputs: patch.outputs }),
        });
      });
    },

    async startNodeRun(nr) {
      db.insert(t.nodeRuns)
        .values({ ...nr, status: "running", startedAt: new Date(clock.now()) })
        .run();
    },

    async finishNodeRun(id, result, event) {
      return db.transaction((tx) => {
        const row = tx
          .select({ runId: t.nodeRuns.runId })
          .from(t.nodeRuns)
          .where(eq(t.nodeRuns.id, id))
          .get();
        if (!row) throw new Error(`node run ${id} does not exist`);
        tx.update(t.nodeRuns)
          .set({
            status: result.status,
            outputJson: result.output ?? null,
            ...(result.inputHash ? { inputHash: result.inputHash } : {}),
            ...(result.providerUsed ? { providerUsed: result.providerUsed } : {}),
            ...(result.error
              ? { errorCode: result.error.code, errorJson: result.error as unknown as JsonValue }
              : {}),
            finishedAt: new Date(clock.now()),
          })
          .where(eq(t.nodeRuns.id, id))
          .run();
        return append(tx, row.runId, event);
      });
    },

    async lastAttempt(runId, nodeId) {
      const row = db
        .select({ n: sql<number | null>`max(${t.nodeRuns.attempt})` })
        .from(t.nodeRuns)
        .where(and(eq(t.nodeRuns.runId, runId), eq(t.nodeRuns.nodeId, nodeId)))
        .get();
      return row?.n ?? 0;
    },

    async finishedNodes(runId) {
      const rows = db
        .select()
        .from(t.nodeRuns)
        .where(
          and(
            eq(t.nodeRuns.runId, runId),
            inArray(t.nodeRuns.status, ["succeeded", "skipped", "cached"]),
          ),
        )
        .orderBy(asc(t.nodeRuns.attempt))
        .all();
      const done = new Map<string, FinishedNode>();
      for (const r of rows) {
        done.set(r.nodeId, {
          status: r.status as FinishedNode["status"],
          output: (r.outputJson ?? undefined) as Record<string, JsonValue> | undefined,
        });
      }
      return done;
    },

    async appendEvent(runId, body) {
      return db.transaction((tx) => append(tx, runId, body));
    },

    async listEvents(runId, sinceSeq = 0) {
      return db
        .select({ e: t.runEvents.eventJson })
        .from(t.runEvents)
        .where(and(eq(t.runEvents.runId, runId), gt(t.runEvents.seq, sinceSeq)))
        .orderBy(asc(t.runEvents.seq))
        .all()
        .map((r) => r.e as unknown as RunEvent);
    },
  };
}
