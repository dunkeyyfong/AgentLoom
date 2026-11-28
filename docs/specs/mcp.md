# Spec: MCP integration

Owner package: `packages/mcp`. Governing decision: ADR-0005.

## 1. MCP hub (client)

### Server registry (`mcp_servers` table)

```ts
type McpServerConfig =
  | {
      id: string;
      name: string;
      transport: "stdio";
      command: string;
      args: string[];
      env: Record<string, SecretRef | string>;
      enabled: boolean;
    }
  | {
      id: string;
      name: string;
      transport: "http";
      url: string;
      headers: Record<string, SecretRef | string>;
      oauth?: OAuthConfig;
      enabled: boolean;
    };
```

- Import from `.mcp.json` / Claude Desktop config (`{ "mcpServers": { name: { command, args, env } | { url, headers } } }`).
- Presets (one click, Simple mode): `filesystem` (restricted to a chosen folder), `fetch`, `browser` (Playwright), `github`, `sqlite`, `google-drive`. Presets show the exact command before enabling.
- stdio lifecycle: spawn on first use, keep alive 5 min after last call, restart on crash (max 3 times / 10 min), stderr → logs.
- HTTP: protocol `2026-07-28` (stateless, `MCP-Protocol-Version`, `Mcp-Method`, `Mcp-Name` headers, capabilities in `_meta`); on `400 UnsupportedProtocolVersionError` retry with `2025-11-25` semantics.
- Tool discovery: `tools/list` cached per server honoring `ttlMs` (default 5 min); manual refresh in UI.
- Test call: form generated from tool `inputSchema`; shows result JSON; no LLM involved.

### Facade for nodes

```ts
interface McpFacade {
  listTools(): Promise<ToolSpec[]>; // only tools allowed for this node
  call(
    server: string,
    tool: string,
    args: unknown,
    opts?: { signal?: AbortSignal },
  ): Promise<McpResult>;
  readResource(server: string, uri: string): Promise<McpResource>;
}
```

## 2. Per-node binding

```ts
mcp?: { servers: string[]; tools?: Record<string /*server*/, string[] /*allowed tools*/>; approval: "auto" | "ask" | "deny" }
```

- No `tools` entry for a server = all its tools allowed (Advanced mode only; Simple mode requires explicit ticks).
- Default approval per tool: tools annotated `readOnlyHint: true` → `auto`; others → `ask`. Node-level `approval` overrides upward only with explicit user action (`auto` for write tools shows a warning).
- `ask` → engine emits `node.tool_call` with `approval: "pending"`, run goes `waiting_human` until approved/denied in Studio (or via API resume). Denied → tool result error `MCP_TOOL_DENIED` returned to the model.
- Nodes that receive untrusted content (web, video transcript, uploaded files) default to read-only tools only (see `security.md §Prompt injection`).

### By node kind

| Node kind                     | Behaviour                                                                                                                                                                |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AI Agent on api/gateway/local | Engine agent loop (`providers.md §6`) with allowed tools                                                                                                                 |
| CLI agent node                | Write per-run `mcp.json` with only assigned servers; pass via `--mcp-config` (Claude Code) or the CLI's config mechanism (verify per CLI version); CLI runs its own loop |
| `mcp.tool_call@1`             | Direct call, args from config/expressions; cacheable only if tool is read-only                                                                                           |
| `mcp.resource_read@1`         | Read resource → output `text`/`json`/`file`                                                                                                                              |

## 3. AgentLoom as MCP server

- Streamable HTTP endpoint `POST http://127.0.0.1:4777/mcp`; stdio via `agentloom mcp`.
- MUST validate `Origin`; when bound to non-loopback, require `Authorization: Bearer sk_…` with scope `mcp`.
- Tools:

| Tool                                                     | Input                                                                            | Output                                                       |
| -------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `run_<slug>` (one per workflow with `publish.mcp: true`) | the workflow's input schema (+ optional `wait: boolean`, default true, max 60 s) | outputs when finished within wait, else `{ run_id, status }` |
| `list_workflows`                                         | —                                                                                | `[{ slug, name, description, inputs }]`                      |
| `get_run`                                                | `{ run_id }`                                                                     | status, outputs, error, artifact links                       |
| `cancel_run`                                             | `{ run_id }`                                                                     | `{ ok }`                                                     |

- File inputs: accept `file_id` from `POST /api/v1/files`, absolute local paths (loopback only), or URLs.
- Long runs: return `run_id` handle (stateless pattern); clients poll `get_run`.
- Example: `claude mcp add --transport http agentloom http://127.0.0.1:4777/mcp`.

## 4. Observability

Propagate OpenTelemetry `traceparent` in `_meta` per spec conventions; log each tool call (server, tool, duration, ok) to `audit_log` with args redacted by schema (`format: "password"` or names matching `/key|token|secret/i`).

## 5. Tests

Fake MCP servers (stdio + HTTP) for both protocol versions in `packages/mcp/test/fixtures`; cover discovery cache, approval flow, denial, crash restart, Origin rejection, MCP server tools.
