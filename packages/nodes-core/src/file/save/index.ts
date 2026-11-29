import { FileRef } from "@agentloom/schema";
import { defineNode, z } from "@agentloom/sdk";
import { type NodeI18n, ports } from "../../node-text.js";
import i18nJson from "./i18n.json" with { type: "json" };

const i18n = i18nJson as NodeI18n;

/** Writes text, JSON or a copy of a file into the run's artifacts. Never cached (side effect). */
export const fileSave = defineNode({
  type: "file.save",
  version: 1,
  title: i18n.title,
  description: i18n.description,
  category: "file",
  level: "simple",
  icon: "save",
  inputs: ports(i18n.inputs, { content: { type: "any", required: true } }),
  outputs: ports(i18n.outputs, { file: "file" }),
  config: z.object({ name: z.string().min(1).default("result.txt") }),
  configUi: { simple: ["name"], fields: i18n.fields },
  sideEffects: true,
  permissions: { fs: "data" },
  examples: [{ title: i18n.examples, config: { name: "result.txt" } }],
  run: async ({ inputs, config, ctx }) => {
    const content = inputs.content;
    const ref = FileRef.safeParse(content);
    if (ref.success)
      return { file: await ctx.files.save(config.name, await ctx.files.read(ref.data)) };
    const text =
      typeof content === "string"
        ? content
        : content === undefined
          ? ""
          : JSON.stringify(content, null, 2);
    return { file: await ctx.files.save(config.name, text) };
  },
});
