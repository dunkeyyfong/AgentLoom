import { defineNode, z } from "@agentloom/sdk";
import { type NodeI18n, ports } from "../../node-text.js";
import i18nJson from "./i18n.json" with { type: "json" };

const i18n = i18nJson as NodeI18n;

export const inputText = defineNode({
  type: "input.text",
  version: 1,
  title: i18n.title,
  description: i18n.description,
  category: "input",
  level: "simple",
  icon: "type",
  outputs: ports(i18n.outputs, { text: "text" }),
  config: z.object({ value: z.string().default("") }),
  configUi: { simple: ["value"], fields: { value: { ...i18n.fields.value, widget: "textarea" } } },
  suggestNext: ["ai.prompt@1", "ai.summarize@1", "ai.translate@1"],
  examples: [
    { title: i18n.examples, config: { value: "Giải thích AI là gì cho người mới bắt đầu" } },
  ],
  run: async ({ config }) => ({ text: config.value }),
});
