import { z } from "zod";
import type { ErrorClass } from "./error-class.js";

/**
 * Stable error codes (execution-engine §14). Adding one = add it here, add vi/en/ja strings in
 * `apps/web/src/i18n/<locale>/errors.json`, document it in the engine spec.
 */
export const ERROR_CODES = [
  "WORKFLOW_INVALID",
  "WORKFLOW_SCHEMA_UNSUPPORTED",
  "INPUT_INVALID",
  "NODE_TYPE_MISSING",
  "NODE_CONFIG_INVALID",
  "GRAPH_CYCLE",
  "GRAPH_INVALID",
  "PORT_TYPE_MISMATCH",
  "PORT_REQUIRED",
  "EXPR_SYNTAX",
  "EXPR_UNKNOWN_REF",
  "EXPR_NOT_ANCESTOR",
  "PROVIDER_AUTH",
  "PROVIDER_RATE_LIMIT",
  "PROVIDER_QUOTA",
  "PROVIDER_TIMEOUT",
  "PROVIDER_UNAVAILABLE",
  "PROVIDER_INVALID_OUTPUT",
  "MODEL_CAPABILITY_MISSING",
  "CLI_NOT_INSTALLED",
  "CLI_NOT_LOGGED_IN",
  "CLI_QUOTA_EXCEEDED",
  "CLI_VERSION_UNSUPPORTED",
  "CLI_FAILED",
  "MCP_SERVER_UNAVAILABLE",
  "MCP_TOOL_DENIED",
  "MCP_TOOL_FAILED",
  "WORKER_NOT_INSTALLED",
  "ENGINE_NOT_INSTALLED",
  "WORKER_CRASH",
  "FFMPEG_FAILED",
  "BUDGET_EXCEEDED",
  "RUN_CANCELLED",
  "NODE_TIMEOUT",
  "SECRET_MISSING",
  "API_KEY_INVALID",
  "AUTH_REQUIRED",
  "ORIGIN_NOT_ALLOWED",
  "API_SCOPE_DENIED",
  "API_RATE_LIMITED",
  "CONFIG_INVALID",
  "NOT_FOUND",
  "INTERNAL_ERROR",
] as const;

export const ErrorCode = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof ErrorCode>;

type Defaults = { retryable: boolean; errorClass?: ErrorClass };

const RETRYABLE: Partial<Record<ErrorCode, Defaults>> = {
  PROVIDER_RATE_LIMIT: { retryable: true, errorClass: "rate_limit" },
  PROVIDER_TIMEOUT: { retryable: true, errorClass: "timeout" },
  PROVIDER_UNAVAILABLE: { retryable: true, errorClass: "5xx" },
  PROVIDER_INVALID_OUTPUT: { retryable: true, errorClass: "invalid_output" },
  MCP_SERVER_UNAVAILABLE: { retryable: true, errorClass: "network" },
  NODE_TIMEOUT: { retryable: true, errorClass: "timeout" },
  API_RATE_LIMITED: { retryable: true, errorClass: "rate_limit" },
};

const CLASSIFIED: Partial<Record<ErrorCode, Defaults>> = {
  PROVIDER_QUOTA: { retryable: false, errorClass: "quota" },
  CLI_QUOTA_EXCEEDED: { retryable: false, errorClass: "quota" },
};

/** Default `retryable`/`errorClass` for a code; the thrower may override both. */
export function errorCodeDefaults(code: ErrorCode): Defaults {
  return RETRYABLE[code] ?? CLASSIFIED[code] ?? { retryable: false };
}
