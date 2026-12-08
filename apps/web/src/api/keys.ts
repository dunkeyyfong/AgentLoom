/** TanStack Query keys (§21.2): one factory, so invalidation never misses a key. */
export const keys = {
  nodeTypes: () => ["nodeTypes"] as const,
  workflows: (params: Record<string, unknown> = {}) => ["workflows", params] as const,
  workflowsAll: () => ["workflows"] as const,
  workflow: (id: string) => ["workflow", id] as const,
  runs: (params: Record<string, unknown> = {}) => ["runs", params] as const,
  run: (runId: string) => ["run", runId] as const,
  runNode: (runId: string, nodeId: string) => ["runNode", runId, nodeId] as const,
  providers: () => ["providers"] as const,
  credentials: () => ["credentials"] as const,
  models: (providerId: string) => ["models", providerId] as const,
  settings: () => ["settings"] as const,
};
