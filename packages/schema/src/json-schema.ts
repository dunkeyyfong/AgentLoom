import { z } from "zod";
import { JsonObject } from "./json-value.js";

/**
 * JSON Schema 2020-12 for a Zod schema, for the Studio form generator and OpenAPI.
 * `io: "input"` (default) describes what a caller may send (fields with defaults are optional).
 */
export function toJsonSchema(
  schema: z.ZodType,
  opts: { io?: "input" | "output" } = {},
): JsonObject {
  return JsonObject.parse(
    z.toJSONSchema(schema, { target: "draft-2020-12", io: opts.io ?? "input" }),
  );
}
