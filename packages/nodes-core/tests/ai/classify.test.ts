import { runNode } from "@agentloom/sdk/testing";
import { describe, expect, it } from "vitest";
import { aiClassify } from "../../src/index.js";
import { fakeAi } from "../fake-ai.js";

describe("ai.classify@1", () => {
  it("returns one of the groups", async () => {
    const ai = fakeAi(() => '{"label":"angry"}');
    const r = await runNode(aiClassify, {
      ...ai,
      config: aiClassify.meta.examples[0]?.config ?? {},
      inputs: { text: "Tệ quá!" },
    });
    expect(r.outputs).toEqual({ label: "angry" });
    expect(ai.requests[0]?.system).toContain('"enum":["happy","neutral","angry"]');
  });
  it("needs at least two distinct groups", async () => {
    await expect(
      runNode(aiClassify, {
        ...fakeAi(() => "{}"),
        config: { labels: ["a", " a "] },
        inputs: { text: "x" },
      }),
    ).rejects.toMatchObject({ code: "NODE_CONFIG_INVALID" });
  });
});
