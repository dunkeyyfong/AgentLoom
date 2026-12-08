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
    opts?: {
      overrides?: Record<string, Record<string, JsonValue>>; // nodeId → port → value (M1-03)
      version?: number | "latest" | "draft"; // default: the source run's version
      stopAfter?: string;
    },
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
  stopAfter?: string;
  callbackUrl?: string;
  budgetUsd?: number;
};
```

### States

Run: `queued → running → (waiting_human ⇄ running) → succeeded | failed | cancelled`.
Node run: `pending → running → succeeded | failed | skipped | cached`.

### Sequential mode (default)

For a Studio step test, `stopAfter` identifies the final top-level step in plan order. The worker processes steps through that node, including cached or skipped states, then completes successfully. Later steps remain pending and the workflow-level output expressions are not evaluated for this partial run. The node outputs remain available in the run detail. This limit is persisted on the run and applies after a worker re-lease. An unknown stop step is rejected as `NOT_FOUND` before the run is queued.

Execute `steps` one at a time in `order`. A node starts only when all dependencies are `succeeded | cached | skipped`. Branch nodes (If/Switch) mark non-chosen downstream nodes `skipped` (transitively, unless they have another non-skipped parent → Merge semantics).

**Details (clarified in M1-02):**

- **`start`.**
  - It loads the workflow (`WorkflowSource`, `version` default `"latest"`) and compiles it. Compile errors throw `WORKFLOW_INVALID` with `details.errors` (the serialized `CompileError`s); an unknown workflow throws `NOT_FOUND`.
  - It checks `inputs`: unknown keys, missing required inputs, values that do not match their port type or `enum` all throw `INPUT_INVALID` with `details.issues`. Defaults are applied and stored in `runs.inputs_json`.
  - It creates the run (`queued`) and enqueues a job.
- **Inputs of a node.**
  - Values arrive over its incoming edges, in edge order. A `multiple` port receives an array; other ports receive the single value.
  - `A` → `list<B>` values are wrapped. On `runtimeCheck` edges the value must match the target type (`matchesPortType`), else the node fails with `PORT_TYPE_MISMATCH` (`details: { edgeId, expected, actual }`).
  - An unconnected port falls back to the rendered config value under the port name.
- **Config.** `{{ }}` in the config is rendered with `inputs`, `vars`, `nodes` (outputs so far), `run` and `env`, then `parseConfig` validates it; failure → `NODE_CONFIG_INVALID`.
- **Outputs.**
  - A node returns an object of outputs by port. An `undefined` value is stored as `null` (the port stays active).
  - A port missing from the result is **inactive**.
  - A result that is not a JSON object fails the node (`INTERNAL_ERROR`).
- **Branches and Merge.**
  - An edge is dead when its source node was skipped (not disabled) or its source port is inactive.
  - A node with at least one incoming edge and all of them dead is `skipped` (`node.skipped`), which carries on downstream.
  - A node with any live edge runs.
- **Disabled nodes** are `skipped` too, but their edges stay live and carry `undefined`.
- **Resume after a crash.** A re-leased run reuses the latest `succeeded` / `skipped` / `cached` node runs and does not run those nodes again.
- **Finish.** Workflow `outputs[].from` are rendered into `runs.outputs_json` and the `run.finished` event. The terminal status and `run.finished` are written in one transaction, so a reader never sees a finished run without its event.
- **Not yet.** Until For each / Loop execution ships (M3), a plan with containers fails the run with `INTERNAL_ERROR`.

**Details (clarified in M1-09, for the Studio API):**

- **Reading runs.** `RunStore` adds `listRuns({ workflowId?, status?, limit?, before? })` (newest `startedAt` first; `before` is a `startedAt` cursor) and `nodeRunsOf(runId)` → `NodeRunRecord[]` (every attempt, in order: `id, nodeId, attempt, status, output?, error?, providerUsed?, inputHash?, startedAt?, finishedAt?, tokensIn, tokensOut, costUsd`).
- **Artifacts.** `EngineOptions.onArtifact?(runId, nodeId, ref)` is called for every file a node saves through `ctx.files`, so the host can index it (`artifacts` table) and serve it by `FileRef.id`.
- **Default model.** `provider.ref: "default"` resolves to `defaults.model` of the workflow, then `CompileOptions.defaultModel`, then `EngineOptions.defaultModel?.()` (the Studio setting, read on every run). An AI-category node with no `provider` at all counts as `"default"`. The fallback list is `[primary, ...provider.fallback]`.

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

M1-02 implements `runId`, `nodeId`, `attempt`, `signal`, `log`, `progress` and `emit`. M1-04 adds `model?: ModelRef`: the model for this attempt. It is the node's `provider.ref` (`"default"` resolved) or, once the engine gave up on it, the next `provider.fallback` model. Provider nodes (and `ctx.llm` from M1-05) must call this model.

M1-13 adds `inputs` (the run's workflow inputs, after defaults, read-only) and `files` (M1 subset):

- `save(name, data, mime?)` → `FileRef`. It writes `<filesDir>/<run>/<node>/<safe base name>`, with `filesDir` an engine option, usually `<dataDir>/files` (ARCHITECTURE §4). The MIME type comes from the extension.
- `read(ref)` → `Buffer`.

An **AI node** (`meta.category === "ai"`) without `provider` uses the default model (`defaults.model`, then the server default), as if `provider.ref` were `"default"`.

M1-08 adds `secrets.get(name)`: only names the node type declares in `permissions.secrets` (`security.md §1` details). Values read are masked in the attempt's logs and error.

M1-05 adds `llm: LlmFacade`:

- `stream(req)` runs `ctx.model` through the injected `ModelProviderResolver` (`createEngine({ providers })`) with the node's signal. It validates every event, turns `text-delta` into `node.text_delta` and `log` into `node.log`, and requires a `done`; without one → `PROVIDER_INVALID_OUTPUT`.
- `generate(req)` → `{ text, output, usage? }`.
- `generateObject({ ...req, outputSchema })` → `{ object, text, attempts, usage? }`: structured output with the repair loop (§5, M1-07).
- A node without a provider gets `INTERNAL_ERROR`. A model whose provider is not set up gets `PROVIDER_UNAVAILABLE` (not retryable), so the fallback chain still applies. `emit` takes `{ type: "text_delta", text }` or `{ type: "log", level, message }` and becomes `node.text_delta` / `node.log`. `progress` clamps the fraction to 0..1. The other fields arrive with their tasks (`llm` M1-05, `humanReview` M3, …).

## 4. Checkpoint, cache, pins

- After each successful node: persist `output_json` and artifacts (`node_runs`, `artifacts`) **before** emitting `node.succeeded`.
- `rerunFrom(run, node)`: new run copies outputs of all nodes not downstream of `node`, then executes from `node`.
- Cache key = `sha256(type@N + canonicalJSON(resolvedConfig) + sorted input hashes (FileRef.sha256 or JSON hash) + provider model ref)`. Nodes with `cache: false`, side effects (`file.save`, `notify.*`, `mcp.tool_call` with non-read-only tool) or non-deterministic declaration are never cached.
- Cache hit → node state `cached`, outputs reused, no slot acquired.
- Pins: in Studio runs, a node with `pinnedOutput` is not executed; its pinned value is used. API runs ignore pins unless `usePins: true`.

**Details (clarified in M1-03, owner's decisions 2026-11-29):**

- **`rerunFrom(runId, nodeId, { overrides, version, stopAfter })`.**
  - Loads and compiles `version` (default: the source run's version; a fixed draft is re-run with `version: "draft"`). An unknown run or step → `NOT_FOUND`; compile errors → `WORKFLOW_INVALID`.
  - A supplied `stopAfter` must be at or after `nodeId`. Only nodes at or before it can be copied, executed, or overridden. Each re-run chooses its own limit.
  - _Downstream_ = `nodeId` and every node reachable from it over edges. Those nodes run again.
  - Every other node that finished in the source run is copied into the new run, with its output. `succeeded` and `cached` nodes are copied as `cached` (`node.cached` event); `skipped` nodes stay `skipped`. Upstream nodes that never finished are not copied; they run normally.
  - `overrides` replaces outputs of nodes that do not run again: `{ nodeId: { port: value } }`, merged over the copied output. An override can also stand in for a node that never finished. Each key must be a node outside _downstream_ and each port a declared output, and each value must match the port type; otherwise → `INPUT_INVALID` with `details.issues`. To change a config or prompt, edit the draft instead.
  - The new run keeps the source's inputs, trigger and `usePins`. Its first event is `run.started`, followed by the copied nodes' events, then it is queued.
- **Cache.**
  - A node is cacheable when its type is `cacheable`, it has no `sideEffects`, and `node.cache !== false`, and the engine has a `CacheStore`.
  - Input hash: each input becomes `port=hash`, where hash is `FileRef.sha256` for a file and `sha256(canonical JSON)` for any other value. The pairs are sorted by port, then hashed. It is stored in `node_runs.input_hash`.
  - Key = `sha256(type@N, canonical JSON of the rendered and parsed config, input hash, model ref)`. The model ref is the node's `provider.ref`; `"default"` resolves to `defaults.model`, then to the server's default model.
  - **Hit:** the node run is `cached` with a `node.cached` event and no `node.started`, and the output is reused. **Miss:** the output is stored after `node.succeeded`; a failed cache write is logged and never fails the node.
  - Hits update `cache.last_hit_at`.
- **Pins.**
  - `runs.use_pins` is set at `start`: `usePins` from the request, or `true` when `trigger` is `"manual"` (Studio). It survives a re-lease.
  - When it is set, a node with `pinnedOutput` does not run: the pin, an object of outputs by port, is stored as its output (`succeeded`). A pin that is not an object fails the node with `NODE_CONFIG_INVALID` (`details.field: "pinnedOutput"`).
  - Pins are applied before the cache.

## 5. Retry, fallback, structured output

- Errors are classified into `ErrorClass` by the thrower (`AgentLoomError.retryable` + class).
- Retry with exponential backoff + full jitter: `sleep = random(0, base * 2^attempt)`, capped 60 s; honour `retryAfterMs` when given.
- After retries exhausted on a provider error, try next `provider.fallback` model; `node_runs.provider_used` records which.
- **Details (clarified in M1-04):**
  - **Policy.** `node.retry`, then `defaults.retry`, then the schema defaults: `max` 2, `exponential`, `baseMs` 1000, `on` = rate_limit / timeout / 5xx / network.
  - **When to retry.** An attempt is retried when its error is `retryable` and its `errorClass` is in `on`, until `max` retries on the current model are used. Errors without a class (config, port, internal) are never retried.
  - **Wait.** The wait after the _n_-th failed try on a model is:
    - `details.retryAfterMs` when the error gives a positive number (honoured as is);
    - otherwise `baseMs` for `fixed`;
    - otherwise `random() × baseMs × 2^(n−1)` for `exponential` (full jitter).
    - Computed waits are capped at 60 s. Time and randomness come from the injected `Clock` and `random`. Cancelling the run during a wait stops it at once (run `cancelled`).
  - **Fallback.** Provider errors are the `PROVIDER_*` codes and `MODEL_CAPABILITY_MISSING`. When the retries on a model are used up (or the provider error is not retryable, e.g. `PROVIDER_AUTH`), the next model in `provider.fallback` is tried at once, with its own retry budget. Other errors never fall back.
  - **Records.** Each attempt is its own `node_runs` row (`attempt` 1, 2, …) with `provider_used` = the model of that attempt, and its own `node.started`. `node.failed.willRetry` is `true` when another attempt follows (a retry or a fallback model).
  - **Resume.** A resumed run numbers new attempts after the highest stored one. A crash mid-node leaves a `running` row behind and must not reuse its number.
  - **Cache.** Only a result of the node's configured model is stored in the cache; a fallback result is not, so it never answers for the primary model's key.
- **Details (clarified in M1-07, `ctx.llm.generateObject`):**
  - **Schema.** `outputSchema` is a JSON Schema 2020-12 object, validated with Ajv. An invalid schema is a node bug → `INTERNAL_ERROR`, raised before the model is called. Named schemas are not supported yet.
  - **Native or prompt.** When the model's `capabilities().jsonSchema` is true, the request carries `outputSchema` (OpenAI-compatible: `response_format: json_schema`; Gemini: `responseJsonSchema`). Otherwise it is not sent; a system instruction asks for "only one JSON value that matches this JSON Schema", followed by the schema. Anthropic always takes this path. Unknown capabilities are false, so an OpenAI-compatible model whose listing did not report `structured_outputs` does too.
  - **Parse.** The answer is the whole text, or the inside of a ```json fence, or the outermost `{…}` / `[…]`.
  - **Repair.** When the answer does not parse or does not validate, the previous answer and a user message with the errors are appended, and the model is asked again, up to 2 times (3 answers in total). Errors are formatted as `path: message`, at most 10. Each repair emits a `node.log` warning.
  - **Give up.** After 3 bad answers → `PROVIDER_INVALID_OUTPUT` (`errorClass: invalid_output`). The default retry policy does not include `invalid_output`, so the engine does not retry it; but it is a provider error, so the next `provider.fallback` model is tried (§5 fallback).
  - **Usage** is summed over all answers.
  - CLI agents (`--json-schema` / `--output-schema`) join with `packages/cli-agents` (M2).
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

