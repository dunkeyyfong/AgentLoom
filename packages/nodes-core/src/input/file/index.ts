import { readFile } from "node:fs/promises";
import { AgentLoomError } from "@agentloom/schema";
import { defineNode, fileRefFor, z } from "@agentloom/sdk";
import { type NodeI18n, ports } from "../../node-text.js";
import i18nJson from "./i18n.json" with { type: "json" };

const i18n = i18nJson as NodeI18n;

export const inputFile = defineNode({
  type: "input.file",
  version: 1,
  title: i18n.title,
  description: i18n.description,
  category: "input",
  level: "simple",
  icon: "file",
  outputs: ports(i18n.outputs, { file: "file" }),
  config: z.object({ path: z.string().default("") }),
  configUi: { simple: ["path"], fields: i18n.fields },
  permissions: { fs: "data" },
  cacheable: false,
  suggestNext: ["file.save@1"],
  examples: [{ title: i18n.examples, config: { path: "" } }],
  run: async ({ config, ctx }) => {
    if (config.path.trim() === "") {
      throw new AgentLoomError({
        code: "NODE_CONFIG_INVALID",
        message: "Choose a file",
        details: { nodeId: ctx.nodeId, field: "path" },
      });
    }
    let bytes: Buffer;
    try {
      bytes = await readFile(config.path);
    } catch {
      throw new AgentLoomError({
        code: "NODE_CONFIG_INVALID",
        message: "The file cannot be read",
        details: { nodeId: ctx.nodeId, field: "path" },
      });
    }
    return { file: fileRefFor(config.path, bytes) };
  },
});
