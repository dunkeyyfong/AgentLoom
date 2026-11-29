import { AgentLoomError } from "@agentloom/schema";

const KEY_PATTERNS = [/sk-[A-Za-z0-9_-]{8,}/g, /Bearer\s+[A-Za-z0-9._~+/-]+=*/gi];

/** Replaces known secret values and common key formats with `••••` (security.md §1). */
export function maskSecrets(text: string, secrets: readonly string[]): string {
  let out = text;
  for (const s of secrets) if (s.length >= 4) out = out.split(s).join("••••");
  for (const re of KEY_PATTERNS) out = out.replace(re, "••••");
  return out;
}

/** `Retry-After` as milliseconds: delta seconds or an HTTP date; undefined when absent or past. */
export function parseRetryAfter(value: string | null, now: number): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1000);
  const at = Date.parse(value);
  return Number.isNaN(at) || at <= now ? undefined : at - now;
}

/** Message and code from a JSON error body (`{ error: { message, code, type, status } }`). */
export function upstreamError(body: string): { message: string; code: string } {
  try {
    const json = JSON.parse(body) as {
      error?: { message?: unknown; code?: unknown; type?: unknown; status?: unknown };
    };
    const e = json.error;
    return {
      message: typeof e?.message === "string" ? e.message : body.slice(0, 300),
      code: [e?.code, e?.type, e?.status].filter((x) => typeof x === "string").join(" "),
    };
  } catch {
    return { message: body.slice(0, 300), code: "" };
  }
}

const QUOTA =
  /insufficient[_ ](quota|credits?|balance)|out of credits|quota exceeded|credit balance is too low/i;

/** An adapter's own rules, checked before the shared table; undefined = use the table. */
export type ErrorClassifier = (ctx: {
  status: number;
  message: string;
  code: string;
  body: string;
  details: { providerId: string; status: number };
  /** From the `Retry-After` header, when present. */
  retryAfterMs: number | undefined;
}) => AgentLoomError | undefined;

/**
 * HTTP failure → `AgentLoomError` (providers.md §2): 401/403 auth · 402 or "insufficient
 * credits/quota" quota · 429 rate limit (`details.retryAfterMs`) · 408/504 timeout · 5xx
 * unavailable · other 4xx unavailable, not retryable (a fallback model may still work).
 */
export function httpError(opts: {
  providerId: string;
  status: number;
  body: string;
  retryAfter: string | null;
  now: number;
  secrets: readonly string[];
  classify?: ErrorClassifier | undefined;
}): AgentLoomError {
  const { providerId, status } = opts;
  const up = upstreamError(opts.body);
  const message = maskSecrets(`${providerId}: HTTP ${status}: ${up.message}`, opts.secrets);
  const details = { providerId, status };
  const own = opts.classify?.({
    status,
    message,
    code: up.code,
    body: opts.body,
    details,
    retryAfterMs: parseRetryAfter(opts.retryAfter, opts.now),
  });
  if (own) return own;
  if (status === 401 || status === 403)
    return new AgentLoomError({ code: "PROVIDER_AUTH", message, details });
  if (status === 402 || QUOTA.test(`${up.code} ${up.message}`)) {
    return new AgentLoomError({ code: "PROVIDER_QUOTA", message, details });
  }
  if (status === 429) {
    const retryAfterMs = parseRetryAfter(opts.retryAfter, opts.now);
    return new AgentLoomError({
      code: "PROVIDER_RATE_LIMIT",
      message,
      details: retryAfterMs === undefined ? details : { ...details, retryAfterMs },
    });
  }
  if (status === 408 || status === 504)
    return new AgentLoomError({ code: "PROVIDER_TIMEOUT", message, details });
  if (status >= 500) return new AgentLoomError({ code: "PROVIDER_UNAVAILABLE", message, details });
  return new AgentLoomError({ code: "PROVIDER_UNAVAILABLE", message, details, retryable: false });
}

export function networkError(
  providerId: string,
  err: unknown,
  secrets: readonly string[],
): AgentLoomError {
  const reason = err instanceof Error ? err.message : String(err);
  return new AgentLoomError({
    code: "PROVIDER_UNAVAILABLE",
    message: maskSecrets(`${providerId}: cannot reach the server: ${reason}`, secrets),
    errorClass: "network",
    details: { providerId },
    cause: err,
  });
}

export function invalidOutput(providerId: string, why: string): AgentLoomError {
  return new AgentLoomError({
    code: "PROVIDER_INVALID_OUTPUT",
    message: `${providerId}: unexpected response: ${why}`,
    details: { providerId },
  });
}
