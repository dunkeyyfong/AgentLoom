/** The 16 tables of workflow-schema.md §6, in spec order. */
export const TABLE_NAMES = [
  "workflows",
  "workflow_versions",
  "runs",
  "node_runs",
  "artifacts",
  "jobs",
  "cache",
  "credentials",
  "providers",
  "mcp_servers",
  "api_keys",
  "agents",
  "threads",
  "messages",
  "embeddings",
  "audit_log",
] as const;
export type TableName = (typeof TABLE_NAMES)[number];
