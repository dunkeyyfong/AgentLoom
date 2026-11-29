import {
  AgentLoomError,
  type ModelProviderResolver,
  type ModelRef,
  ProviderEvent,
  type ProviderRequest,
  type RunEventBody,
} from "@agentloom/schema";

export type LlmRequest = Omit<ProviderRequest, "model">;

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
}

export function createLlmFacade(opts: {
  model: ModelRef | undefined;
  providers: ModelProviderResolver | undefined;
  signal: AbortSignal;
  nodeId: string;
  push(event: RunEventBody): void;
}): LlmFacade {
  const { model, nodeId } = opts;

  async function* stream(req: LlmRequest): AsyncIterable<ProviderEvent> {
    if (!model) {
      throw new AgentLoomError({
        code: "INTERNAL_ERROR",
        message: `Node '${nodeId}' calls ctx.llm but has no provider`,
      });
    }
    const target = opts.providers?.resolve(model);
    if (!target) {
      throw new AgentLoomError({
        code: "PROVIDER_UNAVAILABLE",
        message: `No provider is set up for '${model}'`,
        retryable: false, // another fallback model may still work
        details: { model },
      });
    }
    let done = false;
    for await (const raw of target.provider.run({ ...req, model: target.model }, opts.signal)) {
      const parsed = ProviderEvent.safeParse(raw);
      if (!parsed.success) {
        throw new AgentLoomError({
          code: "PROVIDER_INVALID_OUTPUT",
          message: `${target.provider.id} sent an event that is not a ProviderEvent`,
          details: { model },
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
        message: `${target.provider.id} ended without a result`,
        details: { model },
      });
    }
  }

  return {
    stream,
    async generate(req) {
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
    },
  };
}
