import { defineNode, z } from "@agentloom/sdk";
import { type NodeI18n, ports, textOf } from "../../node-text.js";
import { askText, LANGUAGE_NAMES } from "../run-text.js";
import i18nJson from "./i18n.json" with { type: "json" };

const i18n = i18nJson as NodeI18n;

const LENGTH = {
  short: "Summarize the text in 2 to 3 sentences.",
  medium: "Summarize the text in one paragraph.",
  bullets: "Summarize the text as 3 to 7 short bullet points.",
} as const;

export const aiSummarize = defineNode({
  type: "ai.summarize",
  version: 1,
  title: i18n.title,
  description: i18n.description,
  category: "ai",
  level: "simple",
  icon: "list-collapse",
  inputs: ports(i18n.inputs, { text: { type: "text", required: true } }),
  outputs: ports(i18n.outputs, { text: "text" }),
  config: z.object({
    length: z.enum(["short", "medium", "bullets"]).default("short"),
    language: z.enum(["same", "vi", "en", "ja"]).default("same"),
  }),
  configUi: { simple: ["length", "language"], fields: i18n.fields },
  suggestNext: ["file.save@1", "ai.translate@1"],
  examples: [{ title: i18n.examples, config: { length: "short" } }],
  run: async ({ inputs, config, ctx }) => {
    const language =
      config.language === "same"
        ? "Answer in the same language as the text."
        : `Answer in ${LANGUAGE_NAMES[config.language]}.`;
    const system = `${LENGTH[config.length]} ${language} Reply with the summary only.`;
    return { text: await askText(ctx, system, textOf(inputs.text)) };
  },
});
