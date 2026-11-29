import { readFile as fsReadFile } from "node:fs/promises";
import {
  type Capabilities,
  type I18nText,
  isAgentLoomError,
  type ModelInfo,
  type ModelProvider,
  type ProviderBilling,
  type ProviderKind,
  serializeError,
  TEXT_ONLY_CAPABILITIES,
} from "@agentloom/schema";
import { sseData } from "../sse.js";
import { httpError, invalidOutput, maskSecrets, networkError } from "./openai-compatible-errors.js";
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

/** Rethrows the abort reason when `signal` fired, so the engine sees RUN_CANCELLED / NODE_TIMEOUT. */
function rethrowAbort(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw signal.reason;
}

/**
 * One adapter for every OpenAI-compatible endpoint: OpenRouter, 9Router, LiteLLM, Ollama,
 * LM Studio, vLLM or any custom base URL (providers.md §1–2). Plain `fetch`, no SDK.
 */
export function createOpenAiCompatibleProvider(opts: OpenAiCompatibleOptions): ModelProvider {
  const base = opts.baseUrl.replace(/\/+$/, "");
  const doFetch = opts.fetch ?? fetch;
  const readFile = opts.readFile ?? ((p: string) => fsReadFile(p));
  const now = opts.now ?? Date.now;
  const secrets = opts.apiKey ? [opts.apiKey] : [];
  const headers = {
    ...(opts.apiKey ? { authorization: `Bearer ${opts.apiKey}` } : {}),
    ...opts.headers,
  };
  const known = new Map<string, Capabilities>();

  async function request(path: string, init: RequestInit, signal?: AbortSignal): Promise<Response> {
    let res: Response;
    try {
      res = await doFetch(`${base}${path}`, {
        ...init,
        headers: { ...headers, ...init.headers },
        ...(signal ? { signal } : {}),
      });
    } catch (err) {
      rethrowAbort(signal);
      throw networkError(opts.id, err, secrets);
    }
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw httpError({
        providerId: opts.id,
        status: res.status,
        body,
        retryAfter: res.headers.get("retry-after"),
        now: now(),
        secrets,
      });
    }
    return res;
  }

  async function listModels(signal?: AbortSignal): Promise<ModelInfo[]> {
    const res = await request("/models", { method: "GET" }, signal);
    let json: unknown;
    try {
      json = await res.json();
    } catch (err) {
      rethrowAbort(signal);
      throw invalidOutput(opts.id, `model list is not JSON (${maskSecrets(String(err), secrets)})`);
    }
    const models = toModelInfos(opts.id, json);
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
      const res = await request(
        "/chat/completions",
        {
          method: "POST",
          headers: { "content-type": "application/json", accept: "text/event-stream" },
          body: JSON.stringify(body),
        },
        signal,
      );
      if (!res.body) throw invalidOutput(opts.id, "empty response body");
      const acc = new StreamAccumulator(opts.id);
      let sawDone = false;
      try {
        for await (const data of sseData(res.body)) {
          if (data === "[DONE]") {
            sawDone = true;
            break;
          }
          let json: unknown;
          try {
            json = JSON.parse(data);
          } catch {
            throw invalidOutput(opts.id, "a stream chunk is not JSON");
          }
          const chunk = StreamChunk.safeParse(json);
          if (!chunk.success)
            throw invalidOutput(opts.id, "a stream chunk has an unexpected shape");
          if (chunk.data.error) {
            throw httpError({
              providerId: opts.id,
              status: 502,
              body: JSON.stringify({ error: chunk.data.error }),
              retryAfter: null,
              now: now(),
              secrets,
            });
          }
          yield* acc.push(chunk.data);
        }
      } catch (err) {
        rethrowAbort(signal);
        if (isAgentLoomError(err)) throw err;
        throw networkError(opts.id, err, secrets);
      }
      if (!sawDone && !acc.sawFinish)
        throw invalidOutput(opts.id, "the stream ended before it finished");
      yield* acc.finish();
    },

    async healthCheck(signal) {
      const started = now();
      const timeout = AbortSignal.timeout(opts.healthTimeoutMs ?? 5000);
      try {
        await listModels(signal ? AbortSignal.any([signal, timeout]) : timeout);
        return { ok: true, latencyMs: now() - started };
      } catch (err) {
        const error = isAgentLoomError(err)
          ? serializeError(err)
          : serializeError(networkError(opts.id, err, secrets));
        return { ok: false, latencyMs: now() - started, error };
      }
    },
  };
}
