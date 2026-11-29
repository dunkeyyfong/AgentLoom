import { AgentLoomError } from "@agentloom/schema";
import type { ErrorClassifier } from "../../http-errors.js";

/** Seconds from a google.rpc.RetryInfo `retryDelay` ("30s", "1.5s") in an error body. */
function retryDelayMs(body: string): number | undefined {
  const m = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(body);
  return m ? Math.round(Number(m[1]) * 1000) : undefined;
}

/**
 * Gemini's own error rules: an invalid key is a 400 (→ auth); `RESOURCE_EXHAUSTED` is a rate
 * limit (retry after `retryDelay`) unless it is a daily or billing quota (→ quota).
 */
export const geminiClassify: ErrorClassifier = ({
  status,
  message,
  code,
  body,
  details,
  retryAfterMs,
}) => {
  if (status === 400 && /API key not valid|API_KEY_INVALID/i.test(`${message} ${body}`)) {
    return new AgentLoomError({ code: "PROVIDER_AUTH", message, details });
  }
  if (status === 429 || /RESOURCE_EXHAUSTED/.test(code)) {
    if (/per ?day|daily|billing|limit: 0\b/i.test(message)) {
      return new AgentLoomError({ code: "PROVIDER_QUOTA", message, details });
    }
    const wait = retryDelayMs(body) ?? retryAfterMs;
    return new AgentLoomError({
      code: "PROVIDER_RATE_LIMIT",
      message,
      details: wait === undefined ? details : { ...details, retryAfterMs: wait },
    });
  }
  return undefined;
};
