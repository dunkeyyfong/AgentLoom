import { relative, resolve, sep } from "node:path";
import { type SqliteDatabase, sqliteSchema as t } from "@agentloom/db";
import type { FileRef } from "@agentloom/schema";
import { eq } from "drizzle-orm";

/** Artifacts saved by nodes, indexed so Studio can download them by id (`GET files/:id`). */
export interface ArtifactIndex {
  record(runId: string, nodeId: string, ref: FileRef): Promise<void>;
  /** The artifact's file, only when it lies inside `filesDir`. */
  find(id: string): Promise<{ path: string; mime: string; bytes: number } | undefined>;
}

export function createArtifactIndex(database: SqliteDatabase, filesDir: string): ArtifactIndex {
  const { db } = database;
  const root = resolve(filesDir);
  return {
    async record(runId, nodeId, ref) {
      db.insert(t.artifacts)
        .values({
          id: ref.id,
          runId,
          nodeId,
          kind: ref.kind,
          path: ref.path,
          mime: ref.mime,
          bytes: ref.bytes,
          sha256: ref.sha256,
        })
        .onConflictDoNothing()
        .run();
    },
    async find(id) {
      const row = db.select().from(t.artifacts).where(eq(t.artifacts.id, id)).get();
      if (!row) return undefined;
      const rel = relative(root, resolve(row.path));
      if (rel.startsWith("..") || rel.split(sep).includes("..")) return undefined;
      return { path: row.path, mime: row.mime, bytes: row.bytes };
    },
  };
}