**Details (clarified in M1-02):**

- `RunEvent` is a Zod union in `packages/schema`. Events are stored in `run_events` (workflow-schema §6), and `seq` is allocated inside the same transaction as the write.
- A node's final event (`node.succeeded` / `node.failed` / `node.skipped`) is written in the same transaction as its `node_runs` row, so the checkpoint is stored before the event is visible.
- `engine.events(runId, { sinceSeq, signal })` replays stored events after `sinceSeq`, then follows the run live. It ends after `run.finished`, or straight away when the run is already terminal. Events from other processes are picked up by polling.

## 11. Queue

`JobQueue` interface (`enqueue`, `lease(workerId, leaseMs)`, `complete`, `fail`, `extend`). SQLite implementation uses `jobs` with lease timeout 60 s, renewed every 20 s. On server restart, expired leases return to `queued`; the run resumes from its last checkpoint.

**Details (clarified in M1-02):**

- Job statuses are `queued`, `leased`, `done`, `failed` and `cancelled`.
- `lease` takes the oldest due job, ordered by `run_after`. A due job is `queued` with `run_after` ≤ now, or `leased` with an expired `lease_until` (an expired lease is re-leased directly, with no separate sweep). `attempts` counts leases.
- `fail(job, { retryAt })` queues the job again; without `retryAt` it is `failed`.
- `cancelRun(runId)` cancels the run's jobs that are not done.
- `engine.cancel` behaves as follows:
  - it aborts a run executing in this process;
  - otherwise it cancels the run's jobs and marks the run `cancelled`, and a worker in another process stops before its next node.
