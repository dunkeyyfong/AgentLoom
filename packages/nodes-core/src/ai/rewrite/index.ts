import { defineNode, z } from "@agentloom/sdk";
import { type NodeI18n, ports, textOf } from "../../node-text.js";
import { askText } from "../run-text.js";
import i18nJson from "./i18n.json" with { type: "json" };

const i18n = i18nJson as NodeI18n;

const STYLES = {
  clearer: "Rewrite the text so it is clearer and easier to read. Keep the meaning.",
  shorter: "Rewrite the text much shorter. Keep the key points.",
  friendlier: "Rewrite the text in a warmer, friendlier tone. Keep the meaning.",
  formal: "Rewrite the text in a polite, formal tone. Keep the meaning.",
} as const;

export const aiRewrite = defineNode({
  type: "ai.rewrite",
  version: 1,
  title: i18n.title,
  description: i18n.description,
  category: "ai",
  level: "simple",
  icon: "pen-line",
  inputs: ports(i18n.inputs, { text: { type: "text", required: true } }),
  outputs: ports(i18n.outputs, { text: "text" }),
  config: z.object({
    style: z.enum(["clearer", "shorter", "friendlier", "formal"]).default("clearer"),
    instructions: z.string().default(""),
  }),
  configUi: { simple: ["style"], fields: i18n.fields },
  suggestNext: ["file.save@1", "ai.translate@1"],
  examples: [{ title: i18n.examples, config: { style: "clearer" } }],
  run: async ({ inputs, config, ctx }) => {
    const system = [
      STYLES[config.style],
      "Answer in the same language as the text. Reply with the rewritten text only.",
      config.instructions,
    ]
      .filter(Boolean)
      .join("\n");
    return { text: await askText(ctx, system, textOf(inputs.text)) };
  },
});
