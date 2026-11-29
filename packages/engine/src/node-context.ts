import type { EngineLogger } from "./engine-logger.js";

/** What a node can push while it runs; becomes `node.text_delta` / `node.log` events. */
export type NodeEmit =
  | { type: "text_delta"; text: string }
  | { type: "log"; level: "info" | "warn" | "error"; message: string };

/**
 * The `ctx` a node's `run()` receives (execution-engine §3). M1-02 provides the fields below;
 * `llm`, `mcp`, `worker`, `files`, `ffmpeg`, `secrets` and `humanReview` arrive with their tasks.
 */
export interface NodeContext {
  runId: string;
  nodeId: string;
  attempt: number;
  /** Aborted on cancel or timeout; long work must stop when it fires. */
  signal: AbortSignal;
  log: EngineLogger;
  progress(fraction: number, message?: string): void;
  emit(event: NodeEmit): void;
}
