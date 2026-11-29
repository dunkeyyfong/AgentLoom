import { runNode } from "@agentloom/sdk/testing";
import { describe, expect, it } from "vitest";
import { extractSchema } from "../../src/ai/extract/index.js";
import { aiExtract } from "../../src/index.js";
import { fakeAi } from "../fake-ai.js";

describe("ai.extract@1", () => {
  it("builds a strict schema from the fields and returns the object", async () => {
    const ai = fakeAi(() => '{"name":"Phong","email":"p@x.vn"}');
    const r = await runNode(aiExtract, {
      ...ai,
      config: aiExtract.meta.examples[0]?.config ?? {},
      inputs: { text: "Tôi là Phong, p@x.vn" },
    });
    expect(r.outputs).toEqual({ data: { name: "Phong", email: "p@x.vn" } });
    expect(ai.requests[0]?.system).toContain("JSON Schema");
  });
  it("maps field kinds to JSON types", () => {
    expect(
      extractSchema([
        { name: "n", type: "number", description: "" },
        { name: "ok", type: "yes_no", description: "is it?" },
        { name: "tags", type: "list", description: "" },
      ]),
    ).toEqual({
      type: "object",
      properties: {
        n: { type: "number" },
        ok: { type: "boolean", description: "is it?" },
        tags: { type: "array", items: { type: "string" } },
      },
      required: ["n", "ok", "tags"],
      additionalProperties: false,
    });
  });
});
