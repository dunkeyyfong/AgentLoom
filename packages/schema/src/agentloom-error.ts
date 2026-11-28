import { z } from "zod";
import { ErrorClass } from "./error-class.js";
import { ERROR_CODES, ErrorCode, errorCodeDefaults } from "./error-codes.js";
import { JsonObject } from "./json-value.js";

/** Wire form of an error (API responses, `node.failed` events, `node_runs.error_json`). No stack, no cause. */
export const SerializedError = z.strictObject({
  code: ErrorCode,
  message: z.string(),
  hint: z.string().optional(),
  retryable: z.boolean(),
  errorClass: ErrorClass.optional(),
  details: JsonObject.optional(),
});
export type SerializedError = z.infer<typeof SerializedError>;

export interface AgentLoomErrorOptions {
  code: ErrorCode;
  /** Developer-facing English. The UI shows `error.<CODE>.title/fix` instead. */
  message: string;
  hint?: string | undefined;
  /** Defaults per code, see `errorCodeDefaults`. */
  retryable?: boolean | undefined;
  errorClass?: ErrorClass | undefined;
  /** Must not contain secrets. */
  details?: JsonObject | undefined;
  cause?: unknown;
}

export class AgentLoomError extends Error {
  override readonly name = "AgentLoomError";
  readonly code: ErrorCode;
  readonly hint: string | undefined;
  readonly retryable: boolean;
  readonly errorClass: ErrorClass | undefined;
  readonly details: JsonObject | undefined;

  constructor(opts: AgentLoomErrorOptions) {
    super(opts.message, opts.cause === undefined ? undefined : { cause: opts.cause });
    const defaults = errorCodeDefaults(opts.code);
    this.code = opts.code;
    this.hint = opts.hint;
    this.retryable = opts.retryable ?? defaults.retryable;
    this.errorClass = opts.errorClass ?? defaults.errorClass;
    this.details = opts.details;
  }

  toJSON(): SerializedError {
    return {
      code: this.code,
      message: this.message,
      retryable: this.retryable,
      ...(this.hint === undefined ? {} : { hint: this.hint }),
      ...(this.errorClass === undefined ? {} : { errorClass: this.errorClass }),
      ...(this.details === undefined ? {} : { details: this.details }),
    };
  }

  static fromJSON(data: unknown): AgentLoomError {
    const s = SerializedError.parse(data);
    return new AgentLoomError(s);
  }
}

const CODES: ReadonlySet<string> = new Set(ERROR_CODES);

/** True for `AgentLoomError` instances, including ones from another copy of this package. */
export function isAgentLoomError(err: unknown): err is AgentLoomError {
  if (err instanceof AgentLoomError) return true;
  if (typeof err !== "object" || err === null) return false;
  if (!("name" in err && "code" in err && "toJSON" in err)) return false;
  return (
    err.name === "AgentLoomError" &&
    typeof err.code === "string" &&
    CODES.has(err.code) &&
    typeof err.toJSON === "function"
  );
}

/** Any thrown value → `SerializedError`. Unknown errors become `INTERNAL_ERROR`; stacks are dropped. */
export function serializeError(err: unknown): SerializedError {
  if (isAgentLoomError(err)) return SerializedError.parse(err.toJSON());
  const message = err instanceof Error ? err.message : "Unknown error";
  return { code: "INTERNAL_ERROR", message, retryable: false };
}
