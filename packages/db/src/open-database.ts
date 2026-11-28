import { join } from "node:path";
import { AgentLoomError } from "@agentloom/schema";
import { openPostgres, type PostgresDatabase } from "./dialect/pg/open-postgres.js";
import { openSqlite, type SqliteDatabase } from "./dialect/sqlite/open-sqlite.js";

export type AgentLoomDatabase = SqliteDatabase | PostgresDatabase;

export interface OpenDatabaseOptions {
  /** `AGENTLOOM_DB_URL`; empty → SQLite in `dataDir`. */
  url?: string | undefined;
  /** `AGENTLOOM_DATA_DIR`; holds `agentloom.db`. */
  dataDir: string;
}

export interface DatabaseOpeners {
  openSqlite: (file: string) => SqliteDatabase;
  openPostgres: (url: string) => Promise<PostgresDatabase>;
}

const defaultOpeners: DatabaseOpeners = {
  openSqlite: (file) => openSqlite(file),
  openPostgres: (url) => openPostgres(url),
};

/** SQLite file used when no `AGENTLOOM_DB_URL` is set (ARCHITECTURE.md §4). */
export const SQLITE_FILE_NAME = "agentloom.db";

/**
 * Opens the configured database and applies migrations: Postgres for `postgres://` /
 * `postgresql://` URLs, otherwise SQLite at `<dataDir>/agentloom.db`. Error messages never contain
 * the URL (it may hold a password).
 */
export async function openDatabase(
  opts: OpenDatabaseOptions,
  openers: DatabaseOpeners = defaultOpeners,
): Promise<AgentLoomDatabase> {
  const url = opts.url?.trim();
  if (url === undefined || url === "")
    return openers.openSqlite(join(opts.dataDir, SQLITE_FILE_NAME));
  if (/^postgres(ql)?:\/\//i.test(url)) return openers.openPostgres(url);
  throw new AgentLoomError({
    code: "CONFIG_INVALID",
    message: "AGENTLOOM_DB_URL must start with postgres:// or postgresql://",
    hint: "Remove AGENTLOOM_DB_URL to use the built-in SQLite database.",
    details: { setting: "AGENTLOOM_DB_URL" },
  });
}
