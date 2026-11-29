import { AgentLoomError } from "@agentloom/schema";
import type { NodeContext } from "@agentloom/sdk";

/** Asks the node's model with an optional system instruction and returns the answer text. */
export async function askText(
  ctx: NodeContext,
  system: string,
  user: string,
  temperature?: number,
): Promise<string> {
  if (user.trim() === "") {
    throw new AgentLoomError({
      code: "PORT_REQUIRED",
      message: "There is no text to send to the AI",
      details: { nodeId: ctx.nodeId, port: "text" },
    });
  }
  const r = await ctx.llm.generate({
    ...(system ? { system } : {}),
    messages: [{ role: "user", content: user }],
    ...(temperature === undefined ? {} : { temperature }),
  });
  return r.text.trim() || (typeof r.output === "string" ? r.output.trim() : "");
}

export const LANGUAGE_NAMES: Record<string, string> = {
  vi: "Vietnamese",
  en: "English",
  ja: "Japanese",
  zh: "Chinese (Simplified)",
  ko: "Korean",
  fr: "French",
  de: "German",
  es: "Spanish",
};
