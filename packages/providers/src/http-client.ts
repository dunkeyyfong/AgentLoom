import { type HealthResult, isAgentLoomError, serializeError } from "@agentloom/schema";
import { type ErrorClassifier, httpError, invalidOutput, networkError } from "./http-errors.js";
import { sseData } from "./sse.js";

/** Rethrows the abort reason when `signal` fired, so the engine sees RUN_CANCELLED / NODE_TIMEOUT. */
export function rethrowAbort(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw signal.reason;
}

export interface HttpClientOptions {
  providerId: string;
  baseUrl: string;
  /** Sent on every request (auth headers live here and are masked in errors via `secrets`). */
  headers: Record<string, string>;
  secrets: readonly string[];
  fetch?: typeof fetch | undefined;
  now?: (() => number) | undefined;
  classify?: ErrorClassifier | undefined;
}

export interface HttpClient {
  /** Fetches `baseUrl + path`; non-2xx → mapped `AgentLoomError`, network failure → unavailable. */
  send(path: string, init: RequestInit, signal?: AbortSignal): Promise<Response>;
  now(): number;
}

/** The fetch + error mapping shared by every HTTP adapter (providers.md §2 error table). */
export function createHttpClient(opts: HttpClientOptions): HttpClient {
  const base = opts.baseUrl.replace(/\/+$/, "");
  const doFetch = opts.fetch ?? fetch;
  const now = opts.now ?? Date.now;
  return {
    now,
    async send(path, init, signal) {
      let res: Response;
      try {
        res = await doFetch(`${base}${path}`, {
          ...init,
          headers: { ...opts.headers, ...init.headers },
          ...(signal ? { signal } : {}),
        });
      } catch (err) {
        rethrowAbort(signal);
        throw networkError(opts.providerId, err, opts.secrets);
      }
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw httpError({
          providerId: opts.providerId,
          status: res.status,
          body,
          retryAfter: res.headers.get("retry-after"),
          now: now(),
          secrets: opts.secrets,
          classify: opts.classify,
        });
      }
      return res;
    },
  };
}

/** `healthCheck` via any probe (usually `listModels`), with a timeout. */
export async function checkHealth(
  providerId: string,
  probe: (signal: AbortSignal) => Promise<unknown>,
  opts: {
    signal?: AbortSignal | undefined;
    timeoutMs: number;
    now: () => number;
    secrets: readonly string[];
  },
): Promise<HealthResult> {
  const started = opts.now();
  const timeout = AbortSignal.timeout(opts.timeoutMs);
  try {
    await probe(opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout);
    return { ok: true, latencyMs: opts.now() - started };
  } catch (err) {
    const error = isAgentLoomError(err)
      ? serializeError(err)
      : serializeError(networkError(providerId, err, opts.secrets));
    return { ok: false, latencyMs: opts.now() - started, error };
  }
}

/** Response body as JSON, or `PROVIDER_INVALID_OUTPUT` naming `what`. */
export async function readJson(
  res: Response,
  opts: { providerId: string; what: string; signal?: AbortSignal | undefined },
): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    rethrowAbort(opts.signal);
    throw invalidOutput(opts.providerId, `${opts.what} is not JSON`);
  }
}

/**
 * JSON payloads of an SSE response. Yields `"[DONE]"` for the OpenAI end marker; a payload that is
 * not JSON → `PROVIDER_INVALID_OUTPUT`; a broken connection → unavailable; abort → its reason.
 */
export async function* sseJson(
  res: Response,
  opts: { providerId: string; signal: AbortSignal; secrets: readonly string[] },
): AsyncIterable<unknown> {
  if (!res.body) throw invalidOutput(opts.providerId, "empty response body");
  try {
    for await (const data of sseData(res.body)) {
      if (data === "[DONE]") {
        yield "[DONE]";
        continue;
      }
      let json: unknown;
      try {
        json = JSON.parse(data);
      } catch {
        throw invalidOutput(opts.providerId, "a stream chunk is not JSON");
      }
      yield json;
    }
  } catch (err) {
    rethrowAbort(opts.signal);
    if (isAgentLoomError(err)) throw err;
    throw networkError(opts.providerId, err, opts.secrets);
  }
}
