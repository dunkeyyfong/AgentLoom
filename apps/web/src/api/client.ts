import { AgentLoomError, ErrorCode } from "@agentloom/schema";

export const API_BASE = "/api/studio";

/**
 * Typed fetch for the Studio API (§21). Error bodies `{ error: { code, message, details? } }`
 * become `AgentLoomError`s; anything else (network, HTML, unknown code) becomes `INTERNAL_ERROR`.
 */
export async function api<T>(
  path: string,
  init: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(new URL(`${API_BASE}${path}`, window.location.origin), {
      method: init.method ?? "GET",
      credentials: "same-origin",
      headers: init.body === undefined ? {} : { "content-type": "application/json" },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      ...(init.signal ? { signal: init.signal } : {}),
    });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === "AbortError") throw cause;
    throw new AgentLoomError({ code: "INTERNAL_ERROR", message: "Network error", cause });
  }
  if (res.status === 204) return undefined as T;
  const body: unknown = await res.json().catch(() => undefined);
  if (res.ok) return body as T;
  const err = (body as { error?: { code?: unknown; message?: unknown; details?: unknown } })?.error;
  const code = ErrorCode.safeParse(err?.code);
  throw new AgentLoomError({
    code: code.success ? code.data : "INTERNAL_ERROR",
    message: typeof err?.message === "string" ? err.message : `HTTP ${res.status}`,
    ...(err?.details && typeof err.details === "object"
      ? { details: err.details as Record<string, never> }
      : {}),
  });
}
