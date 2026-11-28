import { fileURLToPath } from "node:url";

export type Dialect = "sqlite" | "postgres";

/** Folder of the drizzle-kit migrations shipped with this package (`packages/db/migrations/<dialect>`). */
export function migrationsDir(dialect: Dialect): string {
  const folder = dialect === "sqlite" ? "sqlite" : "pg";
  return fileURLToPath(new URL(`../migrations/${folder}`, import.meta.url));
}
