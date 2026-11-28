import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { migrationsDir } from "../../migrations-dir.js";
import * as schema from "./schema.js";

export type PostgresDb = NodePgDatabase<typeof schema>;

export interface PostgresDatabase {
  dialect: "postgres";
  db: PostgresDb;
  close(): Promise<void>;
}

export interface OpenPostgresOptions {
  migrate?: boolean;
}

/** Connects to `AGENTLOOM_DB_URL` (`postgres://…`) and applies the shipped migrations. */
export async function openPostgres(
  url: string,
  opts: OpenPostgresOptions = {},
): Promise<PostgresDatabase> {
  const pool = new pg.Pool({ connectionString: url });
  const db = drizzle(pool, { schema });
  try {
    if (opts.migrate !== false) await migrate(db, { migrationsFolder: migrationsDir("postgres") });
  } catch (err) {
    await pool.end();
    throw err;
  }
  return { dialect: "postgres", db, close: () => pool.end() };
}
