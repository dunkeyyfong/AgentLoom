import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  generateDrizzleJson,
  generateMigration,
  generateSQLiteDrizzleJson,
  generateSQLiteMigration,
} from "drizzle-kit/api";
import { describe, expect, it } from "vitest";
import * as pg from "../src/dialect/pg/schema.js";
import * as sqlite from "../src/dialect/sqlite/schema.js";
import { migrationsDir } from "../src/migrations-dir.js";

function latestSnapshot(dir: string): unknown {
  const meta = join(dir, "meta");
  const last = readdirSync(meta)
    .filter((f) => f.endsWith("_snapshot.json"))
    .sort()
    .at(-1);
  if (!last) throw new Error(`no snapshot in ${meta}`);
  return JSON.parse(readFileSync(join(meta, last), "utf8"));
}

const HINT = "Schema changed without a migration: run `pnpm --filter @agentloom/db db:generate`.";

describe("committed migrations match the schema", () => {
  it("sqlite", async () => {
    const prev = latestSnapshot(migrationsDir("sqlite")) as Parameters<
      typeof generateSQLiteMigration
    >[0];
    const current = await generateSQLiteDrizzleJson(sqlite);
    expect(await generateSQLiteMigration(prev, current), HINT).toEqual([]);
  });

  it("postgres", async () => {
    const prev = latestSnapshot(migrationsDir("postgres")) as Parameters<
      typeof generateMigration
    >[0];
    const current = generateDrizzleJson(pg);
    expect(await generateMigration(prev, current), HINT).toEqual([]);
  });
});
