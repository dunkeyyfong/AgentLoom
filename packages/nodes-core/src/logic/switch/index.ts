import { defineNode, z } from "@agentloom/sdk";
import { type NodeI18n, ports } from "../../node-text.js";
import { asText } from "../compare.js";
import i18nJson from "./i18n.json" with { type: "json" };

const i18n = i18nJson as NodeI18n;

/** Sends its value out of the first matching `case_N`, else `otherwise`; other ports stay inactive. */
export const logicSwitch = defineNode({
  type: "logic.switch",
  version: 1,
  title: i18n.title,
  description: i18n.description,
  category: "logic",
  level: "simple",
  icon: "git-fork",
  inputs: ports(i18n.inputs, { value: "any" }),
  outputs: ports(i18n.outputs, {
    case_1: "any",
    case_2: "any",
    case_3: "any",
    case_4: "any",
    otherwise: "any",
  }),
  config: z.object({
    value: z.string().default(""),
    cases: z.array(z.string()).max(4).default(["positive", "negative"]),
    ignoreCase: z.boolean().default(true),
  }),
  configUi: { simple: ["value", "cases"], fields: i18n.fields },
  examples: [{ title: i18n.examples, config: { cases: ["happy", "angry"] } }],
  run: async ({ inputs, config }) => {
    const norm = (s: string) => (config.ignoreCase ? s.toLocaleLowerCase() : s).trim();
    const checked = norm(asText(config.value === "" ? inputs.value : config.value));
    const value = inputs.value ?? checked;
    const index = config.cases.findIndex((c) => norm(c) === checked);
    return index >= 0 ? { [`case_${index + 1}`]: value } : { otherwise: value };
  },
});
