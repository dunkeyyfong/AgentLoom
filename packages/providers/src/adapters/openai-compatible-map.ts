import {
  type Capabilities,
  type ChatMessage,
  type ModelInfo,
  type ProviderEvent,
  type ProviderRequest,
  TEXT_ONLY_CAPABILITIES,
} from "@agentloom/schema";
import { z } from "zod";
import { invalidOutput } from "./openai-compatible-errors.js";

/** Reads a local file (image parts are sent as data URLs). Injected so tests need no disk. */
export type ReadFile = (path: string) => Promise<Uint8Array>;

type WireContent =
  | string
  | ({ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } })[];

async function wireContent(
  content: ChatMessage["content"],
  readFile: ReadFile,
): Promise<WireContent> {
  if (typeof content === "string") return content;
  return Promise.all(
    content.map(async (part) => {
      if (part.type === "text") return { type: "text" as const, text: part.text };
      const bytes = await readFile(part.file.path);
      const url = `data:${part.file.mime};base64,${Buffer.from(bytes).toString("base64")}`;
      return { type: "image_url" as const, image_url: { url } };
    }),
  );
}

function textOf(content: ChatMessage["content"]): string {
  return typeof content === "string"
    ? content
    : content.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("");
}

/** `ProviderRequest` → OpenAI Chat Completions body (streaming, usage included). */
export async function toRequestBody(
  req: ProviderRequest,
  readFile: ReadFile,
): Promise<Record<string, unknown>> {
  const messages: Record<string, unknown>[] = [];
  if (req.system) messages.push({ role: "system", content: req.system });
  for (const m of req.messages) {
    if (m.role === "tool") {
      messages.push({ role: "tool", tool_call_id: m.toolCallId, content: textOf(m.content) });
    } else if (m.role === "assistant" && m.toolCalls?.length) {
      messages.push({
        role: "assistant",
        content: textOf(m.content) || null,
        tool_calls: m.toolCalls.map((c) => ({
          id: c.id,
          type: "function",
          function: { name: c.name, arguments: JSON.stringify(c.args ?? {}) },
        })),
      });
    } else {
      messages.push({ role: m.role, content: await wireContent(m.content, readFile) });
    }
  }
  return {
    model: req.model,
    messages,
    stream: true,
    stream_options: { include_usage: true },
    ...(req.tools?.length
      ? {
          tools: req.tools.map((t) => ({
            type: "function",
            function: {
              name: t.name,
              ...(t.description ? { description: t.description } : {}),
              parameters: t.inputSchema,
            },
          })),
        }
      : {}),
    ...(req.outputSchema
      ? {
          response_format: {
            type: "json_schema",
            json_schema: { name: "output", schema: req.outputSchema, strict: true },
          },
        }
      : {}),
    ...(req.temperature === undefined ? {} : { temperature: req.temperature }),
    ...(req.maxTokens === undefined ? {} : { max_tokens: req.maxTokens }),
  };
}

/** One streamed chunk; unknown fields are ignored (providers.md §2). */
export const StreamChunk = z.looseObject({
  choices: z
    .array(
      z.looseObject({
        delta: z
          .looseObject({
            content: z.string().nullish(),
            tool_calls: z
              .array(
                z.looseObject({
                  index: z.number().int().nonnegative(),
                  id: z.string().nullish(),
                  function: z
                    .looseObject({ name: z.string().nullish(), arguments: z.string().nullish() })
                    .nullish(),
                }),
              )
              .nullish(),
          })
          .nullish(),
        finish_reason: z.string().nullish(),
      }),
    )
    .nullish(),
  usage: z
    .looseObject({
      prompt_tokens: z.number().int().nonnegative(),
      completion_tokens: z.number().int().nonnegative(),
      cost: z.number().nonnegative().nullish(),
    })
    .nullish(),
  error: z.looseObject({ message: z.string().optional() }).nullish(),
});
export type StreamChunk = z.infer<typeof StreamChunk>;

/** Turns chunks into `ProviderEvent`s; `finish()` emits tool calls, usage and the single `done`. */
export class StreamAccumulator {
  private text = "";
  private finished = false;
  private usage: ProviderEvent | undefined;
  private readonly calls = new Map<number, { id: string; name: string; args: string }>();

