import { createHash } from "node:crypto";
import { FileRef } from "@agentloom/schema";

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** JSON with object keys sorted at every level; `undefined` becomes `null`. */
export function canonicalJson(value: unknown): string {
  if (value === undefined || value === null) return "null";
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (typeof value === "object") {
    const o = value as Record<string, unknown>;
    const body = Object.keys(o)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`);
    return `{${body.join(",")}}`;
  }
  return JSON.stringify(value);
}

/** One input's hash: a file by its `sha256`, anything else by its canonical JSON. */
function valueHash(value: unknown): string {
  const file = FileRef.safeParse(value);
  return file.success ? file.data.sha256 : sha256(canonicalJson(value));
}

/** Hash of all inputs, port names sorted (`node_runs.input_hash`). */
export function inputHash(inputs: Record<string, unknown>): string {
  const parts = Object.keys(inputs)
    .sort()
    .map((port) => `${port}=${valueHash(inputs[port])}`);
  return sha256(parts.join("\n"));
}

/**
 * Cache key (execution-engine §4) =
 * sha256(type@N + canonicalJSON(resolved config) + input hash + model ref).
 */
export function cacheKey(
  typeRef: string,
  config: unknown,
  inputsHash: string,
  modelRef: string,
): string {
  return sha256([typeRef, canonicalJson(config), inputsHash, modelRef].join("\n"));
}
