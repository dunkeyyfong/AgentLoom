import { AgentLoomError, type JsonValue, type SerializedError } from "@agentloom/schema";
import type { SecretStore } from "../secret-store.js";

/** `ctx.secrets` (execution-engine §3): only the names the node type declares. */
export interface SecretsFacade {
  get(name: string): Promise<string>;
}

export function createSecretsFacade(opts: {
  nodeId: string;
  /** `meta.permissions.secrets` of the node type. */
  declared: readonly string[];
  store: SecretStore | undefined;
  /** Every value handed out is pushed here so the attempt can mask it. */
  revealed: string[];
}): SecretsFacade {
  return {
    async get(name) {
      if (!opts.declared.includes(name)) {
        throw new AgentLoomError({
          code: "INTERNAL_ERROR",
          message: `Node '${opts.nodeId}' asked for secret '${name}', which its type does not declare in permissions.secrets`,
        });
      }
      const value = await opts.store?.reveal(name);
      if (value === undefined) {
        throw new AgentLoomError({
          code: "SECRET_MISSING",
          message: `Secret '${name}' is not saved`,
          details: { name, nodeId: opts.nodeId },
        });
      }
      opts.revealed.push(value);
      return value;
    },
  };
}

function maskJson(value: JsonValue, mask: (s: string) => string): JsonValue {
  if (typeof value === "string") return mask(value);
  if (Array.isArray(value)) return value.map((v) => maskJson(v, mask));
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, maskJson(v, mask)]));
  }
  return value;
}

/** The error with every string (message, hint, details) passed through `mask`. */
export function maskError(error: SerializedError, mask: (s: string) => string): SerializedError {
  return {
    ...error,
    message: mask(error.message),
    ...(error.hint === undefined ? {} : { hint: mask(error.hint) }),
    ...(error.details === undefined
      ? {}
      : { details: maskJson(error.details, mask) as SerializedError["details"] & object }),
  };
}
