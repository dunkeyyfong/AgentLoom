import { defineNode, z } from "@agentloom/sdk";
import { type NodeI18n, ports, textOf } from "../../node-text.js";
import { askText } from "../run-text.js";
import i18nJson from "./i18n.json" with { type: "json" };

const i18n = i18nJson as NodeI18n;

export const aiPrompt = defineNode({
  type: "ai.prompt",
  version: 1,
  title: i18n.title,
  description: i18n.description,
  category: "ai",
  level: "simple",
  icon: "sparkles",
  inputs: ports(i18n.inputs, { text: "text" }),
  outputs: ports(i18n.outputs, { text: "text" }),
  config: z.object({
    prompt: z.string().default(""),
    system: z.string().default(""),
    temperature: z.number().min(0).max(2).optional(),
  }),
  configUi: { simple: ["prompt"], fields: i18n.fields },
  suggestNext: ["file.save@1", "ai.translate@1", "output.return@1"],
  examples: [
    {
      title: i18n.examples,
      config: { prompt: "Giải thích {{ inputs.topic }} cho người mới bắt đầu" },
    },
  ],
  run: async ({ inputs, config, ctx }) => {
    const extra = textOf(inputs.text);
    const user = [config.prompt.trim(), extra.trim()].filter(Boolean).join("\n\n");
    return { text: await askText(ctx, config.system, user, config.temperature) };
  },
});
