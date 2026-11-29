import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { AgentLoomError, type FileRef } from "@agentloom/schema";

const MIME: Record<string, string> = {
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".json": "application/json",
  ".csv": "text/csv",
  ".html": "text/html",
  ".srt": "application/x-subrip",
  ".vtt": "text/vtt",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".pdf": "application/pdf",
};

/** MIME type from a file name; `application/octet-stream` when unknown. */
export function mimeOf(name: string): string {
  return MIME[extname(name).toLowerCase()] ?? "application/octet-stream";
}

/** `ctx.files` (execution-engine §3, M1 subset): artifacts under `<filesDir>/<run>/<node>/`. */
export interface FilesFacade {
  /** Writes an artifact and returns its `FileRef`. The name is reduced to a safe base name. */
  save(name: string, data: string | Uint8Array, mime?: string): Promise<FileRef>;
  /** Reads a file a `FileRef` points to. */
  read(ref: FileRef): Promise<Buffer>;
}

/** Turns `FileRef`-style metadata into a ref for bytes already on disk (input nodes). */
export function fileRefFor(path: string, bytes: Buffer, mime = mimeOf(path)): FileRef {
  return {
    kind: "file",
    id: randomUUID(),
    path,
    mime,
    bytes: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
}

export function createFilesFacade(opts: {
  filesDir: string | undefined;
  runId: string;
  nodeId: string;
  /** Called after each save (the server indexes artifacts for downloads). */
  onSaved?: ((ref: FileRef) => Promise<void> | void) | undefined;
}): FilesFacade {
  return {
    async save(name, data, mime) {
      if (!opts.filesDir) {
        throw new AgentLoomError({
          code: "INTERNAL_ERROR",
          message: "The engine has no files folder (filesDir)",
        });
      }
      const safe =
        basename(name)
          .replace(/[^\p{L}\p{N}._ -]/gu, "_")
          .replace(/^\.+/, "") || "file";
      const dir = join(opts.filesDir, opts.runId, opts.nodeId);
      await mkdir(dir, { recursive: true });
      const path = join(dir, safe);
      const bytes = typeof data === "string" ? Buffer.from(data, "utf8") : Buffer.from(data);
      await writeFile(path, bytes);
      const ref = fileRefFor(path, bytes, mime ?? mimeOf(safe));
      await opts.onSaved?.(ref);
      return ref;
    },
    read: (ref) => readFile(ref.path),
  };
}
