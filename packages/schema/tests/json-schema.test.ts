import { describe, expect, it } from "vitest";
import { toJsonSchema } from "../src/json-schema.js";
import { NodeTypeRef } from "../src/node-type-ref.js";
import { RetryPolicy } from "../src/retry-policy.js";
import { Workflow } from "../src/workflow.js";

describe("toJsonSchema", () => {
  it("produces JSON Schema 2020-12 for the whole Workflow document", () => {
    const schema = toJsonSchema(Workflow);
    expect(schema.$schema).toBe("https://json-schema.org/draft/2020-12/schema");
    expect(schema.type).toBe("object");
    expect(schema.additionalProperties).toBe(false);
    expect(Object.keys(schema.properties as object)).toContain("nodes");
    expect(JSON.parse(JSON.stringify(schema))).toEqual(schema);
  });

  it("keeps exact patterns for refs", () => {
    expect(toJsonSchema(NodeTypeRef).pattern).toBe(
      "^[a-z][a-z0-9_]*\\.[a-z][a-z0-9_]*@[1-9][0-9]*$",
    );
  });

  it("input mode makes defaulted fields optional; output mode requires them", () => {
    expect(toJsonSchema(RetryPolicy).required).toBeUndefined();
    expect(toJsonSchema(RetryPolicy, { io: "output" }).required).toEqual(["max", "backoff", "on"]);
  });
});
