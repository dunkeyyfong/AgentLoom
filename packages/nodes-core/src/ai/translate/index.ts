import { defineNode, z } from "@agentloom/sdk";
import { type NodeI18n, ports, textOf } from "../../node-text.js";
import { askText, LANGUAGE_NAMES } from "../run-text.js";
import i18nJson from "./i18n.json" with { type: "json" };

const i18n = i18nJson as NodeI18n;

const TARGETS = ["vi", "en", "ja", "zh", "ko", "fr", "de", "es"] as const;

export const aiTranslate = defineNode({
  type: "ai.translate",
  version: 1,
  title: i18n.title,
  description: i18n.description,
  category: "ai",
  level: "simple",
  icon: "languages",
  inputs: ports(i18n.inputs, { text: { type: "text", required: true } }),
  outputs: ports(i18n.outputs, { text: "text" }),
  config: z.object({
    targetLanguage: z.enum(TARGETS).default("en"),
    tone: z.enum(["natural", "formal"]).default("natural"),
  }),
  configUi: { simple: ["targetLanguage", "tone"], fields: i18n.fields },
  suggestNext: ["file.save@1"],
  examples: [{ title: i18n.examples, config: { targetLanguage: "vi" } }],
  run: async ({ inputs, config, ctx }) => {
    const target = LANGUAGE_NAMES[config.targetLanguage];
    const tone = config.tone === "formal" ? "a polite, formal" : "a natural, fluent";
    const system = `Translate the user's text into ${target} with ${tone} tone. Keep names, numbers, links and formatting. Reply with the translation only.`;
    return { text: await askText(ctx, system, textOf(inputs.text)) };
  },
});
