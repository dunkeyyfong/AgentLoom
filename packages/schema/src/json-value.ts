import { z } from "zod";

/** Any value that survives `JSON.stringify` → `JSON.parse` unchanged (finite numbers only). */
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

/** A JSON object (`{ ... }`), the shape of node `config`, `vars` and error `details`. */
export type JsonObject = { [key: string]: JsonValue };

export const JsonValue: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(JsonValue),
    z.record(z.string(), JsonValue),
  ]),
);

export const JsonObject: z.ZodType<JsonObject> = z.record(z.string(), JsonValue);
