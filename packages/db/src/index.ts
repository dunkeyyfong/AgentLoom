// @agentloom/db — Drizzle schema and migrations (SQLite default, Postgres optional; ADR-0003).

export {
  type OpenPostgresOptions,
  openPostgres,
  type PostgresDatabase,
  type PostgresDb,
} from "./dialect/pg/open-postgres.js";
export * as pgSchema from "./dialect/pg/schema.js";
export {
  type OpenSqliteOptions,
  openSqlite,
  type SqliteDatabase,
  type SqliteDb,
} from "./dialect/sqlite/open-sqlite.js";
export * as sqliteSchema from "./dialect/sqlite/schema.js";
export { type Dialect, migrationsDir } from "./migrations-dir.js";
export {
  type AgentLoomDatabase,
  type DatabaseOpeners,
  type OpenDatabaseOptions,
  openDatabase,
  SQLITE_FILE_NAME,
} from "./open-database.js";
export { TABLE_NAMES, type TableName } from "./table-names.js";
