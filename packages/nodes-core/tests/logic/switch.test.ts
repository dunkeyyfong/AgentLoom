import { runNode } from "@agentloom/sdk/testing";
import { describe, expect, it } from "vitest";
import { logicSwitch } from "../../src/index.js";

describe("logic.switch@1", () => {
  it("routes to the matching case, else otherwise", async () => {
    const cfg = { cases: ["happy", "angry"] };
    expect(
      (await runNode(logicSwitch, { config: cfg, inputs: { value: "Angry" } })).outputs,
    ).toEqual({ case_2: "Angry" });
    expect((await runNode(logicSwitch, { config: cfg, inputs: { value: "meh" } })).outputs).toEqual(
      { otherwise: "meh" },
    );
    expect(
      (
        await runNode(logicSwitch, {
          config: { ...cfg, value: "happy", ignoreCase: false },
          inputs: { value: { id: 1 } },
        })
      ).outputs,
    ).toEqual({ case_1: { id: 1 } });
    expect(
      (await runNode(logicSwitch, { config: { ...cfg, value: "HAPPY", ignoreCase: false } }))
        .outputs,
    ).toEqual({
      otherwise: "HAPPY",
    });
  });
});
