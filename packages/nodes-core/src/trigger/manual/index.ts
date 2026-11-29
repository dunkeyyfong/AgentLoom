import { defineNode, z } from "@agentloom/sdk";
import { type NodeI18n, ports } from "../../node-text.js";
import i18nJson from "./i18n.json" with { type: "json" };

const i18n = i18nJson as NodeI18n;

/** Start of a workflow run from Studio; outputs the run's inputs. */
export const triggerManual = defineNode({
  type: "trigger.manual",
  version: 1,
  title: i18n.title,
  description: i18n.description,
  category: "trigger",
  level: "simple",
  icon: "play",
  outputs: ports(i18n.outputs, { inputs: "json" }),
  config: z.object({}),
  cacheable: false,
  suggestNext: ["input.text@1", "ai.prompt@1"],
  examples: [{ title: i18n.examples, config: {} }],
  run: async ({ ctx }) => ({ inputs: { ...ctx.inputs } }),
});
