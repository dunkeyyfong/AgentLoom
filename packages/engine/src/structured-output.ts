import { AgentLoomError, type JsonObject } from "@agentloom/schema";
import { Ajv2020, type ValidateFunction } from "ajv/dist/2020.js";

/** Re-asks after the first answer when the output does not parse or validate (execution-engine §5). */
export const STRUCTURED_OUTPUT_REPAIRS = 2;

const ajv = new Ajv2020({ allErrors: true, strict: false });
const compiled = new WeakMap<JsonObject, ValidateFunction>();

/** Compiles (once per schema object) a JSON Schema 2020-12 validator; a bad schema is a bug. */
export function validatorFor(schema: JsonObject): ValidateFunction {
  const cached = compiled.get(schema);
  if (cached) return cached;
  let validate: ValidateFunction;
  try {
    validate = ajv.compile(schema);
  } catch (err) {
    throw new AgentLoomError({
      code: "INTERNAL_ERROR",
      message: `outputSchema is not a valid JSON Schema: ${err instanceof Error ? err.message : String(err)}`,
    });
  }
  compiled.set(schema, validate);
  return validate;
}

/**
 * The JSON value in a model answer: the whole text, or the inside of a ```json fence, or the
 * outermost {...} / [...] span. Undefined when nothing parses.
 */
export function extractJson(text: string): { ok: true; value: unknown } | { ok: false } {
  const candidates = [text.trim()];
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  if (fence?.[1]) candidates.push(fence[1].trim());
  for (const [open, close] of [
    ["{", "}"],
    ["[", "]"],
  ] as const) {
    const start = text.indexOf(open);
    const end = text.lastIndexOf(close);
    if (start >= 0 && end > start) candidates.push(text.slice(start, end + 1));
  }
  for (const c of candidates) {
    if (c === "") continue;
    try {
      return { ok: true, value: JSON.parse(c) };
    } catch {
      // try the next candidate
    }
  }
  return { ok: false };
}

/** Readable validation errors for the repair prompt: `/path: message`, at most 10. */
export function describeErrors(validate: ValidateFunction): string {
  return (validate.errors ?? [])
    .slice(0, 10)
    .map((e) => `${e.instancePath || "(root)"}: ${e.message ?? "is invalid"}`)
    .join("; ");
}

/** System instruction for models without native structured output (prompt + parse). */
export function jsonInstruction(schema: JsonObject): string {
  return [
    "Reply with only one JSON value that matches this JSON Schema.",
    "No explanations, no Markdown, no code fences.",
    `JSON Schema: ${JSON.stringify(schema)}`,
  ].join("\n");
}
