# Spec: Execution engine

Owner package: `packages/engine`. Depends on `schema`, `expr`, `db`. Our own engine, no Mastra code (ADR-0006, Accepted).

## 1. Compile

`compileWorkflow(doc: unknown, registry: NodeRegistry, opts?: CompileOptions): ExecutionPlan | CompileError[]`

Steps (all errors collected, not fail-fast):

1. Zod-validate the document (`parseWorkflow`: migrate + validate). A document that fails here returns only `WORKFLOW_INVALID` / `WORKFLOW_SCHEMA_UNSUPPORTED`.
2. Every `type@N` exists in the registry (`NODE_TYPE_MISSING`, with hint to install plugin).
3. Each node `config` validates against the node type config schema (`NODE_CONFIG_INVALID`, with field path).
4. Graph:
   - duplicate ids;
   - dangling edges, unknown ports, a second edge into a port without `multiple`;
   - a `parentId` that is missing, not a container, or nested in a ring;
   - edges crossing a container boundary (all `GRAPH_INVALID` with `details.reason`, rules in `workflow-schema.md §3`);
   - cycles (Kahn per scope, `GRAPH_CYCLE`). The body of a container is its own scope; a container's body edges are not a cycle.
5. Port compatibility per `workflow-schema.md §3` (`PORT_TYPE_MISMATCH`, with suggested converter). Edges with `runtimeCheck: true` (source `any` / `list<any>`) pass here and are checked again before the target node runs (same code, `details.edgeId`).
6. Required inputs connected or configured (`PORT_REQUIRED`).
7. Expression refs: syntax (`EXPR_SYNTAX`), unknown roots (`EXPR_UNKNOWN_REF`), non-ancestor nodes (`EXPR_NOT_ANCESTOR`).

```ts
type ExecutionPlan = {
  workflowId: string;
  version: number;
  steps: PlanStep[]; // topological order; stable tie-break by canvas x, then y, then id
  subgraphs: Record<string, ExecutionPlan>; // ForEach / Loop bodies
};
type PlanStep = { nodeId: string; order: number; dependsOn: string[]; resources: string[] };
```

`order` is shown on each node in Studio.

**Details (clarified in M1-01):**

- `CompileError` is an `AgentLoomError` whose `details` locate the problem: `nodeId`, `edgeId`, `field`, `port`, `output` (a workflow output key), `reason` for `GRAPH_INVALID`, and `nodeIds` for rings and cycles.
- `CompileOptions = { version?: number; exposedEnv?: string[]; defaultModel?: ModelRef; providerResources?: (ref) => string[] }`. `version` defaults to 0, which means a draft.
- **Plan order.** `subgraphs` holds one plan per container, keyed by container id; nested containers sit in their parent's sub-plan. Each scope is sorted on its own: an edge counts in a scope after each end is replaced by its ancestor in that scope. `order` is 1-based per scope. Ties go to canvas x, then y, then id, so the same document always gives the same plan.
- **Config.** Issues on a field whose value is a `{{ }}` template are skipped at compile time; that field is checked after rendering, when the node runs.
- **Required inputs.** A required input is "configured" when the node config has a non-empty value under the port name. A container's `body.inputs` can only be connected, not configured.
- **Expressions.** `nodes.X` must exist, name a real output port, and be upstream of the node. Upstream means reachable over edges, where a container counts as running before its body. A node's own containers are never upstream of it, and nodes inside a body are never upstream of anything outside it. Workflow `outputs[].from` may only reference top-level nodes. `inputs.k` and `vars.k` must exist; `item` / `index` need a container around the node.
- **Disabled nodes.** Only their type, graph and port checks run; config, required-input and expression checks are skipped.
- **`resources`** = the node type's `resources`, plus `providerResources(model)` for the node's model. For `provider.ref: "default"` that model is `defaults.model`, or else `opts.defaultModel`.

## 2. Run

```ts
interface Engine {
  start(req: StartRunRequest): Promise<{ runId: string }>;
  events(runId: string, opts?: { sinceSeq?: number }): AsyncIterable<RunEvent>;
  resume(runId: string, payload: ResumePayload): Promise<void>; // human review
  rerunFrom(
    runId: string,
    nodeId: string,
    opts?: { overrides?: Record<string, JsonValue> },
  ): Promise<{ runId: string }>;
  cancel(runId: string): Promise<void>;
}
type StartRunRequest = {
  workflowId: string;
  version?: number | "latest" | "draft";
  inputs: Record<string, JsonValue>;
  trigger: "manual" | "cron" | "webhook" | "folder" | "mcp" | "cli" | "api" | "sdk";
  apiKeyId?: string;
  usePins?: boolean;
  callbackUrl?: string;
  budgetUsd?: number;
};
```

