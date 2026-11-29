import { describe, expect, it } from "vitest";
import {
  describeErrors,
  extractJson,
  jsonInstruction,
  validatorFor,
} from "../src/structured-output.js";

describe("structured output helpers", () => {
  it.each([
    ['{"a":1}', { a: 1 }],
    ["  [1, 2]  ", [1, 2]],
    ['Here you go:\n```json\n{"name":"Phong"}\n```\nThanks', { name: "Phong" }],
    ['```\n{"x":true}\n```', { x: true }],
    ['Sure! {"k": "v"} hope that helps', { k: "v" }],
    ["42", 42],
  ])("extracts JSON from %j", (text, value) => {
    expect(extractJson(text)).toEqual({ ok: true, value });
  });

  it.each(["", "no json here", "{broken"])("finds nothing in %j", (text) => {
    expect(extractJson(text)).toEqual({ ok: false });
  });

  it("validates with JSON Schema 2020-12 and describes errors; caches per schema", () => {
    const schema = {
      type: "object",
      properties: { name: { type: "string" }, age: { type: "integer", minimum: 0 } },
      required: ["name"],
      additionalProperties: false,
    };
    const validate = validatorFor(schema);
    expect(validatorFor(schema)).toBe(validate);
    expect(validate({ name: "An", age: 3 })).toBe(true);
    expect(validate({ age: -1, extra: 1 })).toBe(false);
    expect(describeErrors(validate)).toBe(
      "(root): must have required property 'name'; (root): must NOT have additional properties; /age: must be >= 0",
    );
  });

  it("rejects an invalid schema as INTERNAL_ERROR", () => {
    expect(() => validatorFor({ type: "nonsense" })).toThrow(
      expect.objectContaining({ code: "INTERNAL_ERROR" }),
    );
  });

  it("the instruction carries the schema", () => {
    expect(jsonInstruction({ type: "object" })).toContain('JSON Schema: {"type":"object"}');
  });
});
