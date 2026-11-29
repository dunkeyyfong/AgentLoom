import { AgentLoomError } from "@agentloom/schema";
import { defineNode, z } from "@agentloom/sdk";
import { type NodeI18n, ports } from "../../node-text.js";
import i18nJson from "./i18n.json" with { type: "json" };

const i18n = i18nJson as NodeI18n;

export const inputUrl = defineNode({
  type: "input.url",
  version: 1,
  title: i18n.title,
  description: i18n.description,
  category: "input",
  level: "simple",
  icon: "link",
  outputs: ports(i18n.outputs, { url: "text" }),
  config: z.object({ url: z.string().default("") }),
  configUi: { simple: ["url"], fields: i18n.fields },
  examples: [
    { title: i18n.examples, config: { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" } },
  ],
  run: async ({ config, ctx }) => {
    const url = config.url.trim();
    if (!/^https?:\/\/\S+$/i.test(url)) {
      throw new AgentLoomError({
        code: "NODE_CONFIG_INVALID",
        message: "Enter a link that starts with http:// or https://",
        details: { nodeId: ctx.nodeId, field: "url" },
      });
    }
    return { url };
  },
});
