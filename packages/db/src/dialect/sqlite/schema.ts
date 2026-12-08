// SQLite schema (default dialect, ADR-0003). Mirrors `../pg/schema.ts` column for column;
// tests/dialect-parity.test.ts enforces it. Tables and columns: workflow-schema.md §6.
import type { JsonValue } from "@agentloom/schema";
import {
  blob,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

const json = <T = JsonValue>(name: string) => text(name, { mode: "json" }).$type<T>();
const timestamp = (name: string) => integer(name, { mode: "timestamp_ms" });
const now = () => new Date();

export const workflows = sqliteTable("workflows", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  json: json("json").notNull(),
  currentVersion: integer("current_version").notNull().default(1),
  tags: json<string[]>("tags")
    .notNull()
    .$defaultFn(() => []),
  createdAt: timestamp("created_at").notNull().$defaultFn(now),
  updatedAt: timestamp("updated_at").notNull().$defaultFn(now),
});

export const workflowVersions = sqliteTable(
  "workflow_versions",
  {
    workflowId: text("workflow_id")
      .notNull()
      .references(() => workflows.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    json: json("json").notNull(),
    note: text("note"),
    published: integer("published", { mode: "boolean" }).notNull().default(false),
    createdAt: timestamp("created_at").notNull().$defaultFn(now),
  },
  (t) => [primaryKey({ columns: [t.workflowId, t.version] })],
);

export const apiKeys = sqliteTable(
  "api_keys",
  {
    id: text("id").primaryKey(),
    prefix: text("prefix").notNull(),
    hash: text("hash").notNull(),
    kind: text("kind").notNull(),
    name: text("name").notNull(),
    scopesJson: json<string[]>("scopes_json")
      .notNull()
      .$defaultFn(() => []),
    rateLimit: integer("rate_limit"),
    budgetUsdDay: real("budget_usd_day"),
    allowedOriginsJson: json<string[]>("allowed_origins_json")
      .notNull()
      .$defaultFn(() => []),
    createdAt: timestamp("created_at").notNull().$defaultFn(now),
    revokedAt: timestamp("revoked_at"),
  },
  (t) => [uniqueIndex("api_keys_prefix_uq").on(t.prefix)],
);

export const runs = sqliteTable(
  "runs",
  {
    id: text("id").primaryKey(),
    workflowId: text("workflow_id")
      .notNull()
      .references(() => workflows.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    status: text("status").notNull(),
    trigger: text("trigger").notNull(),
    inputsJson: json("inputs_json").notNull(),
    outputsJson: json("outputs_json"),
    costUsd: real("cost_usd").notNull().default(0),
    tokensIn: integer("tokens_in").notNull().default(0),
    tokensOut: integer("tokens_out").notNull().default(0),
    apiKeyId: text("api_key_id").references(() => apiKeys.id, { onDelete: "set null" }),
    startedAt: timestamp("started_at").notNull().$defaultFn(now),
    finishedAt: timestamp("finished_at"),
    errorCode: text("error_code"),
    /** Pinned outputs apply to this run (Studio runs; API runs with `usePins`). */
    usePins: integer("use_pins", { mode: "boolean" }).notNull().default(false),
    stopAfter: text("stop_after"),
  },
  (t) => [index("runs_workflow_started_idx").on(t.workflowId, t.startedAt)],
);

export const nodeRuns = sqliteTable(
  "node_runs",
  {
    id: text("id").primaryKey(),
    runId: text("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    nodeId: text("node_id").notNull(),
    attempt: integer("attempt").notNull().default(1),
    status: text("status").notNull(),
    inputHash: text("input_hash"),
    outputJson: json("output_json"),
    errorCode: text("error_code"),
    errorJson: json("error_json"),
    providerUsed: text("provider_used"),
    tokensIn: integer("tokens_in").notNull().default(0),
    tokensOut: integer("tokens_out").notNull().default(0),
    costUsd: real("cost_usd").notNull().default(0),
    startedAt: timestamp("started_at"),
    finishedAt: timestamp("finished_at"),
  },
  (t) => [uniqueIndex("node_runs_run_node_attempt_uq").on(t.runId, t.nodeId, t.attempt)],
);

export const artifacts = sqliteTable(
  "artifacts",
  {
    id: text("id").primaryKey(),
    runId: text("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    nodeId: text("node_id").notNull(),
    kind: text("kind").notNull(),
    path: text("path").notNull(),
    mime: text("mime").notNull(),
    bytes: integer("bytes").notNull(),
    sha256: text("sha256").notNull(),
    metaJson: json("meta_json"),
  },
  (t) => [index("artifacts_run_idx").on(t.runId)],
);

export const jobs = sqliteTable(
  "jobs",
  {
    id: text("id").primaryKey(),
    runId: text("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    status: text("status").notNull(),
    lockedBy: text("locked_by"),
    leaseUntil: timestamp("lease_until"),
    runAfter: timestamp("run_after").notNull().$defaultFn(now),
    attempts: integer("attempts").notNull().default(0),
  },
  (t) => [index("jobs_status_run_after_idx").on(t.status, t.runAfter)],
);

/** Run event log for replay (execution-engine §10): one row per event, last 5,000 per run. */
export const runEvents = sqliteTable(
  "run_events",
  {
    runId: text("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    type: text("type").notNull(),
    eventJson: json("event_json").notNull(),
    at: timestamp("at").notNull().$defaultFn(now),
  },
  (t) => [primaryKey({ columns: [t.runId, t.seq] })],
);

export const cache = sqliteTable("cache", {
  key: text("key").primaryKey(),
  nodeType: text("node_type").notNull(),
  outputJson: json("output_json").notNull(),
  artifactIds: json<string[]>("artifact_ids")
    .notNull()
    .$defaultFn(() => []),
  createdAt: timestamp("created_at").notNull().$defaultFn(now),
  lastHitAt: timestamp("last_hit_at").notNull().$defaultFn(now),
});

export const credentials = sqliteTable("credentials", {
  id: text("id").primaryKey(),
  providerKind: text("provider_kind").notNull(),
  name: text("name").notNull(),
  ciphertext: blob("ciphertext", { mode: "buffer" }).notNull(),
  iv: blob("iv", { mode: "buffer" }).notNull(),
  tag: blob("tag", { mode: "buffer" }).notNull(),
  createdAt: timestamp("created_at").notNull().$defaultFn(now),
});

export const providers = sqliteTable("providers", {
  id: text("id").primaryKey(),
  kind: text("kind").notNull(),
  baseUrl: text("base_url"),
  credentialId: text("credential_id").references(() => credentials.id, { onDelete: "set null" }),
  settingsJson: json("settings_json")
    .notNull()
    .$defaultFn(() => ({})),
  modelsCacheJson: json("models_cache_json"),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
});

export const mcpServers = sqliteTable("mcp_servers", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  transport: text("transport").notNull(),
  command: text("command"),
  argsJson: json<string[]>("args_json")
    .notNull()
    .$defaultFn(() => []),
  url: text("url"),
  envRefsJson: json("env_refs_json")
    .notNull()
    .$defaultFn(() => ({})),
  headersRefsJson: json("headers_refs_json")
    .notNull()
    .$defaultFn(() => ({})),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
});

export const agents = sqliteTable(
  "agents",
  {
    id: text("id").notNull(),
    version: integer("version").notNull(),
    json: json("json").notNull(),
    published: integer("published", { mode: "boolean" }).notNull().default(false),
    createdAt: timestamp("created_at").notNull().$defaultFn(now),
  },
  (t) => [primaryKey({ columns: [t.id, t.version] })],
);

export const threads = sqliteTable(
  "threads",
  {
    id: text("id").primaryKey(),
    agentId: text("agent_id").notNull(),
    resourceId: text("resource_id"),
    title: text("title"),
    summary: text("summary"),
    workingMemoryJson: json("working_memory_json"),
    createdAt: timestamp("created_at").notNull().$defaultFn(now),
    updatedAt: timestamp("updated_at").notNull().$defaultFn(now),
  },
  (t) => [index("threads_agent_resource_idx").on(t.agentId, t.resourceId)],
);

export const messages = sqliteTable(
  "messages",
  {
    id: text("id").primaryKey(),
    threadId: text("thread_id")
      .notNull()
      .references(() => threads.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    contentJson: json("content_json").notNull(),
    tokens: integer("tokens"),
    createdAt: timestamp("created_at").notNull().$defaultFn(now),
  },
  (t) => [index("messages_thread_created_idx").on(t.threadId, t.createdAt)],
);

export const embeddings = sqliteTable(
  "embeddings",
  {
    id: text("id").primaryKey(),
    ownerKind: text("owner_kind").notNull(),
    ownerId: text("owner_id").notNull(),
    chunkText: text("chunk_text").notNull(),
    // float32 array; the sqlite-vec index is added with RAG (M5) as a separate migration.
    vector: blob("vector", { mode: "buffer" }).notNull(),
    metaJson: json("meta_json"),
  },
  (t) => [index("embeddings_owner_idx").on(t.ownerKind, t.ownerId)],
);

export const auditLog = sqliteTable(
  "audit_log",
  {
    id: text("id").primaryKey(),
    at: timestamp("at").notNull().$defaultFn(now),
    actor: text("actor").notNull(),
    action: text("action").notNull(),
    target: text("target"),
    detailsJson: json("details_json"),
  },
  (t) => [index("audit_log_at_idx").on(t.at)],
);