  constructor(private readonly providerId: string) {}

  get sawFinish(): boolean {
    return this.finished;
  }

  *push(chunk: StreamChunk): Generator<ProviderEvent> {
    if (chunk.usage) {
      this.usage = {
        type: "usage",
        inTokens: chunk.usage.prompt_tokens,
        outTokens: chunk.usage.completion_tokens,
        ...(chunk.usage.cost == null ? {} : { costUsd: chunk.usage.cost }),
      };
    }
    for (const choice of chunk.choices ?? []) {
      const delta = choice.delta;
      if (delta?.content) {
        this.text += delta.content;
        yield { type: "text-delta", text: delta.content };
      }
      for (const tc of delta?.tool_calls ?? []) {
        const call = this.calls.get(tc.index) ?? { id: "", name: "", args: "" };
        if (tc.id) call.id = tc.id;
        if (tc.function?.name) call.name += tc.function.name;
        if (tc.function?.arguments) call.args += tc.function.arguments;
        this.calls.set(tc.index, call);
      }
      if (choice.finish_reason) this.finished = true;
    }
  }

  *finish(): Generator<ProviderEvent> {
    for (const [index, call] of [...this.calls.entries()].sort((a, b) => a[0] - b[0])) {
      if (!call.name) throw invalidOutput(this.providerId, `tool call ${index} has no name`);
      let args: unknown;
      try {
        args = call.args.trim() === "" ? {} : JSON.parse(call.args);
      } catch {
        throw invalidOutput(this.providerId, `tool call '${call.name}' arguments are not JSON`);
      }
      yield { type: "tool-call", id: call.id || `call_${index}`, name: call.name, args };
    }
    if (this.usage) yield this.usage;
    yield { type: "done", output: this.text };
  }
}

const Price = z.union([z.string(), z.number()]).nullish();
const ModelList = z.looseObject({
  data: z.array(
    z.looseObject({
      id: z.string().min(1),
      name: z.string().nullish(),
      context_length: z.number().int().positive().nullish(),
      architecture: z
        .looseObject({
          input_modalities: z.array(z.string()).nullish(),
          output_modalities: z.array(z.string()).nullish(),
        })
        .nullish(),
      supported_parameters: z.array(z.string()).nullish(),
      pricing: z.looseObject({ prompt: Price, completion: Price, image: Price }).nullish(),
    }),
  ),
});

const perMTok = (v: string | number | null | undefined) => {
  const n = Number(v);
  return v == null || !Number.isFinite(n) || n < 0 ? undefined : n * 1_000_000;
};

/**
 * `GET /models` → `ModelInfo[]`. Capabilities stay conservative (text only) unless the listing
 * says more (OpenRouter: modalities, supported parameters, context, per-token prices).
 */
export function toModelInfos(providerId: string, json: unknown): ModelInfo[] {
  const parsed = ModelList.safeParse(json);
  if (!parsed.success) throw invalidOutput(providerId, "model list is not { data: [{ id }] }");
  return parsed.data.data.map((m) => {
    const inputs = m.architecture?.input_modalities ?? [];
    const outputs = m.architecture?.output_modalities ?? [];
    const params = m.supported_parameters ?? [];
    const caps: Capabilities = {
      ...TEXT_ONLY_CAPABILITIES,
      vision: inputs.includes("image"),
      audioIn: inputs.includes("audio"),
      imageOut: outputs.includes("image"),
      tools: params.includes("tools"),
      jsonSchema: params.includes("structured_outputs"),
      ...(m.context_length ? { contextTokens: m.context_length } : {}),
    };
    const inPrice = perMTok(m.pricing?.prompt);
    const outPrice = perMTok(m.pricing?.completion);
    const image = m.pricing?.image == null ? undefined : Number(m.pricing.image);
    const pricing = {
      ...(inPrice === undefined ? {} : { inPerMTok: inPrice }),
      ...(outPrice === undefined ? {} : { outPerMTok: outPrice }),
      ...(image === undefined || !Number.isFinite(image) ? {} : { perImage: image }),
    };
    return {
      id: m.id,
      name: m.name ?? m.id,
      caps,
      ...(Object.keys(pricing).length > 0 ? { pricing } : {}),
    };
  });
}
