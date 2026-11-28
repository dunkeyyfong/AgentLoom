import { getTableName } from "drizzle-orm";
import { type PgTable, getTableConfig as pgConfig } from "drizzle-orm/pg-core";
import { type SQLiteTable, getTableConfig as sqliteConfig } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";
import * as pg from "../src/dialect/pg/schema.js";
import * as sqlite from "../src/dialect/sqlite/schema.js";

type Shape = {
  columns: { name: string; notNull: boolean; primary: boolean; hasDefault: boolean }[];
  primaryKeys: string[][];
  foreignKeys: { columns: string[]; table: string; onDelete: string | undefined }[];
  indexes: { name: string | undefined; columns: string[]; unique: boolean }[];
};

function colName(c: unknown): string {
  return (c as { name: string }).name;
}

function shape(cfg: ReturnType<typeof sqliteConfig> | ReturnType<typeof pgConfig>): Shape {
  return {
    columns: cfg.columns
      .map((c) => ({
        name: c.name,
        notNull: c.notNull,
        primary: c.primary,
        hasDefault: c.hasDefault,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    primaryKeys: cfg.primaryKeys.map((pk) => pk.columns.map(colName)),
    foreignKeys: cfg.foreignKeys
      .map((fk) => {
        const ref = fk.reference();
        return {
          columns: ref.columns.map(colName),
          table: getTableName(ref.foreignTable),
          onDelete: fk.onDelete,
        };
      })
      .sort((a, b) => a.columns.join().localeCompare(b.columns.join())),
    indexes: cfg.indexes
      .map((i) => ({
        name: i.config.name,
        columns: i.config.columns.map(colName),
        unique: i.config.unique,
      }))
      .sort((a, b) => String(a.name).localeCompare(String(b.name))),
  };
}

const pgByName = new Map(Object.values(pg).map((t) => [pgConfig(t as PgTable).name, t as PgTable]));

describe("SQLite and Postgres schemas are identical in shape", () => {
  it.each(Object.values(sqlite).map((t) => [sqliteConfig(t as SQLiteTable).name, t] as const))(
    "%s",
    (name, table) => {
      const other = pgByName.get(name);
      expect(other, `pg table ${name}`).toBeDefined();
      const a = shape(sqliteConfig(table as SQLiteTable));
      const b = shape(pgConfig(other as PgTable));
      expect(a).toEqual(b);
      for (const fk of a.foreignKeys) expect(fk.table).toMatch(/^[a-z_]+$/);
    },
  );
});
