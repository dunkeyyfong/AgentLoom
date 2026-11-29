import type { JsonValue, RunEvent, RunEventBody, SerializedError } from "@agentloom/schema";

export type RunStatus =
  | "queued"
  | "running"
  | "waiting_human"
  | "succeeded"
  | "failed"
  | "cancelled";
export type NodeRunStatus = "pending" | "running" | "succeeded" | "failed" | "skipped" | "cached";

export interface RunRecord {
  id: string;
  workflowId: string;
  version: number;
  status: RunStatus;
  trigger: string;
  inputs: Record<string, JsonValue>;
  outputs?: JsonValue;
  /** ms since the epoch */
  startedAt: number;
  finishedAt?: number;
  errorCode?: string;
}

export interface NewRun {
  id: string;
  workflowId: string;
  version: number;
  trigger: string;
  inputs: Record<string, JsonValue>;
  apiKeyId?: string;
}

/** A node's last finished state, used to resume a run without running it again. */
export interface FinishedNode {
  status: "succeeded" | "skipped" | "cached";
  output: Record<string, JsonValue> | undefined;
}

/**
 * Persistence for runs, node runs and the event log (tables `runs`, `node_runs`, `run_events`).
 * Every write that emits an event appends it in the same transaction, so a checkpoint is stored
 * before its `node.succeeded` is visible (execution-engine §4).
 */
export interface RunStore {
  createRun(run: NewRun): Promise<void>;
  getRun(id: string): Promise<RunRecord | undefined>;
  setRunStatus(
    id: string,
    status: RunStatus,
    patch?: { outputs?: JsonValue; errorCode?: string; finished?: boolean },
  ): Promise<void>;
  startNodeRun(nodeRun: {
    id: string;
    runId: string;
    nodeId: string;
    attempt: number;
  }): Promise<void>;
  finishNodeRun(
    id: string,
    result: {
      status: "succeeded" | "failed" | "skipped";
      output?: Record<string, JsonValue> | undefined;
      error?: SerializedError;
    },
    event: RunEventBody,
  ): Promise<RunEvent>;
  /** Nodes of a run that already finished (latest attempt wins). */
  finishedNodes(runId: string): Promise<Map<string, FinishedNode>>;
  appendEvent(runId: string, event: RunEventBody): Promise<RunEvent>;
  listEvents(runId: string, sinceSeq?: number): Promise<RunEvent[]>;
}
