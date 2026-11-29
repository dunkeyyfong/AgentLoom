import type { JsonObject } from "@agentloom/schema";
import { defineNode, z } from "@agentloom/sdk";
import { type NodeI18n, ports, textOf } from "../../node-text.js";
import i18nJson from "./i18n.json" with { type: "json" };

const i18n = i18nJson as NodeI18n;

const Field = z.object({
  name: z
    .string()
    .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "Use letters, digits and _")
    .default("value"),
  type: z.enum(["text", "number", "yes_no", "list"]).default("text"),
  description: z.string().default(""),
});

const JSON_TYPE = {
  text: { type: "string" },
  number: { type: "number" },
  yes_no: { type: "boolean" },
  list: { type: "array", items: { type: "string" } },
} as const;

/** JSON Schema of the object the AI must return (all fields required, nothing extra). */
export function extractSchema(fields: z.infer<typeof Field>[]): JsonObject {
  return {
    type: "object",
    properties: Object.fromEntries(
      fields.map((f) => [
        f.name,
        { ...JSON_TYPE[f.type], ...(f.description ? { description: f.description } : {}) },
      ]),
    ),
    required: fields.map((f) => f.name),
    additionalProperties: false,
  };
}

export const aiExtract = defineNode({
  type: "ai.extract",
  version: 1,
  title: i18n.title,
  description: i18n.description,
  category: "ai",
  level: "simple",
  icon: "table-properties",
  inputs: ports(i18n.inputs, { text: { type: "text", required: true } }),
  outputs: ports(i18n.outputs, { data: "json" }),
  config: z.object({
    fields: z
      .array(Field)
      .min(1)
      .max(30)
      .default([{ name: "summary", type: "text", description: "" }]),
  }),
  configUi: { simple: ["fields"], fields: i18n.fields },
  suggestNext: ["data.template@1", "logic.if@1", "file.save@1"],
  examples: [
    {
      title: i18n.examples,
      config: {
        fields: [
          { name: "name", type: "text", description: "The person's full name" },
          { name: "email", type: "text", description: "Their email address" },
        ],
      },
    },
  ],
  run: async ({ inputs, config, ctx }) => {
    const r = await ctx.llm.generateObject({
      system:
        "Extract the requested fields from the user's text. Use an empty string, 0, false or [] when a value is not in the text. Never invent facts.",
      messages: [{ role: "user", content: textOf(inputs.text) }],
      outputSchema: extractSchema(config.fields),
    });
    return { data: r.object as JsonObject };
  },
});
