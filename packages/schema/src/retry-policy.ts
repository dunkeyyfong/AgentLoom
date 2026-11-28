import { z } from "zod";
import { ErrorClass } from "./error-class.js";

export const DEFAULT_RETRY_ON: ErrorClass[] = ["rate_limit", "timeout", "5xx", "network"];

/** Missing `max`, `backoff` and `on` are filled with their defaults when parsed. */
export const RetryPolicy = z.strictObject({
  max: z.number().int().min(0).max(10).default(2),
  backoff: z.enum(["fixed", "exponential"]).default("exponential"),
  /** Defaults to 1000 ms at run time when absent. */
  baseMs: z.number().int().positive().optional(),
  on: z.array(ErrorClass).default(() => [...DEFAULT_RETRY_ON]),
});
export type RetryPolicy = z.infer<typeof RetryPolicy>;
