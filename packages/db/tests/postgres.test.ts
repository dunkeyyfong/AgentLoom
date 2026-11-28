import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as t from "../src/dialect/pg/schema.js";
import { migrationsDir } from "../src/migrations-dir.js";
import { TABLE_NAMES } from "../src/table-names.js";

// PGlite = real Postgres compiled to WASM, in-process: the shipped pg migrations are tested without a server.
const client = new PGlite();
const db = drizzle(client, { schema: t });

beforeAll(async () => {
  await migrate(db, { migrationsFolder: migrationsDir("postgres") });
});
afterAll(async () => {
  await client.close();
});

describe("Postgres migrations (PGlite)", () => {
  it("create every table", async () => {
    const res = await client.query<{ table_name: string }>(
      "select table_name from information_schema.tables where table_schema = 'public'",
    );
    expect(res.rows.map((r) => r.table_name).sort()).toEqual([...TABLE_NAMES].sort());
  });

  it("round-trip JSON, dates, booleans and bytea, and cascade deletes", async () => {
    await db.insert(t.workflows).values({ id: "wf_1", name: "Dịch video", json: { nodes: [1] } });
    await db.insert(t.runs).values({
      id: "run_1",
      workflowId: "wf_1",
      version: 1,
      status: "queued",
      trigger: "api",
      inputsJson: { lang: "vi" },
    });
    await db.insert(t.artifacts).values({
      id: "a_1",
      runId: "run_1",
      nodeId: "tts",
      kind: "file",
      path: "files/run_1/tts/out.wav",
      mime: "audio/wav",
      bytes: 5_000_000_000,
      sha256: "0".repeat(64),
    });
    const vector = Buffer.from(new Float32Array([0.5, -1]).buffer);
    await db.insert(t.embeddings).values({
      id: "e_1",
      ownerKind: "doc",
      ownerId: "d_1",
      chunkText: "xin chào",
      vector,
    });
    const [wf] = await db.select().from(t.workflows);
    expect(wf).toMatchObject({ json: { nodes: [1] }, tags: [] });
    expect(wf?.createdAt).toBeInstanceOf(Date);
    const [artifact] = await db.select().from(t.artifacts);
    expect(artifact?.bytes).toBe(5_000_000_000);
    const [emb] = await db.select().from(t.embeddings);
    expect(Buffer.compare(emb?.vector ?? Buffer.alloc(0), vector)).toBe(0);
    await db.delete(t.workflows).where(eq(t.workflows.id, "wf_1"));
    expect(await db.select().from(t.runs)).toEqual([]);
    expect(await db.select().from(t.artifacts)).toEqual([]);
  });

  it("enforce the node-run attempt unique index", async () => {
    await db.insert(t.workflows).values({ id: "wf_2", name: "x", json: {} });
    await db.insert(t.runs).values({
      id: "run_2",
      workflowId: "wf_2",
      version: 1,
      status: "running",
      trigger: "manual",
      inputsJson: {},
    });
    const row = { runId: "run_2", nodeId: "a", status: "running" } as const;
    await db.insert(t.nodeRuns).values({ id: "n1", ...row });
    await expect(db.insert(t.nodeRuns).values({ id: "n2", ...row })).rejects.toThrow();
  });
});
