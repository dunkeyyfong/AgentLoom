import { runNode } from "@agentloom/sdk/testing";
import { describe, expect, it } from "vitest";
import { outputReturn } from "../../src/index.js";

describe("output.return@1", () => {
  it("passes the value on", async () => {
    expect((await runNode(outputReturn, { inputs: { value: 3 } })).outputs).toEqual({ value: 3 });
    expect((await runNode(outputReturn, {})).outputs).toEqual({ value: null });
  });
});
