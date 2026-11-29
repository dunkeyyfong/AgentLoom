import { runNode } from "@agentloom/sdk/testing";
import { describe, expect, it } from "vitest";
import { inputUrl } from "../../src/index.js";

describe("input.url@1", () => {
  it("passes a valid link; refuses others", async () => {
    expect((await runNode(inputUrl, { config: { url: " https://a.vn/x " } })).outputs).toEqual({
      url: "https://a.vn/x",
    });
    for (const ex of inputUrl.meta.examples) await runNode(inputUrl, { config: ex.config });
    await expect(runNode(inputUrl, { config: { url: "a.vn" } })).rejects.toMatchObject({
      code: "NODE_CONFIG_INVALID",
    });
  });
});
