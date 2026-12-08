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
  /** Pinned outputs replace node runs (Studio runs, or `usePins` on the API). */
  usePins: boolean;
  stopAfter?: string;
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
  usePins: boolean;
  stopAfter?: string;
  apiKeyId?: string;
}

/** One `node_runs` row as the Studio shows it (run detail, previews). */
export interface NodeRunRecord {
  id: string;
  nodeId: string;
  attempt: number;
  status: NodeRunStatus;
  output?: JsonValue;
  error?: SerializedError;
  providerUsed?: string;
  inputHash?: string;
  startedAt?: number;
  finishedAt?: number;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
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
  /**
   * Marks the run terminal and appends its `run.finished` event in one transaction, so a reader
   * never sees a terminal run without that event.
   */
  finishRun(
    id: string,
    status: "succeeded" | "failed" | "cancelled",
    patch?: { outputs?: JsonValue; errorCode?: string },
  ): Promise<RunEvent>;
  startNodeRun(nodeRun: {
    id: string;
    runId: string;
    nodeId: string;
    attempt: number;
  }): Promise<void>;
  finishNodeRun(
    id: string,
    result: {
      status: "succeeded" | "failed" | "skipped" | "cached";
      output?: Record<string, JsonValue> | undefined;
      error?: SerializedError;
      /** Hash of the node's inputs (`node_runs.input_hash`). */
      inputHash?: string;
      /** Model this attempt used (`node_runs.provider_used`). */
      providerUsed?: string;
    },
    event: RunEventBody,
  ): Promise<RunEvent>;
  /** Highest attempt number stored for a node of a run; 0 when it never started. */
  lastAttempt(runId: string, nodeId: string): Promise<number>;
  /** Nodes of a run that already finished (latest attempt wins). */
  finishedNodes(runId: string): Promise<Map<string, FinishedNode>>;
  /** Newest first; `before` = only runs started before this time (ms) for paging. */
  listRuns(query: {
    workflowId?: string;
    status?: RunStatus;
    limit?: number;
    before?: number;
  }): Promise<RunRecord[]>;
  /** Every attempt of every node of a run, by node then attempt. */
  nodeRunsOf(runId: string): Promise<NodeRunRecord[]>;
  appendEvent(runId: string, event: RunEventBody): Promise<RunEvent>;
  listEvents(runId: string, sinceSeq?: number): Promise<RunEvent[]>;
}
