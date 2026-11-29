import {
  AgentLoomError,
  type Capabilities,
  type ChatMessage,
  type ModelInfo,
  type ProviderEvent,
  type ProviderRequest,
  TEXT_ONLY_CAPABILITIES,
} from "@agentloom/schema";
import { z } from "zod";
import { type ErrorClassifier, invalidOutput } from "../http-errors.js";
import type { ReadFile } from "./openai-compatible-map.js";

type Part = Record<string, unknown>;

const textOf = (content: ChatMessage["content"]) =>
  typeof content === "string"
    ? content
    : content.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("");

/**
 * `ProviderRequest` → `generateContent` body. Roles become `user` / `model`; a tool result is a
 * `functionResponse` named after the call it answers (Gemini matches by name, not id);
 * `outputSchema` → `responseMimeType: application/json` + `responseJsonSchema`.
 */
export async function toGeminiBody(
  req: ProviderRequest,
  readFile: ReadFile,
): Promise<Record<string, unknown>> {
  const callNames = new Map<string, string>();
  for (const m of req.messages) for (const c of m.toolCalls ?? []) callNames.set(c.id, c.name);

  const system = [
    req.system,
    ...req.messages.filter((m) => m.role === "system").map((m) => textOf(m.content)),
  ]
    .filter((s): s is string => Boolean(s))
    .join("\n\n");
  const contents: { role: "user" | "model"; parts: Part[] }[] = [];
  for (const m of req.messages) {
    if (m.role === "system") continue;
    const parts: Part[] = [];
    if (m.role === "tool") {
      const name = (m.toolCallId && callNames.get(m.toolCallId)) || m.toolCallId || "tool";
      parts.push({ functionResponse: { name, response: { result: textOf(m.content) } } });
    } else {
      const items =
        typeof m.content === "string" ? [{ type: "text" as const, text: m.content }] : m.content;
      for (const item of items) {
        if (item.type === "text") {
          if (item.text !== "") parts.push({ text: item.text });
        } else {
          const data = Buffer.from(await readFile(item.file.path)).toString("base64");
          parts.push({ inlineData: { mimeType: item.file.mime, data } });
        }
      }
      for (const c of m.toolCalls ?? [])
        parts.push({ functionCall: { name: c.name, args: c.args ?? {} } });
    }
    const role = m.role === "assistant" ? "model" : "user";
    const last = contents.at(-1);
    if (last?.role === role) last.parts.push(...parts);
    else contents.push({ role, parts });
  }
  const generationConfig = {
    ...(req.temperature === undefined ? {} : { temperature: req.temperature }),
    ...(req.maxTokens === undefined ? {} : { maxOutputTokens: req.maxTokens }),
    ...(req.outputSchema
      ? { responseMimeType: "application/json", responseJsonSchema: req.outputSchema }
      : {}),
  };
  return {
    contents,
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    ...(req.tools?.length
      ? {
          tools: [
            {
              functionDeclarations: req.tools.map((t) => ({
                name: t.name,
                ...(t.description ? { description: t.description } : {}),
                parameters: t.inputSchema,
              })),
            },
          ],
        }
      : {}),
    ...(Object.keys(generationConfig).length > 0 ? { generationConfig } : {}),
  };
}

/** One streamed `GenerateContentResponse`; unknown fields are ignored. */
export const GeminiChunk = z.looseObject({
  candidates: z
    .array(
      z.looseObject({
        content: z
          .looseObject({
            parts: z
              .array(
                z.looseObject({
                  text: z.string().nullish(),
                  functionCall: z
                    .looseObject({ name: z.string().min(1), args: z.unknown().optional() })
                    .nullish(),
                }),
              )
              .nullish(),
          })
          .nullish(),
        finishReason: z.string().nullish(),
      }),
    )
    .nullish(),
  usageMetadata: z
    .looseObject({
      promptTokenCount: z.number().int().nonnegative().nullish(),
      candidatesTokenCount: z.number().int().nonnegative().nullish(),
    })
    .nullish(),
});
export type GeminiChunk = z.infer<typeof GeminiChunk>;

const BLOCKED = new Set(["SAFETY", "PROHIBITED_CONTENT", "RECITATION", "BLOCKLIST", "SPII"]);

