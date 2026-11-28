import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import Database from "better-sqlite3";
import { type BetterSQLite3Database, drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { migrationsDir } from "../../migrations-dir.js";
import * as schema from "./schema.js";

export type SqliteDb = BetterSQLite3Database<typeof schema>;

export interface SqliteDatabase {
  dialect: "sqlite";
  db: SqliteDb;
  /** Raw driver, for pragmas and tests. */
  client: Database.Database;
  close(): Promise<void>;
}

export interface OpenSqliteOptions {
  /** Apply pending migrations (default `true`). */
  migrate?: boolean;
}

/**
 * Opens (and creates) the SQLite database: WAL journal, foreign keys on, 5 s busy timeout
 * (ADR-0003), then applies the shipped migrations. `":memory:"` is allowed for tests.
 */
export function openSqlite(file: string, opts: OpenSqliteOptions = {}): SqliteDatabase {
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  const client = new Database(file);
  client.pragma("journal_mode = WAL");
  client.pragma("foreign_keys = ON");
  client.pragma("busy_timeout = 5000");
  const db = drizzle(client, { schema });
  if (opts.migrate !== false) migrate(db, { migrationsFolder: migrationsDir("sqlite") });
  return {
    dialect: "sqlite",
    db,
    client,
    close: async () => {
      client.close();
    },
  };
}
