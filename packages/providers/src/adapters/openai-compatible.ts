import { readFile as fsReadFile } from "node:fs/promises";
import {
  type Capabilities,
  type I18nText,
  type ModelInfo,
  type ModelProvider,
  type ProviderBilling,
  type ProviderKind,
  TEXT_ONLY_CAPABILITIES,
} from "@agentloom/schema";
import { checkHealth, createHttpClient, readJson, sseJson } from "../http-client.js";
import { httpError, invalidOutput } from "../http-errors.js";
import {
  type ReadFile,
  StreamAccumulator,
  StreamChunk,
  toModelInfos,
  toRequestBody,
} from "./openai-compatible-map.js";

export interface OpenAiCompatibleOptions {
  /** `ModelRef` prefix, e.g. "openrouter", "ollama", "my-gateway". */
  id: string;
  kind: Extract<ProviderKind, "api" | "gateway" | "local">;
  displayName: I18nText;
  billing: ProviderBilling;
  /** Base URL including `/v1`, e.g. `https://openrouter.ai/api/v1`. */
  baseUrl: string;
  /** Sent as `Authorization: Bearer …`; never logged or put in errors. */
  apiKey?: string;
  headers?: Record<string, string>;
  fetch?: typeof fetch;
  readFile?: ReadFile;
  now?: () => number;
  /** `healthCheck` timeout (default 5 s). */
  healthTimeoutMs?: number;
}

/**
 * One adapter for every OpenAI-compatible endpoint: OpenRouter, 9Router, LiteLLM, Ollama,
 * LM Studio, vLLM or any custom base URL (providers.md §1–2). Plain `fetch`, no SDK.
 */
export function createOpenAiCompatibleProvider(opts: OpenAiCompatibleOptions): ModelProvider {
  const readFile = opts.readFile ?? ((p: string) => fsReadFile(p));
  const secrets = opts.apiKey ? [opts.apiKey] : [];
  const http = createHttpClient({
    providerId: opts.id,
    baseUrl: opts.baseUrl,
    headers: {
      ...(opts.apiKey ? { authorization: `Bearer ${opts.apiKey}` } : {}),
      ...opts.headers,
    },
    secrets,
    fetch: opts.fetch,
    now: opts.now,
  });
  const known = new Map<string, Capabilities>();

  async function listModels(signal?: AbortSignal): Promise<ModelInfo[]> {
    const res = await http.send("/models", { method: "GET" }, signal);
    const models = toModelInfos(
      opts.id,
      await readJson(res, { providerId: opts.id, what: "model list", signal }),
    );
    for (const m of models) known.set(m.id, m.caps);
    return models;
  }

  return {
    id: opts.id,
    kind: opts.kind,
    displayName: opts.displayName,
    billing: opts.billing,
    listModels,
    capabilities: (model) => known.get(model) ?? TEXT_ONLY_CAPABILITIES,

    async *run(req, signal) {
      const body = await toRequestBody(req, readFile);
      const res = await http.send(
        "/chat/completions",
        {
          method: "POST",
          headers: { "content-type": "application/json", accept: "text/event-stream" },
          body: JSON.stringify(body),
        },
        signal,
      );
      const acc = new StreamAccumulator(opts.id);
      let sawDone = false;
      for await (const json of sseJson(res, { providerId: opts.id, signal, secrets })) {
        if (json === "[DONE]") {
          sawDone = true;
          break;
        }
        const chunk = StreamChunk.safeParse(json);
        if (!chunk.success) throw invalidOutput(opts.id, "a stream chunk has an unexpected shape");
        if (chunk.data.error) {
          throw httpError({
            providerId: opts.id,
            status: 502,
            body: JSON.stringify({ error: chunk.data.error }),
            retryAfter: null,
            now: http.now(),
            secrets,
          });
        }
        yield* acc.push(chunk.data);
      }
      if (!sawDone && !acc.sawFinish) {
        throw invalidOutput(opts.id, "the stream ended before it finished");
      }
      yield* acc.finish();
    },

    healthCheck: (signal) =>
      checkHealth(opts.id, listModels, {
        signal,
        timeoutMs: opts.healthTimeoutMs ?? 5000,
        now: http.now,
        secrets,
      }),
  };
}
