import { runNode } from "@agentloom/sdk/testing";
import { describe, expect, it } from "vitest";
import { dataTemplate } from "../../src/index.js";

describe("data.template@1", () => {
  it("outputs the (engine-rendered) template", async () => {
    expect((await runNode(dataTemplate, { config: { template: "Xin chào An!" } })).outputs).toEqual(
      { text: "Xin chào An!" },
    );
  });
});