- `engine.drain()` processes due jobs until none is left (tests, `agentloom run`). `engine.runWorker({ signal })` loops and sleeps `pollMs` when idle.

## 12. Budget

Before each AI call, estimate cost from model pricing (if known); if `run cost + estimate > budget`, pause run in `waiting_human` with reason `BUDGET_EXCEEDED` (Studio) or fail (API, unless `onBudget: "pause"`).

## 13. Triggers

manual (Studio form) · cron (`croner`; Studio uses a calendar picker in Simple mode) · webhook `POST /hooks/{workflowId}/{secret}` or HMAC header · folder watch (chokidar, debounce 2 s) · MCP `tools/call` · CLI `agentloom run file.json --input k=v` · API · SDK.

## 14. Error codes (initial set — extend in `packages/schema/src/errors.ts`)

`NODE_TYPE_MISSING`, `NODE_CONFIG_INVALID`, `GRAPH_CYCLE`, `PORT_TYPE_MISMATCH`, `PORT_REQUIRED`, `EXPR_SYNTAX`, `EXPR_UNKNOWN_REF`, `EXPR_NOT_ANCESTOR`, `PROVIDER_AUTH`, `PROVIDER_RATE_LIMIT`, `PROVIDER_QUOTA`, `PROVIDER_TIMEOUT`, `PROVIDER_UNAVAILABLE`, `PROVIDER_INVALID_OUTPUT`, `MODEL_CAPABILITY_MISSING`, `CLI_NOT_INSTALLED`, `CLI_NOT_LOGGED_IN`, `CLI_QUOTA_EXCEEDED`, `CLI_VERSION_UNSUPPORTED`, `CLI_FAILED`, `MCP_SERVER_UNAVAILABLE`, `MCP_TOOL_DENIED`, `MCP_TOOL_FAILED`, `WORKER_NOT_INSTALLED`, `ENGINE_NOT_INSTALLED`, `WORKER_CRASH`, `FFMPEG_FAILED`, `BUDGET_EXCEEDED`, `RUN_CANCELLED`, `NODE_TIMEOUT`, `SECRET_MISSING`, `API_KEY_INVALID`, `AUTH_REQUIRED` (Studio route without a valid session when `AGENTLOOM_AUTH=on`, or a wrong password), `ORIGIN_NOT_ALLOWED` (a browser request to `/api/studio` or `/mcp` from another site: its `Origin` is not this server and not in `AGENTLOOM_ALLOWED_ORIGINS`), `API_SCOPE_DENIED`, `API_RATE_LIMITED`, `GRAPH_INVALID` (compile step 4: dangling edge, unknown port, port with many edges, bad `parentId`, edge crossing a container boundary; `details.reason`), `WORKFLOW_INVALID` (document fails schema validation, compile step 1 / import), `WORKFLOW_SCHEMA_UNSUPPORTED` (unknown or newer `schemaVersion`), `INPUT_INVALID` (`start` inputs missing, unknown, or not matching their port type; `details.issues`), `CONFIG_INVALID` (server/CLI settings rejected at startup, e.g. non-loopback host without auth), `NOT_FOUND` (unknown route or resource id), `INTERNAL_ERROR` (any non-`AgentLoomError` thrown; message kept, stack dropped).

`errorCodeDefaults(code)` gives the default `retryable` / `ErrorClass` per code (e.g. `PROVIDER_RATE_LIMIT` → retryable, `rate_limit`; `PROVIDER_QUOTA` → not retryable, `quota`); the thrower may override both. Wire form is `SerializedError = { code, message, hint?, retryable, errorClass?, details? }` — never a stack or cause.
