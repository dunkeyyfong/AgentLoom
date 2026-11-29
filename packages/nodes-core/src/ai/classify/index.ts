import { AgentLoomError } from "@agentloom/schema";
import { defineNode, z } from "@agentloom/sdk";
import { type NodeI18n, ports, textOf } from "../../node-text.js";
import i18nJson from "./i18n.json" with { type: "json" };

const i18n = i18nJson as NodeI18n;

export const aiClassify = defineNode({
  type: "ai.classify",
  version: 1,
  title: i18n.title,
  description: i18n.description,
  category: "ai",
  level: "simple",
  icon: "tags",
  inputs: ports(i18n.inputs, { text: { type: "text", required: true } }),
  outputs: ports(i18n.outputs, { label: "text" }),
  config: z.object({
    labels: z.array(z.string().min(1)).max(20).default(["positive", "negative"]),
    instructions: z.string().default(""),
  }),
  configUi: { simple: ["labels"], fields: i18n.fields },
  suggestNext: ["logic.switch@1", "logic.if@1"],
  examples: [{ title: i18n.examples, config: { labels: ["happy", "neutral", "angry"] } }],
  run: async ({ inputs, config, ctx }) => {
    const labels = [...new Set(config.labels.map((l) => l.trim()).filter(Boolean))];
    if (labels.length < 2) {
      throw new AgentLoomError({
        code: "NODE_CONFIG_INVALID",
        message: "Add at least two groups",
        details: { nodeId: ctx.nodeId, field: "labels" },
      });
    }
    const r = await ctx.llm.generateObject<{ label: string }>({
      system: ["Pick the one group that fits the user's text best.", config.instructions]
        .filter(Boolean)
        .join("\n"),
      messages: [{ role: "user", content: textOf(inputs.text) }],
      outputSchema: {
        type: "object",
        properties: { label: { type: "string", enum: labels } },
        required: ["label"],
        additionalProperties: false,
      },
    });
    return { label: r.object.label };
  },
});
