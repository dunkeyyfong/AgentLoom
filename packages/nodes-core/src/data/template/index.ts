import { defineNode, z } from "@agentloom/sdk";
import { type NodeI18n, ports } from "../../node-text.js";
import i18nJson from "./i18n.json" with { type: "json" };

const i18n = i18nJson as NodeI18n;

/** The engine renders `{{ }}` in the config, so the result is the rendered template. */
export const dataTemplate = defineNode({
  type: "data.template",
  version: 1,
  title: i18n.title,
  description: i18n.description,
  category: "data",
  level: "simple",
  icon: "file-text",
  inputs: ports(i18n.inputs, { input: { type: "any", multiple: true } }),
  outputs: ports(i18n.outputs, { text: "text" }),
  config: z.object({ template: z.string().default("") }),
  configUi: { simple: ["template"], fields: i18n.fields },
  suggestNext: ["file.save@1", "ai.prompt@1"],
  examples: [{ title: i18n.examples, config: { template: "Xin chào {{ inputs.name }}!" } }],
  run: async ({ config }) => ({ text: config.template }),
});
