import { z } from "zod";

/** Retry classification set by whoever throws (execution-engine §5). */
export const ErrorClass = z.enum([
  "rate_limit",
  "timeout",
  "5xx",
  "network",
  "quota",
  "invalid_output",
]);
export type ErrorClass = z.infer<typeof ErrorClass>;
