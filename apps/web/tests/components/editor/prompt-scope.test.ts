import type { NodeDefinitionMeta } from "@agentloom/schema";
import { describe, expect, it } from "vitest";
import { promptScope } from "../../../src/components/editor/prompt/scope.js";
import { demoWorkflow } from "../../../src/mocks/fixtures/demo-workflow.js";
import nodeTypes from "../../../src/mocks/fixtures/node-types.json" with { type: "json" };

describe("prompt scope (§11)", () => {
  const types = new Map(
    (nodeTypes as NodeDefinitionMeta[]).map((meta) => [`${meta.type}@${meta.version}`, meta]),
  );

  it("offers workflow inputs, transitive ancestor outputs, and variables", () => {
    const doc = { ...demoWorkflow, vars: { my_var: true } };
    const scope = promptScope(doc, "save", (type) => types.get(type), "en");
    expect(scope.inputs.map(({ path }) => path)).toEqual(["inputs.topic"]);
    expect(scope.outputs.map(({ path }) => path)).toEqual([
      "nodes.input.output.text",
      "nodes.ask.output.text",
    ]);
    expect(scope.variables.map(({ path }) => path)).toEqual(['vars["my_var"]']);
    expect(
      promptScope(doc, "ask", (type) => types.get(type), "en").outputs.map(({ path }) => path),
    ).toEqual(["nodes.input.output.text"]);
  });
});
