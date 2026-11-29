import { runNode } from "@agentloom/sdk/testing";
import { describe, expect, it } from "vitest";
import { inputText } from "../../src/index.js";

describe("input.text@1", () => {
  it("outputs the typed text; every example runs", async () => {
    expect((await runNode(inputText, { config: { value: "Xin chào" } })).outputs).toEqual({
      text: "Xin chào",
    });
    for (const ex of inputText.meta.examples) await runNode(inputText, { config: ex.config });
  });
});
