/**
 * How a value appears inside mixed text: strings as-is, numbers/booleans via `String()`,
 * `null`/`undefined` → `""`, objects and arrays → JSON. Never throws (unserializable → `""`).
 */
export function stringifyValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    return String(value);
  }
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString();
  if (typeof value === "object") return safeJson(value) ?? "";
  return "";
}

/** `JSON.stringify` that returns `undefined` instead of throwing (cycles, BigInt). */
export function safeJson(value: unknown, indent?: number): string | undefined {
  try {
    return JSON.stringify(value, null, indent);
  } catch {
    return undefined;
  }
}
