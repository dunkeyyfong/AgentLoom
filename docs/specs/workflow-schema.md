# Spec: Workflow schema v1.0

Owner package: `packages/schema` (Zod), `packages/expr`, `packages/db`.
Status: Draft for M0. Changing anything here after M0 requires a schema version bump + migration.

## 1. Workflow document

```ts
type Workflow = {
  schemaVersion: "1.0";
  id: string; // slug: ^[a-z0-9][a-z0-9_-]{2,63}$
  name: string;
  description?: string;
  mode: "sequential" | "parallel"; // default "sequential"
  concurrency?: number; // parallel mode only, default 4
  inputs: WorkflowInput[];
  outputs?: WorkflowOutput[]; // what "Return result" nodes expose to API/MCP
  vars: Record<string, JsonValue>;
  defaults?: { model?: ModelRef; retry?: RetryPolicy; timeoutMs?: number };
  nodes: NodeInstance[];
  edges: Edge[];
  budget?: { maxCostUsd?: number };
  publish?: { mcp: boolean; api: boolean; slug?: string };
  ui?: { notes: StickyNote[]; groups: Group[]; viewport?: { x: number; y: number; zoom: number } };
  meta?: { createdWith?: string; template?: string; tags?: string[] };
};

type WorkflowInput = {
  key: string; // ^[a-z][a-z0-9_]*$
  type: PortType;
  label?: I18nText;
  description?: I18nText;
  required?: boolean; // default true
  default?: JsonValue;
  enum?: JsonValue[];
};

type WorkflowOutput = { key: string; type: PortType; from: string /* expression */ };
```

## 2. Node instance

```ts
type NodeInstance = {
  id: string; // ^[a-z][a-z0-9_]*$, unique in workflow
  type: `${string}.${string}@${number}`; // e.g. "ai.translate@1"
  label?: string;
  position: { x: number; y: number };
  config: Record<string, JsonValue>; // validated by the node type's config schema
  provider?: { ref: ModelRef | "default"; fallback?: ModelRef[] };
  mcp?: { servers: string[]; tools?: Record<string, string[]>; approval: "auto" | "ask" | "deny" };
  retry?: RetryPolicy;
  timeoutMs?: number;
  cache?: boolean; // default true for deterministic-by-input nodes
  disabled?: boolean; // skipped, outputs undefined
  pinnedOutput?: JsonValue; // design-time only; ignored by API runs unless `usePins`
};

type ModelRef = `${string}:${string}`; // "openrouter:google/gemini-2.5-flash"
type RetryPolicy = {
  max: number; // 0..10, default 2
  backoff: "fixed" | "exponential"; // default exponential (+ jitter)
  baseMs?: number; // default 1000
  on: ErrorClass[]; // default ["rate_limit","timeout","5xx","network"]
};
type ErrorClass = "rate_limit" | "timeout" | "5xx" | "network" | "quota" | "invalid_output";
```

## 3. Edges and ports

```ts
type Edge = { id: string; source: string; sourcePort: string; target: string; targetPort: string };

type PortType =
  | "text"
  | "json"
  | "image"
  | "audio"
  | "video"
  | "subtitles"
  | "file"
  | "any"
  | `list<${"text" | "json" | "image" | "audio" | "video" | "subtitles" | "file" | "any"}>`;

type FileRef = {
  kind: "file";
  id: string;
  path: string;
  mime: string;
  bytes: number;
  sha256: string;
  meta?: { durationMs?: number; width?: number; height?: number; sampleRate?: number };
};
type SubtitleSegment = {
  id: string;
  startMs: number;
  endMs: number;
  speaker?: string;
  text: string;
  translation?: string;
  words?: { w: string; s: number; e: number }[];
};
```

Compatibility (source → target, ADR-0009):

- Item rules: identical types; anything → `any`; `image|audio|video|subtitles` → `file`; `subtitles` ↔ `json`; `any` → anything (checked at run time, see below).
- Lists are element-wise: `list<A>` → `list<B>` when `A` → `B` (`list<image>` → `list<file>`, `list<text>` → `list<any>`).
- Auto-wrap: `A` → `list<B>` when `A` → `B`; the engine wraps the value in a one-item list.
- A list never feeds a single-value port (except `any`).
- Everything else is an error; Studio suggests a converter node (`video` → `audio` suggests `video.extract_audio@1`).

**Runtime check.** When the source is `any` or `list<any>` (e.g. `logic.if@1` outputs), the edge is accepted at compile time and the engine checks the actual value before the target node runs: for a list target a non-array value is wrapped first, then each item is checked. A mismatch fails the target node with `PORT_TYPE_MISMATCH` (`details: { edgeId, expected, actual }`). `checkPortCompatibility()` in `packages/schema` returns `{ ok, wrap, runtimeCheck }`.

A target port accepts at most one edge unless the node type declares `multiple: true`.

## 4. Expressions `{{ }}`

- Roots: `inputs.<key>`, `vars.<key>`, `nodes.<id>.output.<port>[.<path>]`, `item`, `index` (inside ForEach), `run.id`, `run.startedAt`, `env.<NAME>` (only names in `config.yaml: exposedEnv`).
- Path access: `.field`, `[0]`, `["key with space"]`.
- Filters: `json`, `trim`, `upper`, `lower`, `truncate(n)`, `join(sep)`, `default(value)`, `length`, `date(fmt)`, `first`, `last`, `pick(a,b)`.
- A string that is exactly one expression keeps the value's type; mixed strings are stringified.
- Referencing a node that is not an ancestor is a compile error (`EXPR_NOT_ANCESTOR`).
- Implementation: hand-written parser in `packages/expr`; no `eval`/`Function`.
- `extractRefs(template)` returns referenced nodes for dependency checks and Studio highlighting.

