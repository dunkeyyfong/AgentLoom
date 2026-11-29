import { type SqliteDatabase, sqliteSchema as t } from "@agentloom/db";
import type { JsonValue } from "@agentloom/schema";
import { eq } from "drizzle-orm";
import type { CacheStore } from "./cache-store.js";
import { type Clock, systemClock } from "./clock.js";

/** `CacheStore` on the SQLite `cache` table. `artifact_ids` stays empty until artifacts exist. */
export function createSqliteCacheStore(
  database: SqliteDatabase,
  opts: { clock?: Clock } = {},
): CacheStore {
  const { db } = database;
  const clock = opts.clock ?? systemClock;
  return {
    async get(key) {
      const row = db.select().from(t.cache).where(eq(t.cache.key, key)).get();
      if (!row) return undefined;
      db.update(t.cache)
        .set({ lastHitAt: new Date(clock.now()) })
        .where(eq(t.cache.key, key))
        .run();
      return { output: row.outputJson as Record<string, JsonValue> };
    },
    async put(key, nodeType, output) {
      const now = new Date(clock.now());
      db.insert(t.cache)
        .values({ key, nodeType, outputJson: output, createdAt: now, lastHitAt: now })
        .onConflictDoUpdate({
          target: t.cache.key,
          set: { nodeType, outputJson: output, createdAt: now },
        })
        .run();
    },
  };
}
