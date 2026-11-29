import { readFile as fsReadFile } from "node:fs/promises";
import type { Capabilities, ModelInfo, ModelProvider } from "@agentloom/schema";
import { checkHealth, createHttpClient, readJson, sseJson } from "../http-client.js";
import { httpError, invalidOutput } from "../http-errors.js";
import {
  GeminiAccumulator,
  GeminiChunk,
  geminiCapabilities,
  geminiClassify,
  toGeminiBody,
  toGeminiModels,
} from "./gemini-map.js";
import type { ReadFile } from "./openai-compatible-map.js";

export interface GeminiOptions {
  /** Sent as `x-goog-api-key` (never in the URL); never logged or put in errors. */
  apiKey: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  readFile?: ReadFile;
  now?: () => number;
  healthTimeoutMs?: number;
}

/** Native Google Gemini (Generative Language API) adapter (providers.md §1: `api` kind). */
export function createGeminiProvider(opts: GeminiOptions): ModelProvider {
  const id = "gemini";
  const readFile = opts.readFile ?? ((p: string) => fsReadFile(p));
  const secrets = [opts.apiKey];
  const http = createHttpClient({
    providerId: id,
    baseUrl: opts.baseUrl ?? "https://generativelanguage.googleapis.com/v1beta",
    headers: { "x-goog-api-key": opts.apiKey },
    secrets,
    fetch: opts.fetch,
    now: opts.now,
    classify: geminiClassify,
  });
  const known = new Map<string, Capabilities>();

  async function listModels(signal?: AbortSignal): Promise<ModelInfo[]> {
    const res = await http.send("/models?pageSize=1000", { method: "GET" }, signal);
    const models = toGeminiModels(
      id,
      await readJson(res, { providerId: id, what: "model list", signal }),
    );
    for (const m of models) known.set(m.id, m.caps);
    return models;
  }

  return {
    id,
    kind: "api",
    displayName: "Google Gemini",
    billing: "per_token",
    listModels,
    capabilities: (model) => known.get(model) ?? geminiCapabilities(model),

    async *run(req, signal) {
      const body = await toGeminiBody(req, readFile);
      const res = await http.send(
        `/models/${encodeURIComponent(req.model)}:streamGenerateContent?alt=sse`,
        {
          method: "POST",
          headers: { "content-type": "application/json", accept: "text/event-stream" },
          body: JSON.stringify(body),
        },
        signal,
      );
      const acc = new GeminiAccumulator();
      for await (const json of sseJson(res, { providerId: id, signal, secrets })) {
        if ((json as { error?: unknown } | null)?.error) {
          throw httpError({
            providerId: id,
            status: Number((json as { error: { code?: unknown } }).error.code) || 502,
            body: JSON.stringify(json),
            retryAfter: null,
            now: http.now(),
            secrets,
            classify: geminiClassify,
          });
        }
        const chunk = GeminiChunk.safeParse(json);
        if (!chunk.success) throw invalidOutput(id, "a stream chunk has an unexpected shape");
        yield* acc.push(chunk.data);
      }
      yield* acc.finish(id);
    },

    healthCheck: (signal) =>
      checkHealth(id, listModels, {
        signal,
        timeoutMs: opts.healthTimeoutMs ?? 5000,
        now: http.now,
        secrets,
      }),
  };
}
