import { defineNode, z } from "@agentloom/sdk";
import { type NodeI18n, ports } from "../../node-text.js";
import i18nJson from "./i18n.json" with { type: "json" };

const i18n = i18nJson as NodeI18n;

/** Marks the final result; Studio shows it, workflow `outputs` usually point at it. */
export const outputReturn = defineNode({
  type: "output.return",
  version: 1,
  title: i18n.title,
  description: i18n.description,
  category: "output",
  level: "simple",
  icon: "flag",
  inputs: ports(i18n.inputs, { value: "any" }),
  outputs: ports(i18n.outputs, { value: "any" }),
  config: z.object({ name: z.string().default("result") }),
  configUi: { simple: ["name"], fields: i18n.fields },
  examples: [{ title: i18n.examples, config: { name: "answer" } }],
  run: async ({ inputs }) => ({ value: inputs.value ?? null }),
});
