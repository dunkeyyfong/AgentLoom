import type { JsonValue } from "@agentloom/schema";

/** execution-engine §2 `StartRunRequest`. */
export interface StartRunRequest {
  workflowId: string;
  /** Default `"latest"`. */
  version?: number | "latest" | "draft";
  inputs: Record<string, JsonValue>;
  trigger: "manual" | "cron" | "webhook" | "folder" | "mcp" | "cli" | "api" | "sdk";
  apiKeyId?: string;
  usePins?: boolean;
  /** Stop after this top-level node in sequential plan order. */
  stopAfter?: string;
  callbackUrl?: string;
  budgetUsd?: number;
}
