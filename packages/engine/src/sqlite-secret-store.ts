import { type SqliteDatabase, sqliteSchema as t } from "@agentloom/db";
import { AgentLoomError, secretHint } from "@agentloom/schema";
import { asc, eq } from "drizzle-orm";
import { type Clock, systemClock } from "./clock.js";
import type { SecretStore, SecretSummary } from "./secret-store.js";
import { openSecret, sealSecret } from "./secrets/secret-cipher.js";

const NAME = /^[A-Za-z_][A-Za-z0-9_.-]{0,127}$/;

/** `SecretStore` on the SQLite `credentials` table, AES-256-GCM with the master key. */
export function createSqliteSecretStore(
  database: SqliteDatabase,
  masterKey: Uint8Array,
  opts: { clock?: Clock; newId?: () => string } = {},
): SecretStore {
  const { db } = database;
  const clock = opts.clock ?? systemClock;
  const newId = opts.newId ?? (() => crypto.randomUUID());

  const summary = (row: typeof t.credentials.$inferSelect): SecretSummary => ({
    id: row.id,
    name: row.name,
    providerKind: row.providerKind,
    hint: secretHint(openSecret(masterKey, row.id, row)),
    createdAt: row.createdAt.getTime(),
  });

  return {
    async save({ name, providerKind, value }) {
      if (!NAME.test(name)) {
        throw new AgentLoomError({
          code: "CONFIG_INVALID",
          message: "A secret name uses letters, digits, '_', '-', '.' and starts with a letter",
          details: { setting: "secret.name" },
        });
      }
      const id = newId();
      const sealed = sealSecret(masterKey, id, value);
      const row = { id, name, providerKind, ...sealed, createdAt: new Date(clock.now()) };
      db.transaction((tx) => {
        tx.delete(t.credentials).where(eq(t.credentials.name, name)).run();
        tx.insert(t.credentials).values(row).run();
      });
      return {
        id,
        name,
        providerKind,
        hint: secretHint(value),
        createdAt: row.createdAt.getTime(),
      };
    },
    async list() {
      return db.select().from(t.credentials).orderBy(asc(t.credentials.name)).all().map(summary);
    },
    async reveal(name) {
      const row = db.select().from(t.credentials).where(eq(t.credentials.name, name)).get();
      return row ? openSecret(masterKey, row.id, row) : undefined;
    },
    async remove(name) {
      return db.delete(t.credentials).where(eq(t.credentials.name, name)).run().changes > 0;
    },
  };
}
