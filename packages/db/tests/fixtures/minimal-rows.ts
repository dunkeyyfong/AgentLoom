import type { TableName } from "../../src/table-names.js";

/**
 * Smallest valid row per table (only NOT NULL columns without defaults), in an insert order that
 * satisfies foreign keys. Shared by the SQLite and Postgres tests.
 */
export const MINIMAL_ROWS: ReadonlyArray<[TableName, Record<string, unknown>]> = [
  ["workflows", { id: "wf", name: "w", json: {} }],
  ["workflow_versions", { workflowId: "wf", version: 1, json: {} }],
  ["api_keys", { id: "key", prefix: "sk_live_ab", hash: "h", kind: "sk", name: "k" }],
  [
    "runs",
    {
      id: "run",
      workflowId: "wf",
      version: 1,
      status: "queued",
      trigger: "api",
      inputsJson: {},
      apiKeyId: "key",
    },
  ],
  ["node_runs", { id: "nr", runId: "run", nodeId: "n", status: "pending" }],
  [
    "artifacts",
    {
      id: "art",
      runId: "run",
      nodeId: "n",
      kind: "file",
      path: "p",
      mime: "text/plain",
      bytes: 1,
      sha256: "s",
    },
  ],
  ["jobs", { id: "job", runId: "run", status: "queued" }],
  [
    "run_events",
    { runId: "run", seq: 1, type: "run.started", eventJson: { seq: 1, type: "run.started" } },
  ],
  ["cache", { key: "k", nodeType: "ai.generate@1", outputJson: { text: "hi" } }],
  [
    "credentials",
    {
      id: "cred",
      providerKind: "api",
      name: "c",
      ciphertext: Buffer.from([1]),
      iv: Buffer.alloc(12),
      tag: Buffer.alloc(16),
    },
  ],
  ["providers", { id: "prov", kind: "api", credentialId: "cred" }],
  ["mcp_servers", { id: "mcp", name: "fetch", transport: "stdio" }],
  ["agents", { id: "agent", version: 1, json: {} }],
  ["threads", { id: "th", agentId: "agent" }],
  ["messages", { id: "msg", threadId: "th", role: "user", contentJson: { text: "xin chào" } }],
  [
    "embeddings",
    { id: "emb", ownerKind: "doc", ownerId: "d", chunkText: "c", vector: Buffer.alloc(8) },
  ],
  ["audit_log", { id: "audit", actor: "owner", action: "workflow.create" }],
];

/** Defaults every dialect must fill in for the rows above. */
export const EXPECTED_DEFAULTS: Partial<Record<TableName, Record<string, unknown>>> = {
  workflows: { currentVersion: 1, tags: [] },
  workflow_versions: { published: false, note: null },
  api_keys: { scopesJson: [], allowedOriginsJson: [], revokedAt: null },
  runs: { costUsd: 0, tokensIn: 0, tokensOut: 0, finishedAt: null, usePins: false },
  node_runs: { attempt: 1, tokensIn: 0, costUsd: 0 },
  jobs: { attempts: 0, lockedBy: null },
  cache: { artifactIds: [] },
  providers: { enabled: true, settingsJson: {} },
  mcp_servers: { argsJson: [], envRefsJson: {}, headersRefsJson: {}, enabled: true },
  agents: { published: false },
};
