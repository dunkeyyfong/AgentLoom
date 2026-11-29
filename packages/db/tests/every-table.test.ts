import { PGlite } from "@electric-sql/pglite";
import { getTableName } from "drizzle-orm";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, describe, expect, it } from "vitest";
import * as pg from "../src/dialect/pg/schema.js";
import { openSqlite } from "../src/dialect/sqlite/open-sqlite.js";
import * as sqlite from "../src/dialect/sqlite/schema.js";
import { migrationsDir } from "../src/migrations-dir.js";
import { EXPECTED_DEFAULTS, MINIMAL_ROWS } from "./fixtures/minimal-rows.js";

type AnyTable = Parameters<ReturnType<typeof pgliteDrizzle>["insert"]>[0];
const byName = <T extends object>(mod: T) =>
  new Map(Object.values(mod).map((table) => [getTableName(table), table]));

const sqliteDb = openSqlite(":memory:");
const pgClient = new PGlite();
const pgDb = pgliteDrizzle(pgClient);
afterAll(async () => {
  await sqliteDb.close();
  await pgClient.close();
});

describe.each([
  ["sqlite", byName(sqlite), async () => {}, sqliteDb.db],
  [
    "postgres",
    byName(pg),
    () => migrate(pgDb, { migrationsFolder: migrationsDir("postgres") }),
    pgDb,
  ],
] as const)("every table accepts a minimal row (%s)", (_dialect, tables, setup, db) => {
  it("inserts and reads back each table with its defaults", async () => {
    await setup();
    for (const [name, row] of MINIMAL_ROWS) {
      const table = tables.get(name) as AnyTable;
      // biome-ignore lint/suspicious/noExplicitAny: one loop over 17 differently typed tables
      await (db as any).insert(table).values(row);
      // biome-ignore lint/suspicious/noExplicitAny: same as above
      const [stored] = await (db as any).select().from(table);
      expect(stored, name).toMatchObject({ ...row, ...EXPECTED_DEFAULTS[name] });
      for (const [key, value] of Object.entries(stored as object)) {
        if (key.endsWith("At") && value !== null)
          expect(value, `${name}.${key}`).toBeInstanceOf(Date);
      }
    }
  });
});
