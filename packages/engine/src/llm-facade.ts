import {
  AgentLoomError,
  type JsonObject,
  type ModelProvider,
  type ModelProviderResolver,
  type ModelRef,
  ProviderEvent,
  type ProviderRequest,
  type RunEventBody,
} from "@agentloom/schema";
import {
  describeErrors,
  extractJson,
  jsonInstruction,
  STRUCTURED_OUTPUT_REPAIRS,
  validatorFor,
} from "./structured-output.js";

export type LlmRequest = Omit<ProviderRequest, "model">;

export interface LlmObjectResult<T = unknown> {
  /** The parsed value; it matches `outputSchema`. */
  object: T;
  /** Raw text of the accepted answer. */
  text: string;
  /** Answers it took: 1, or more after repairs (max 1 + STRUCTURED_OUTPUT_REPAIRS). */
  attempts: number;
  /** Summed over all answers. */
  usage?: { inTokens: number; outTokens: number; costUsd?: number };
}

export interface LlmResult {
  /** All text deltas joined. */
  text: string;
  /** `done.output` of the provider. */
  output: unknown;
  usage?: { inTokens: number; outTokens: number; costUsd?: number };
}

/**
 * How nodes call a model (execution-engine §3 `ctx.llm`). It always uses `ctx.model`, so the
 * engine's retry and fallback (§5) apply; text deltas and logs become run events.
 */
export interface LlmFacade {
  stream(req: LlmRequest): AsyncIterable<ProviderEvent>;
  generate(req: LlmRequest): Promise<LlmResult>;
  /**
   * Structured output (execution-engine §5): native JSON-schema output when the model has the
   * `jsonSchema` capability, else prompt + parse; an answer that does not parse or validate is
   * sent back with the errors up to 2 times, then `PROVIDER_INVALID_OUTPUT`.
   */
  generateObject<T = unknown>(
    req: LlmRequest & { outputSchema: JsonObject },
  ): Promise<LlmObjectResult<T>>;
}

export function createLlmFacade(opts: {
  model: ModelRef | undefined;
  providers: ModelProviderResolver | undefined;
  signal: AbortSignal;
  nodeId: string;
  push(event: RunEventBody): void;
}): LlmFacade {
  const { model, nodeId } = opts;

  function target(): { provider: ModelProvider; model: string } {
    if (!model) {
      throw new AgentLoomError({
        code: "INTERNAL_ERROR",
        message: `Node '${nodeId}' calls ctx.llm but has no provider`,
      });
    }
    const resolved = opts.providers?.resolve(model);
    if (!resolved) {
      throw new AgentLoomError({
        code: "PROVIDER_UNAVAILABLE",
        message: `No provider is set up for '${model}'`,
        retryable: false, // another fallback model may still work
        details: { model },
      });
    }
    return resolved;
  }

  async function* stream(req: LlmRequest): AsyncIterable<ProviderEvent> {
    const resolved = target();
    let done = false;
    for await (const raw of resolved.provider.run({ ...req, model: resolved.model }, opts.signal)) {
      const parsed = ProviderEvent.safeParse(raw);
      if (!parsed.success) {
        throw new AgentLoomError({
          code: "PROVIDER_INVALID_OUTPUT",
          message: `${resolved.provider.id} sent an event that is not a ProviderEvent`,
          details: { model: model ?? "" },
        });
      }
      const event = parsed.data;
      if (event.type === "text-delta")
        opts.push({ type: "node.text_delta", nodeId, text: event.text });
      if (event.type === "log") {
        opts.push({ type: "node.log", nodeId, level: event.level, message: event.message });
      }
      if (event.type === "done") done = true;
      yield event;
    }
    if (!done) {
      throw new AgentLoomError({
        code: "PROVIDER_INVALID_OUTPUT",
        message: `${resolved.provider.id} ended without a result`,
        details: { model: model ?? "" },
      });
    }
  }

  async function generate(req: LlmRequest): Promise<LlmResult> {
    let text = "";
    let output: unknown;
    let usage: LlmResult["usage"];
    for await (const event of stream(req)) {
      if (event.type === "text-delta") text += event.text;
      else if (event.type === "usage") {
        usage = {
          inTokens: event.inTokens,
          outTokens: event.outTokens,
          ...(event.costUsd === undefined ? {} : { costUsd: event.costUsd }),
        };
      } else if (event.type === "done") output = event.output;
    }
    return { text, output, ...(usage ? { usage } : {}) };
  }

  return {
    stream,
    generate,
    async generateObject<T>(
      req: LlmRequest & { outputSchema: JsonObject },
    ): Promise<LlmObjectResult<T>> {
      const { outputSchema, ...rest } = req;
      const validate = validatorFor(outputSchema);
      const resolved = target();
      const native = resolved.provider.capabilities(resolved.model).jsonSchema;
      const base: LlmRequest = native
        ? { ...rest, outputSchema }
        : {
            ...rest,
            system: [rest.system, jsonInstruction(outputSchema)].filter(Boolean).join("\n\n"),
          };
      let messages = [...rest.messages];
      let usage: LlmObjectResult["usage"];
      let problem = "";
      for (let attempt = 1; attempt <= 1 + STRUCTURED_OUTPUT_REPAIRS; attempt++) {
        const answer = await generate({ ...base, messages });
        if (answer.usage) {
          usage = {
            inTokens: (usage?.inTokens ?? 0) + answer.usage.inTokens,
            outTokens: (usage?.outTokens ?? 0) + answer.usage.outTokens,
            ...(answer.usage.costUsd === undefined && usage?.costUsd === undefined
              ? {}
              : { costUsd: (usage?.costUsd ?? 0) + (answer.usage.costUsd ?? 0) }),
          };
        }
        const text = answer.text || (typeof answer.output === "string" ? answer.output : "");
        const parsed = extractJson(text);
        if (parsed.ok && validate(parsed.value)) {
          return {
            object: parsed.value as T,
            text,
            attempts: attempt,
            ...(usage ? { usage } : {}),
          };
        }
        problem = parsed.ok ? describeErrors(validate) : "the answer is not valid JSON";
        if (attempt <= STRUCTURED_OUTPUT_REPAIRS) {
          opts.push({
            type: "node.log",
            nodeId,
            level: "warn",
            message: `The answer did not match the output schema (${problem}); asking again (${attempt}/${STRUCTURED_OUTPUT_REPAIRS})`,
          });
          messages = [
            ...messages,
            { role: "assistant", content: text },
            {
              role: "user",
              content: `Your answer was not valid: ${problem}. Reply again with only the corrected JSON value.`,
            },
          ];
        }
      }
      throw new AgentLoomError({
        code: "PROVIDER_INVALID_OUTPUT",
        message: `${resolved.provider.id}: the answer did not match the output schema after ${1 + STRUCTURED_OUTPUT_REPAIRS} tries: ${problem}`,
        details: { model: model ?? "" },
      });
    },
  };
}