## 5. Example

```json
{
  "schemaVersion": "1.0",
  "id": "summarize_url",
  "name": "Tóm tắt một trang web",
  "mode": "sequential",
  "inputs": [{ "key": "url", "type": "text", "label": { "vi": "Link", "en": "URL" } }],
  "vars": { "tone": "ngắn gọn" },
  "defaults": { "model": "openrouter:google/gemini-2.5-flash" },
  "nodes": [
    {
      "id": "fetch",
      "type": "mcp.tool_call@1",
      "position": { "x": 0, "y": 0 },
      "config": { "server": "fetch", "tool": "fetch", "args": { "url": "{{ inputs.url }}" } }
    },
    {
      "id": "sum",
      "type": "ai.summarize@1",
      "position": { "x": 320, "y": 0 },
      "provider": { "ref": "default", "fallback": ["ollama:qwen3:14b"] },
      "config": {
        "length": "short",
        "tone": "{{ vars.tone }}",
        "text": "{{ nodes.fetch.output.text }}"
      }
    },
    {
      "id": "save",
      "type": "file.save@1",
      "position": { "x": 640, "y": 0 },
      "config": { "filename": "summary.md" }
    }
  ],
  "edges": [
    { "id": "e1", "source": "fetch", "sourcePort": "text", "target": "sum", "targetPort": "text" },
    { "id": "e2", "source": "sum", "sourcePort": "text", "target": "save", "targetPort": "content" }
  ],
  "publish": { "mcp": false, "api": false }
}
```

## 6. Database tables (Drizzle, SQLite + Postgres)

| Table               | Columns                                                                                                                                                        |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `workflows`         | id, name, json, current_version, tags, created_at, updated_at                                                                                                  |
| `workflow_versions` | workflow_id, version, json, note, published (bool), created_at                                                                                                 |
| `runs`              | id, workflow_id, version, status, trigger, inputs_json, outputs_json, cost_usd, tokens_in, tokens_out, api_key_id?, started_at, finished_at, error_code?       |
| `node_runs`         | id, run_id, node_id, attempt, status, input_hash, output_json, error_code, error_json, provider_used, tokens_in, tokens_out, cost_usd, started_at, finished_at |
| `artifacts`         | id, run_id, node_id, kind, path, mime, bytes, sha256, meta_json                                                                                                |
| `jobs`              | id, run_id, status, locked_by, lease_until, run_after, attempts                                                                                                |
| `cache`             | key, node_type, output_json, artifact_ids, created_at, last_hit_at                                                                                             |
| `credentials`       | id, provider_kind, name, ciphertext, iv, tag, created_at                                                                                                       |
| `providers`         | id, kind, base_url, credential_id, settings_json, models_cache_json, enabled                                                                                   |
| `mcp_servers`       | id, name, transport, command, args_json, url, env_refs_json, headers_refs_json, enabled                                                                        |
| `api_keys`          | id, prefix, hash, kind (sk/pk), name, scopes_json, rate_limit, budget_usd_day, allowed_origins_json, created_at, revoked_at                                    |
| `agents`            | id, version, json, published, created_at                                                                                                                       |
| `threads`           | id, agent_id, resource_id, title, summary, working_memory_json, created_at, updated_at                                                                         |
| `messages`          | id, thread_id, role, content_json, tokens, created_at                                                                                                          |
| `embeddings`        | id, owner_kind, owner_id, chunk_text, vector (sqlite-vec / pgvector), meta_json                                                                                |
| `audit_log`         | id, at, actor, action, target, details_json                                                                                                                    |

## 7. Validation rules (clarified in M0-03, implemented in `packages/schema`)

These fill gaps the types above leave open. Graph semantics (dangling edges, cycles, port types, expressions) stay with the engine compiler (`execution-engine.md §1`).

- **Identifiers.** Node ids, input/output keys and port names: `^[a-z][a-z0-9_]*$`. Node type refs: `^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*@[1-9][0-9]*$` (version ≥ 1, no leading zero). Model refs: `^[a-z0-9][a-z0-9-]*:\S+$` — provider id is kebab-case; the model part may contain `:` and `/`, split on the first `:` (`ollama:qwen3:14b` → `ollama` + `qwen3:14b`).
- **`I18nText`** = a non-empty string, or `{ vi?, en?, ja? }` with at least one non-empty entry. Node/provider metadata uses `LocalizedText` (same map, `en` required).
- **Canvas UI.** `StickyNote = { id; text; position: {x,y}; size?: {width,height} }`, `Group = { id; label?; nodeIds: string[] }`. No effect on execution.
- **Unknown keys are rejected** at every level, except inside open JSON values (`config`, `vars`, `default`, `enum`, `pinnedOutput`).
- **Defaults applied on parse** only for fields typed as required-with-default: `mode` (`"sequential"`), `RetryPolicy.max` (2), `.backoff` (`"exponential"`), `.on` (`["rate_limit","timeout","5xx","network"]`). Optional fields (`?`) stay absent; consumers apply their documented defaults.
- **Uniqueness** of node ids, edge ids, input keys and output keys is checked by the schema.
- **`FileRef`**: `bytes` integer ≥ 0, `sha256` lowercase hex, `mime` like `audio/wav`. **`SubtitleSegment`**: times are integer ms ≥ 0 and `endMs ≥ startMs`.
- **Import errors.** `parseWorkflow(json)` migrates then validates and never throws: `WORKFLOW_INVALID` (with `details.issues[] = { path: "nodes[0].type", message }`) or `WORKFLOW_SCHEMA_UNSUPPORTED`.

## 8. Versioning

- `schemaVersion` changes only with a migration function in `packages/schema/src/migrations/`.
- Studio and API always store the latest schema; importing older files migrates them.
