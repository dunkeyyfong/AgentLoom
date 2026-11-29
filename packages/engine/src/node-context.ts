import type { JsonValue, ModelRef } from "@agentloom/schema";
import type { EngineLogger } from "./engine-logger.js";
import type { FilesFacade } from "./files-facade.js";
import type { LlmFacade } from "./llm-facade.js";
import type { SecretsFacade } from "./secrets/secrets-facade.js";

/** What a node can push while it runs; becomes `node.text_delta` / `node.log` events. */
export type NodeEmit =
  | { type: "text_delta"; text: string }
  | { type: "log"; level: "info" | "warn" | "error"; message: string };

/**
 * The `ctx` a node's `run()` receives (execution-engine §3). `mcp`, `worker`, `ffmpeg` and
 * `humanReview` arrive with their tasks; `files` has the M1 subset (`save`, `read`).
 */
export interface NodeContext {
  runId: string;
  nodeId: string;
  attempt: number;
  /**
   * Model for this attempt: the node's `provider.ref` (`"default"` resolved) or, after the
   * engine gave up on it, the next `provider.fallback` model. Absent for nodes without a provider.
   */
  model?: ModelRef;
  /** Aborted on cancel or timeout; long work must stop when it fires. */
  signal: AbortSignal;
  log: EngineLogger;
  /** The run's workflow inputs (after defaults), read-only. */
  inputs: Readonly<Record<string, JsonValue>>;
  /** Artifacts of this node (`<filesDir>/<run>/<node>/`). */
  files: FilesFacade;
  /** Decrypted secrets the node type declares in `permissions.secrets`; masked in its errors/logs. */
  secrets: SecretsFacade;
  /** Calls `model` through the provider layer (needs `providers` in the engine options). */
  llm: LlmFacade;
  progress(fraction: number, message?: string): void;
  emit(event: NodeEmit): void;
}
