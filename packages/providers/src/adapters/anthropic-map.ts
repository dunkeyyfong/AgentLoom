import {
  type Capabilities,
  type ChatMessage,
  type ModelInfo,
  type ProviderEvent,
  type ProviderRequest,
  TEXT_ONLY_CAPABILITIES,
} from "@agentloom/schema";
import { z } from "zod";
import { invalidOutput } from "../http-errors.js";
import type { ReadFile } from "./openai-compatible-map.js";

/** The Messages API requires `max_tokens`; used when the request has none. */
export const ANTHROPIC_DEFAULT_MAX_TOKENS = 4096;

type Block = Record<string, unknown>;

async function blocks(m: ChatMessage, readFile: ReadFile): Promise<Block[]> {
  if (m.role === "tool") {
    const text =
      typeof m.content === "string"
        ? m.content
        : m.content.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("");
    return [{ type: "tool_result", tool_use_id: m.toolCallId, content: text }];
  }
  const out: Block[] = [];
  const parts =
    typeof m.content === "string" ? [{ type: "text" as const, text: m.content }] : m.content;
  for (const part of parts) {
    if (part.type === "text") {
      if (part.text !== "") out.push({ type: "text", text: part.text });
    } else {
      const data = Buffer.from(await readFile(part.file.path)).toString("base64");
      out.push({ type: "image", source: { type: "base64", media_type: part.file.mime, data } });
    }
  }
  for (const call of m.toolCalls ?? []) {
    out.push({ type: "tool_use", id: call.id, name: call.name, input: call.args ?? {} });
  }
  return out;
}

/**
 * `ProviderRequest` → Messages API body. `system` messages join the `system` field; tool results
 * become user turns; consecutive turns of one role are merged (the API wants them to alternate).
 * `outputSchema` is not sent: there is no native JSON-schema output (M1-07 prompts + parses).
 */
export async function toAnthropicBody(
  req: ProviderRequest,
  readFile: ReadFile,
): Promise<Record<string, unknown>> {
  const system = [
    req.system,
    ...req.messages
      .filter((m) => m.role === "system")
      .map((m) => (typeof m.content === "string" ? m.content : "")),
  ]
    .filter((s): s is string => Boolean(s))
    .join("\n\n");
  const turns: { role: "user" | "assistant"; content: Block[] }[] = [];
  for (const m of req.messages) {
    if (m.role === "system") continue;
    const role = m.role === "assistant" ? "assistant" : "user";
    const content = await blocks(m, readFile);
    const last = turns.at(-1);
    if (last?.role === role) last.content.push(...content);
    else turns.push({ role, content });
  }
  return {
    model: req.model,
    max_tokens: req.maxTokens ?? ANTHROPIC_DEFAULT_MAX_TOKENS,
    stream: true,
    ...(system ? { system } : {}),
    messages: turns,
    ...(req.tools?.length
      ? {
          tools: req.tools.map((t) => ({
            name: t.name,
            ...(t.description ? { description: t.description } : {}),
            input_schema: t.inputSchema,
          })),
        }
      : {}),
    ...(req.temperature === undefined ? {} : { temperature: req.temperature }),
  };
}

const Usage = z.looseObject({
  input_tokens: z.number().int().nonnegative().nullish(),
  output_tokens: z.number().int().nonnegative().nullish(),
});

/** One streamed Messages API event; unknown event types and fields are ignored. */
export const AnthropicEvent = z.union([
  z.looseObject({
    type: z.literal("message_start"),
    message: z.looseObject({ usage: Usage.nullish() }),
  }),
  z.looseObject({
    type: z.literal("content_block_start"),
    index: z.number().int().nonnegative(),
    content_block: z.looseObject({
      type: z.string(),
      id: z.string().nullish(),
      name: z.string().nullish(),
    }),
  }),
  z.looseObject({
    type: z.literal("content_block_delta"),
    index: z.number().int().nonnegative(),
    delta: z.looseObject({
      type: z.string(),
      text: z.string().nullish(),
      partial_json: z.string().nullish(),
    }),
  }),
  z.looseObject({ type: z.literal("message_delta"), usage: Usage.nullish() }),
  z.looseObject({ type: z.literal("message_stop") }),
  z.looseObject({
    type: z.literal("error"),
    error: z.looseObject({ type: z.string(), message: z.string() }),
  }),
  z.looseObject({ type: z.enum(["ping", "content_block_stop"]) }),
]);
export type AnthropicEvent = z.infer<typeof AnthropicEvent>;

/** Turns Messages API events into `ProviderEvent`s; `finish()` emits tool calls, usage, `done`. */
export class AnthropicAccumulator {
  private text = "";
  private inTokens = 0;
  private outTokens = 0;
  private stopped = false;
  private readonly tools = new Map<number, { id: string; name: string; json: string }>();

  constructor(private readonly providerId: string) {}

  get sawStop(): boolean {
    return this.stopped;
  }

  *push(e: AnthropicEvent): Generator<ProviderEvent> {
    switch (e.type) {
      case "message_start":
        this.inTokens = e.message.usage?.input_tokens ?? 0;
        this.outTokens = e.message.usage?.output_tokens ?? 0;
        return;
      case "content_block_start":
        if (e.content_block.type === "tool_use") {
          this.tools.set(e.index, {
            id: e.content_block.id ?? `call_${e.index}`,
            name: e.content_block.name ?? "",
            json: "",
          });
        }
        return;
      case "content_block_delta":
        if (e.delta.type === "text_delta" && e.delta.text) {
          this.text += e.delta.text;
          yield { type: "text-delta", text: e.delta.text };
        } else if (e.delta.type === "input_json_delta" && e.delta.partial_json) {
          const tool = this.tools.get(e.index);
          if (tool) tool.json += e.delta.partial_json;
        }
        return;
      case "message_delta":
        if (e.usage?.output_tokens != null) this.outTokens = e.usage.output_tokens;
        if (e.usage?.input_tokens != null) this.inTokens = e.usage.input_tokens;
        return;
      case "message_stop":
        this.stopped = true;
        return;
      default:
        return;
    }
  }

  *finish(): Generator<ProviderEvent> {
    for (const [index, tool] of [...this.tools.entries()].sort((a, b) => a[0] - b[0])) {
      if (!tool.name) throw invalidOutput(this.providerId, `tool use ${index} has no name`);
      let args: unknown;
      try {
        args = tool.json.trim() === "" ? {} : JSON.parse(tool.json);
      } catch {
        throw invalidOutput(this.providerId, `tool use '${tool.name}' input is not JSON`);
      }
      yield { type: "tool-call", id: tool.id, name: tool.name, args };
    }
    yield { type: "usage", inTokens: this.inTokens, outTokens: this.outTokens };
    yield { type: "done", output: this.text };
  }
}

const AnthropicModels = z.looseObject({
  data: z.array(z.looseObject({ id: z.string().min(1), display_name: z.string().nullish() })),
});

/** Claude models are known to take images and tools; anything else stays conservative. */
export function anthropicCapabilities(model: string): Capabilities {
  return model.startsWith("claude-")
    ? { ...TEXT_ONLY_CAPABILITIES, vision: true, tools: true }
    : TEXT_ONLY_CAPABILITIES;
}

export function toAnthropicModels(providerId: string, json: unknown): ModelInfo[] {
  const parsed = AnthropicModels.safeParse(json);
  if (!parsed.success) throw invalidOutput(providerId, "model list is not { data: [{ id }] }");
  return parsed.data.data.map((m) => ({
    id: m.id,
    name: m.display_name ?? m.id,
    caps: anthropicCapabilities(m.id),
  }));
}
