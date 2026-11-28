import { readFileSync } from "node:fs";
import { type PgTable, getTableConfig as pgConfig } from "drizzle-orm/pg-core";
import { type SQLiteTable, getTableConfig as sqliteConfig } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";
import * as pg from "../src/dialect/pg/schema.js";
import * as sqlite from "../src/dialect/sqlite/schema.js";
import { TABLE_NAMES } from "../src/table-names.js";

/** Tables and columns from the table in workflow-schema.md §6 (the contract). */
function specTables(): Map<string, string[]> {
  const md = readFileSync(
    new URL("../../../docs/specs/workflow-schema.md", import.meta.url),
    "utf8",
  );
  const section = md.slice(md.indexOf("## 6."), md.indexOf("## 7."));
  const tables = new Map<string, string[]>();
  for (const m of section.matchAll(/^\| `([a-z_]+)`\s*\|([^|]+)\|/gm)) {
    const columns = (m[2] ?? "")
      .replace(/\([^)]*\)/g, "")
      .split(",")
      .map((c) => c.trim().replace(/\?$/, ""));
    tables.set(m[1] ?? "", columns);
  }
  return tables;
}

const sqliteTables = new Map(
  Object.values(sqlite).map((t) => {
    const c = sqliteConfig(t as SQLiteTable);
    return [c.name, c.columns.map((col) => col.name)] as const;
  }),
);
const pgTables = new Map(
  Object.values(pg).map((t) => {
    const c = pgConfig(t as PgTable);
    return [c.name, c.columns.map((col) => col.name)] as const;
  }),
);

describe("schema matches workflow-schema.md §6", () => {
  const spec = specTables();

  it("lists 16 tables in spec order", () => {
    expect([...spec.keys()]).toEqual([...TABLE_NAMES]);
  });

  it.each([...spec.entries()])(
    "%s has exactly the spec columns in both dialects",
    (table, cols) => {
      expect(sqliteTables.get(table)?.slice().sort()).toEqual(cols.slice().sort());
      expect(pgTables.get(table)?.slice().sort()).toEqual(cols.slice().sort());
    },
  );

  it("has no tables outside the spec", () => {
    expect([...sqliteTables.keys()].sort()).toEqual([...TABLE_NAMES].sort());
    expect([...pgTables.keys()].sort()).toEqual([...TABLE_NAMES].sort());
  });
});
