import { defineNode, z } from "@agentloom/sdk";
import { type NodeI18n, ports } from "../../node-text.js";
import { compare, OPERATORS } from "../compare.js";
import i18nJson from "./i18n.json" with { type: "json" };

const i18n = i18nJson as NodeI18n;

/** Sends its value out of `true` or `false`; the other port stays inactive (branch skipping). */
export const logicIf = defineNode({
  type: "logic.if",
  version: 1,
  title: i18n.title,
  description: i18n.description,
  category: "logic",
  level: "simple",
  icon: "split",
  inputs: ports(i18n.inputs, { value: "any" }),
  outputs: ports(i18n.outputs, { true: "any", false: "any" }),
  config: z.object({
    left: z.string().default(""),
    operator: z.enum(OPERATORS).default("is_not_empty"),
    right: z.string().default(""),
    ignoreCase: z.boolean().default(true),
  }),
  configUi: { simple: ["left", "operator", "right"], fields: i18n.fields },
  examples: [{ title: i18n.examples, config: { operator: "is_not_empty" } }],
  run: async ({ inputs, config }) => {
    const checked = config.left === "" ? inputs.value : config.left;
    const value = inputs.value ?? checked;
    return compare(checked, config.operator, config.right, config.ignoreCase)
      ? { true: value }
      : { false: value };
  },
});
