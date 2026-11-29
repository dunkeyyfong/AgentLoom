import { readdirSync } from "node:fs";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { openSqlite, type SqliteDatabase } from "../src/dialect/sqlite/open-sqlite.js";
import * as t from "../src/dialect/sqlite/schema.js";
import { migrationsDir } from "../src/migrations-dir.js";
import { TABLE_NAMES } from "../src/table-names.js";
import { tempDir } from "./helpers.js";

let opened: SqliteDatabase | undefined;
let cleanup: (() => void) | undefined;
afterEach(async () => {
  await opened?.close();
  opened = undefined;
  cleanup?.();
  cleanup = undefined;
});

function openTemp(): SqliteDatabase {
  const tmp = tempDir();
  cleanup = tmp.cleanup;
  opened = openSqlite(join(tmp.dir, "nested", "agentloom.db"));
  return opened;
}

async function seedRun(db: SqliteDatabase["db"]) {
  await db.insert(t.workflows).values({ id: "wf_1", name: "Tóm tắt", json: { nodes: [] } });
  await db.insert(t.workflowVersions).values({ workflowId: "wf_1", version: 1, json: { v: 1 } });
  await db.insert(t.runs).values({
    id: "run_1",
    workflowId: "wf_1",
    version: 1,
    status: "queued",
    trigger: "manual",
    inputsJson: { url: "https://example.com" },
  });
  await db
    .insert(t.nodeRuns)
    .values({ id: "nr_1", runId: "run_1", nodeId: "fetch", status: "pending" });
}

describe("openSqlite", () => {
  it("creates the file with WAL, foreign keys and every table", () => {
    const { client } = openTemp();
    expect(client.pragma("journal_mode", { simple: true })).toBe("wal");
    expect(client.pragma("foreign_keys", { simple: true })).toBe(1);
    const names = client
      .prepare(
        "select name from sqlite_master where type = 'table' and name not like '\\_\\_%' escape '\\' and name not like 'sqlite_%'",
      )
      .all()
      .map((r) => (r as { name: string }).name);
    expect(names.sort()).toEqual([...TABLE_NAMES].sort());
  });

  it("round-trips JSON, dates, booleans, blobs and defaults", async () => {
    const { db } = openTemp();
    await seedRun(db);
    const [wf] = await db.select().from(t.workflows).where(eq(t.workflows.id, "wf_1"));
    expect(wf).toMatchObject({ name: "Tóm tắt", json: { nodes: [] }, tags: [], currentVersion: 1 });
    expect(wf?.createdAt).toBeInstanceOf(Date);
    const [version] = await db.select().from(t.workflowVersions);
    expect(version?.published).toBe(false);
    const [run] = await db.select().from(t.runs);
    expect(run).toMatchObject({ costUsd: 0, tokensIn: 0, outputsJson: null, apiKeyId: null });
    const secret = Buffer.from([1, 2, 3, 255]);
    await db.insert(t.credentials).values({
      id: "cred_1",
      providerKind: "api",
      name: "OpenRouter",
      ciphertext: secret,
      iv: Buffer.alloc(12),
      tag: Buffer.alloc(16),
    });
    const [cred] = await db.select().from(t.credentials);
    expect(Buffer.compare(cred?.ciphertext ?? Buffer.alloc(0), secret)).toBe(0);
    await db.insert(t.providers).values({ id: "p_1", kind: "gateway", credentialId: "cred_1" });
    await db.delete(t.credentials);
    const [provider] = await db.select().from(t.providers);
    expect(provider).toMatchObject({ credentialId: null, enabled: true, settingsJson: {} });
  });

  it("cascades deletes from workflows to runs and node runs", async () => {
    const { db } = openTemp();
    await seedRun(db);
    await db.delete(t.workflows).where(eq(t.workflows.id, "wf_1"));
    expect(await db.select().from(t.workflowVersions)).toEqual([]);
    expect(await db.select().from(t.runs)).toEqual([]);
    expect(await db.select().from(t.nodeRuns)).toEqual([]);
  });

  it("rejects orphans and duplicate node-run attempts", async () => {
    const { db } = openTemp();
    await seedRun(db);
    expect(() =>
      db
        .insert(t.nodeRuns)
        .values({ id: "nr_2", runId: "run_1", nodeId: "fetch", status: "pending" })
        .run(),
    ).toThrow(/UNIQUE/);
    expect(() =>
      db.insert(t.jobs).values({ id: "job_1", runId: "missing", status: "queued" }).run(),
    ).toThrow(/FOREIGN KEY/);
  });

  it("re-applying migrations is a no-op", async () => {
    const tmp = tempDir();
    cleanup = tmp.cleanup;
    const file = join(tmp.dir, "agentloom.db");
    const first = openSqlite(file);
    await seedRun(first.db);
    await first.close();
    opened = openSqlite(file);
    const migrations = opened.client
      .prepare("select count(*) as n from __drizzle_migrations")
      .get();
    const shipped = readdirSync(migrationsDir("sqlite")).filter((f) => f.endsWith(".sql"));
    expect(migrations).toEqual({ n: shipped.length });
    expect(await opened.db.select().from(t.runs)).toHaveLength(1);
  });

  it("can skip migrations and open in memory", () => {
    opened = openSqlite(":memory:", { migrate: false });
    const tables = opened.client
      .prepare("select count(*) as n from sqlite_master where type = 'table'")
      .get();
    expect(tables).toEqual({ n: 0 });
  });
});