### States

Run: `queued → running → (waiting_human ⇄ running) → succeeded | failed | cancelled`.
Node run: `pending → running → succeeded | failed | skipped | cached`.

### Sequential mode (default)

Execute `steps` one at a time in `order`. A node starts only when all dependencies are `succeeded | cached | skipped`. Branch nodes (If/Switch) mark non-chosen downstream nodes `skipped` (transitively, unless they have another non-skipped parent → Merge semantics).

### Parallel mode

Same graph, up to `concurrency` nodes at once, subject to slots.

## 3. Node execution context

```ts
interface NodeContext {
  runId: string;
  nodeId: string;
  attempt: number;
  signal: AbortSignal;
  log: Logger; // pino child
  progress(fraction: number, message?: string): void;
  emit(event: NodeCustomEvent): void; // e.g. partial text
  files: {
    temp(name: string): WritableFileRef;
    artifact(ref: FileRef): FileRef;
    read(ref: FileRef): ReadableStream;
  };
  llm: LlmFacade; // uses node.provider + fallback
  mcp: McpFacade; // only tools allowed for this node
  worker: WorkerFacade; // media worker jobs
  ffmpeg(args: string[], opts?: { onProgress?(f: number): void }): Promise<void>;
  secrets: { get(name: string): Promise<string> }; // only secrets the node type declared
  humanReview(request: ReviewRequest): Promise<ReviewResult>; // suspends run
}
```

## 4. Checkpoint, cache, pins

- After each successful node: persist `output_json` and artifacts (`node_runs`, `artifacts`) **before** emitting `node.succeeded`.
- `rerunFrom(run, node)`: new run copies outputs of all nodes not downstream of `node`, then executes from `node`.
- Cache key = `sha256(type@N + canonicalJSON(resolvedConfig) + sorted input hashes (FileRef.sha256 or JSON hash) + provider model ref)`. Nodes with `cache: false`, side effects (`file.save`, `notify.*`, `mcp.tool_call` with non-read-only tool) or non-deterministic declaration are never cached.
- Cache hit → node state `cached`, outputs reused, no slot acquired.
- Pins: in Studio runs, a node with `pinnedOutput` is not executed; its pinned value is used. API runs ignore pins unless `usePins: true`.

## 5. Retry, fallback, structured output

- Errors are classified into `ErrorClass` by the thrower (`AgentLoomError.retryable` + class).
- Retry with exponential backoff + full jitter: `sleep = random(0, base * 2^attempt)`, capped 60 s; honour `retryAfterMs` when given.
- After retries exhausted on a provider error, try next `provider.fallback` model; `node_runs.provider_used` records which.
- `outputSchema` (JSON Schema or named schema): use native structured output when the provider capability exists (`--json-schema` for Claude Code, `--output-schema` for Codex, JSON schema response format for APIs); otherwise prompt + parse. On parse/validation failure, re-ask up to 2 times including the validation error (`invalid_output`).

## 6. Resource slots

Configured in `config.yaml`:

```yaml
slots:
  gpu: 1
  cli.claude: 1
  cli.codex: 1
  cli.agy: 1
  http.default: 8
  http.openrouter: 8
```

Node types declare `resources: string[]`; providers add theirs automatically (`cli.claude` for `claude-cli:*`). Acquisition is FIFO per run start time.

## 7. Cancellation and timeouts

- `cancel(run)` aborts the shared `AbortController`; HTTP requests abort; CLI processes are killed by process group (SIGTERM, then SIGKILL after 5 s; on Windows `taskkill /T /F`).
- `timeoutMs` per node (default 10 min; media nodes declare longer defaults).

## 8. Human review

`ctx.humanReview({ title, fields | table, data, timeoutMs?, onTimeout: "approve" | "fail" })` → run `waiting_human`; Studio shows a generated form; API: `POST /api/v1/runs/{id}/resume` with `{ nodeId, decision: "approve" | "reject", data }`.

## 9. ForEach and Loop

- `logic.foreach@1`: input `list<T>`; body sub-graph receives `item`, `index`; config `batchSize` (items per body call, default 1), `concurrency` (default 1 in sequential mode); output `list<U>` preserving order; per-item failures → `failFast` (default) or `collectErrors`.
- `logic.loop_until@1`: body repeats until condition expression true; `maxIterations` required (≤ 50).
- Checkpoint granularity inside ForEach = per item (resume continues remaining items).
- The body is the set of nodes with `parentId` = the container id (ADR-0010). For each declares `body: { outputs: { item: any, index: json }, inputs: { result: any (required) } }`; `results` collects `result` per item.

## 10. Events

