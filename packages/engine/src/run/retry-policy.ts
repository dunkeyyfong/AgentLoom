import {
  type ErrorCode,
  type NodeInstance,
  RetryPolicy,
  type SerializedError,
  type Workflow,
} from "@agentloom/schema";

export const DEFAULT_RETRY_BASE_MS = 1000;
/** Cap of a computed backoff delay (execution-engine §5). */
export const MAX_RETRY_DELAY_MS = 60_000;

export type ResolvedRetryPolicy = RetryPolicy & { baseMs: number };

/** `node.retry` → `defaults.retry` → schema defaults (max 2, exponential, 1 s, transient classes). */
export function resolveRetryPolicy(node: NodeInstance, wf: Workflow): ResolvedRetryPolicy {
  const policy = node.retry ?? wf.defaults?.retry ?? RetryPolicy.parse({});
  return { ...policy, baseMs: policy.baseMs ?? DEFAULT_RETRY_BASE_MS };
}

/** Retry only what the thrower marked retryable and the policy lists by class. */
export function shouldRetry(error: SerializedError, policy: ResolvedRetryPolicy): boolean {
  return error.retryable && error.errorClass !== undefined && policy.on.includes(error.errorClass);
}

/**
 * Wait before the next try after `failures` failed tries on the same model: the error's
 * `details.retryAfterMs` when given; otherwise `baseMs` (fixed) or full jitter
 * `random() × baseMs × 2^(failures − 1)` (exponential), capped at 60 s.
 */
export function retryDelay(
  policy: ResolvedRetryPolicy,
  failures: number,
  error: SerializedError,
  random: () => number,
): number {
  const after = error.details?.retryAfterMs;
  if (typeof after === "number" && Number.isFinite(after) && after > 0) return after;
  const raw =
    policy.backoff === "fixed" ? policy.baseMs : random() * policy.baseMs * 2 ** (failures - 1);
  return Math.min(MAX_RETRY_DELAY_MS, Math.round(raw));
}

const PROVIDER_CODES: ReadonlySet<ErrorCode> = new Set([
  "PROVIDER_AUTH",
  "PROVIDER_RATE_LIMIT",
  "PROVIDER_QUOTA",
  "PROVIDER_TIMEOUT",
  "PROVIDER_UNAVAILABLE",
  "PROVIDER_INVALID_OUTPUT",
  "MODEL_CAPABILITY_MISSING",
]);

/** Errors that move a node to its next `provider.fallback` model once retries are used up. */
export function isProviderError(code: ErrorCode): boolean {
  return PROVIDER_CODES.has(code);
}
