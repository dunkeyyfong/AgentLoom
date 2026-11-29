import { runNode } from "@agentloom/sdk/testing";
import { describe, expect, it } from "vitest";
import { triggerManual } from "../../src/index.js";

describe("trigger.manual@1", () => {
  it("outputs the run inputs", async () => {
    expect((await runNode(triggerManual, { runInputs: { topic: "AI" } })).outputs).toEqual({
      inputs: { topic: "AI" },
    });
  });
});