```ts
type RunEvent =
  | { seq: number; type: "run.started"; runId: string; at: string }
  | { seq: number; type: "node.started"; nodeId: string; attempt: number; at: string }
  | { seq: number; type: "node.progress"; nodeId: string; fraction: number; message?: string }
  | { seq: number; type: "node.text_delta"; nodeId: string; text: string }
  | {
      seq: number;
      type: "node.tool_call";
      nodeId: string;
      tool: string;
      args: unknown;
      approval?: "pending" | "auto";
    }
  | { seq: number; type: "node.tool_result"; nodeId: string; tool: string; ok: boolean }
  | {
      seq: number;
      type: "node.log";
      nodeId: string;
      level: "info" | "warn" | "error";
      message: string;
    }
  | {
      seq: number;
      type: "node.succeeded" | "node.cached" | "node.skipped";
      nodeId: string;
      outputSummary?: unknown;
    }
  | { seq: number; type: "node.failed"; nodeId: string; error: SerializedError; willRetry: boolean }
  | { seq: number; type: "run.waiting_human"; nodeId: string; request: ReviewRequest }
  | { seq: number; type: "run.usage"; tokensIn: number; tokensOut: number; costUsd: number }
  | {
      seq: number;
      type: "run.finished";
      status: "succeeded" | "failed" | "cancelled";
      outputs?: unknown;
    };
```

`seq` is monotonic per run; clients reconnect with `sinceSeq`. Events are persisted (ring buffer per run, last 5,000) for replay.

## 11. Queue

`JobQueue` interface (`enqueue`, `lease(workerId, leaseMs)`, `complete`, `fail`, `extend`). SQLite implementation uses `jobs` with lease timeout 60 s, renewed every 20 s. On server restart, expired leases return to `queued`; the run resumes from its last checkpoint.

## 12. Budget

Before each AI call, estimate cost from model pricing (if known); if `run cost + estimate > budget`, pause run in `waiting_human` with reason `BUDGET_EXCEEDED` (Studio) or fail (API, unless `onBudget: "pause"`).

## 13. Triggers

manual (Studio form) · cron (`croner`; Studio uses a calendar picker in Simple mode) · webhook `POST /hooks/{workflowId}/{secret}` or HMAC header · folder watch (chokidar, debounce 2 s) · MCP `tools/call` · CLI `agentloom run file.json --input k=v` · API · SDK.

## 14. Error codes (initial set — extend in `packages/schema/src/errors.ts`)

`NODE_TYPE_MISSING`, `NODE_CONFIG_INVALID`, `GRAPH_CYCLE`, `PORT_TYPE_MISMATCH`, `PORT_REQUIRED`, `EXPR_SYNTAX`, `EXPR_UNKNOWN_REF`, `EXPR_NOT_ANCESTOR`, `PROVIDER_AUTH`, `PROVIDER_RATE_LIMIT`, `PROVIDER_QUOTA`, `PROVIDER_TIMEOUT`, `PROVIDER_UNAVAILABLE`, `PROVIDER_INVALID_OUTPUT`, `MODEL_CAPABILITY_MISSING`, `CLI_NOT_INSTALLED`, `CLI_NOT_LOGGED_IN`, `CLI_QUOTA_EXCEEDED`, `CLI_VERSION_UNSUPPORTED`, `CLI_FAILED`, `MCP_SERVER_UNAVAILABLE`, `MCP_TOOL_DENIED`, `MCP_TOOL_FAILED`, `WORKER_NOT_INSTALLED`, `ENGINE_NOT_INSTALLED`, `WORKER_CRASH`, `FFMPEG_FAILED`, `BUDGET_EXCEEDED`, `RUN_CANCELLED`, `NODE_TIMEOUT`, `SECRET_MISSING`, `API_KEY_INVALID`, `API_SCOPE_DENIED`, `API_RATE_LIMITED`, `GRAPH_INVALID` (compile step 4: dangling edge, unknown port, port with many edges, bad `parentId`, edge crossing a container boundary; `details.reason`), `WORKFLOW_INVALID` (document fails schema validation, compile step 1 / import), `WORKFLOW_SCHEMA_UNSUPPORTED` (unknown or newer `schemaVersion`), `CONFIG_INVALID` (server/CLI settings rejected at startup, e.g. non-loopback host without auth), `NOT_FOUND` (unknown route or resource id), `INTERNAL_ERROR` (any non-`AgentLoomError` thrown; message kept, stack dropped).

`errorCodeDefaults(code)` gives the default `retryable` / `ErrorClass` per code (e.g. `PROVIDER_RATE_LIMIT` → retryable, `rate_limit`; `PROVIDER_QUOTA` → not retryable, `quota`); the thrower may override both. Wire form is `SerializedError = { code, message, hint?, retryable, errorClass?, details? }` — never a stack or cause.