export class GeminiAccumulator {
  private text = "";
  private chunks = 0;
  private usage: ProviderEvent | undefined;
  private readonly calls: { name: string; args: unknown }[] = [];

  *push(chunk: GeminiChunk): Generator<ProviderEvent> {
    this.chunks += 1;
    if (chunk.usageMetadata) {
      this.usage = {
        type: "usage",
        inTokens: chunk.usageMetadata.promptTokenCount ?? 0,
        outTokens: chunk.usageMetadata.candidatesTokenCount ?? 0,
      };
    }
    for (const c of chunk.candidates ?? []) {
      for (const part of c.content?.parts ?? []) {
        if (part.text) {
          this.text += part.text;
          yield { type: "text-delta", text: part.text };
        }
        if (part.functionCall)
          this.calls.push({ name: part.functionCall.name, args: part.functionCall.args ?? {} });
      }
      if (c.finishReason && BLOCKED.has(c.finishReason)) {
        yield {
          type: "log",
          level: "warn",
          message: `gemini stopped the answer: ${c.finishReason}`,
        };
      }
    }
  }

  *finish(providerId: string): Generator<ProviderEvent> {
    if (this.chunks === 0) throw invalidOutput(providerId, "the stream had no data");
    for (const [i, call] of this.calls.entries())
      yield { type: "tool-call", id: `call_${i}`, name: call.name, args: call.args };
    if (this.usage) yield this.usage;
    yield { type: "done", output: this.text };
  }
}

/** Seconds from a google.rpc.RetryInfo `retryDelay` ("30s", "1.5s") in an error body. */
function retryDelayMs(body: string): number | undefined {
  const m = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(body);
  return m ? Math.round(Number(m[1]) * 1000) : undefined;
}

/**
 * Gemini's own error rules: an invalid key is a 400 (→ auth); `RESOURCE_EXHAUSTED` is a rate
 * limit (retry after `retryDelay`) unless it is a daily or billing quota (→ quota).
 */
export const geminiClassify: ErrorClassifier = ({
  status,
  message,
  code,
  body,
  details,
  retryAfterMs,
}) => {
  if (status === 400 && /API key not valid|API_KEY_INVALID/i.test(`${message} ${body}`)) {
    return new AgentLoomError({ code: "PROVIDER_AUTH", message, details });
  }
  if (status === 429 || /RESOURCE_EXHAUSTED/.test(code)) {
    if (/per ?day|daily|billing|limit: 0\b/i.test(message)) {
      return new AgentLoomError({ code: "PROVIDER_QUOTA", message, details });
    }
    const wait = retryDelayMs(body) ?? retryAfterMs;
    return new AgentLoomError({
      code: "PROVIDER_RATE_LIMIT",
      message,
      details: wait === undefined ? details : { ...details, retryAfterMs: wait },
    });
  }
  return undefined;
};

/** Gemini models take images, audio, tools and JSON schemas; other listed models stay conservative. */
export function geminiCapabilities(model: string, contextTokens?: number): Capabilities {
  const base = model.startsWith("gemini-")
    ? { ...TEXT_ONLY_CAPABILITIES, vision: true, audioIn: true, tools: true, jsonSchema: true }
    : TEXT_ONLY_CAPABILITIES;
  return contextTokens ? { ...base, contextTokens } : base;
}

const GeminiModels = z.looseObject({
  models: z.array(
    z.looseObject({
      name: z.string().min(1),
      displayName: z.string().nullish(),
      inputTokenLimit: z.number().int().positive().nullish(),
      supportedGenerationMethods: z.array(z.string()).nullish(),
    }),
  ),
});

export function toGeminiModels(providerId: string, json: unknown): ModelInfo[] {
  const parsed = GeminiModels.safeParse(json);
  if (!parsed.success) throw invalidOutput(providerId, "model list is not { models: [{ name }] }");
  return parsed.data.models
    .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
    .map((m) => {
      const id = m.name.replace(/^models\//, "");
      return {
        id,
        name: m.displayName ?? id,
        caps: geminiCapabilities(id, m.inputTokenLimit ?? undefined),
      };
    });
}
