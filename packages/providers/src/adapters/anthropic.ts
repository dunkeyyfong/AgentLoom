import { readFile as fsReadFile } from "node:fs/promises";
import type { ModelInfo, ModelProvider } from "@agentloom/schema";
import { checkHealth, createHttpClient, readJson, sseJson } from "../http-client.js";
import { httpError, invalidOutput } from "../http-errors.js";
import {
  AnthropicAccumulator,
  AnthropicEvent,
  anthropicCapabilities,
  toAnthropicBody,
  toAnthropicModels,
} from "./anthropic-map.js";
import type { ReadFile } from "./openai-compatible-map.js";

export interface AnthropicOptions {
  /** Sent as `x-api-key`; never logged or put in errors. */
  apiKey: string;
  baseUrl?: string;
  /** `anthropic-version` header. */
  version?: string;
  fetch?: typeof fetch;
  readFile?: ReadFile;
  now?: () => number;
  healthTimeoutMs?: number;
}

/** Native Anthropic Messages API adapter (providers.md §1: `api` kind). */
export function createAnthropicProvider(opts: AnthropicOptions): ModelProvider {
  const id = "anthropic";
  const readFile = opts.readFile ?? ((p: string) => fsReadFile(p));
  const secrets = [opts.apiKey];
  const http = createHttpClient({
    providerId: id,
    baseUrl: opts.baseUrl ?? "https://api.anthropic.com/v1",
    headers: { "x-api-key": opts.apiKey, "anthropic-version": opts.version ?? "2023-06-01" },
    secrets,
    fetch: opts.fetch,
    now: opts.now,
  });

  async function listModels(signal?: AbortSignal): Promise<ModelInfo[]> {
    const res = await http.send("/models", { method: "GET" }, signal);
    return toAnthropicModels(
      id,
      await readJson(res, { providerId: id, what: "model list", signal }),
    );
  }

  return {
    id,
    kind: "api",
    displayName: "Anthropic",
    billing: "per_token",
    listModels,
    capabilities: anthropicCapabilities,

    async *run(req, signal) {
      const body = await toAnthropicBody(req, readFile);
      const res = await http.send(
        "/messages",
        {
          method: "POST",
          headers: { "content-type": "application/json", accept: "text/event-stream" },
          body: JSON.stringify(body),
        },
        signal,
      );
      const acc = new AnthropicAccumulator(id);
      for await (const json of sseJson(res, { providerId: id, signal, secrets })) {
        const event = AnthropicEvent.safeParse(json);
        if (!event.success) {
          // Unknown event types are fine; known ones with a bad shape are not.
          const type = (json as { type?: unknown } | null)?.type;
          if (typeof type === "string" && !KNOWN.has(type)) continue;
          throw invalidOutput(id, "a stream event has an unexpected shape");
        }
        if (event.data.type === "error") {
          const status = event.data.error.type === "overloaded_error" ? 529 : 502;
          throw httpError({
            providerId: id,
            status,
            body: JSON.stringify({ error: event.data.error }),
            retryAfter: null,
            now: http.now(),
            secrets,
          });
        }
        yield* acc.push(event.data);
        if (acc.sawStop) break;
      }
      if (!acc.sawStop) throw invalidOutput(id, "the stream ended before message_stop");
      yield* acc.finish();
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

const KNOWN = new Set([
  "message_start",
  "content_block_start",
  "content_block_delta",
  "content_block_stop",
  "message_delta",
  "message_stop",
  "ping",
  "error",
]);
