import { readFile } from "node:fs/promises";

/** Reads a local file (image / audio parts are sent inline). Injected so tests need no disk. */
export type ReadFile = (path: string) => Promise<Uint8Array>;

export const readLocalFile: ReadFile = (path) => readFile(path);
