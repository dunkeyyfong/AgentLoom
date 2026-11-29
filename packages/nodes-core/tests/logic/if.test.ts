import { runNode } from "@agentloom/sdk/testing";
import { describe, expect, it } from "vitest";
import { logicIf } from "../../src/index.js";
import { compare } from "../../src/logic/compare.js";

describe("logic.if@1", () => {
  it("sends the value out of one port only", async () => {
    expect((await runNode(logicIf, { inputs: { value: "hi" } })).outputs).toEqual({ true: "hi" });
    expect((await runNode(logicIf, { inputs: { value: "" } })).outputs).toEqual({ false: "" });
    expect(
      (
        await runNode(logicIf, {
          inputs: { value: { x: 1 } },
          config: { left: "Angry", operator: "equals", right: "angry" },
        })
      ).outputs,
    ).toEqual({ true: { x: 1 } });
    expect(
      (await runNode(logicIf, { config: { left: "5", operator: "greater_than", right: "10" } }))
        .outputs,
    ).toEqual({ false: "5" });
  });
  it.each([
    ["10", "greater_than", "9", true],
    ["abc", "greater_than", "abd", false],
    ["3", "less_than", "10", true],
    ["b", "less_than", "a", false],
    ["hello world", "contains", "WORLD", true],
    ["hello", "not_contains", "x", true],
    ["2.0", "equals", "2", true],
    ["a", "not_equals", "b", true],
    ["7", "not_equals", "7.0", false],
    [[], "is_empty", "", true],
    [{}, "is_empty", "", true],
    [0, "is_empty", "", false],
    [null, "is_not_empty", "", false],
  ] as const)("compare(%j %s %j) = %s", (left, op, right, expected) => {
    expect(compare(left, op, right, true)).toBe(expected);
  });
  it("is case sensitive when asked", () => {
    expect(compare("A", "equals", "a", false)).toBe(false);
  });
});
