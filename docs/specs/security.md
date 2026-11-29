# Spec: Security

Applies to every package. Biggest risks: an AI agent damaging the user's machine via prompt injection, malicious community templates/plugins, leaked API keys, an exposed server.

## 1. Secrets

- Stored in `credentials` encrypted with AES-256-GCM; master key from OS keychain (`@napi-rs/keyring` or equivalent) or `AGENTLOOM_MASTER_KEY` (Docker/headless). Missing master key in headless → refuse to start.
- Never returned to the frontend after save (UI shows `••••abcd`). Never written to exported workflows (exports keep `SecretRef` names only).
- Masked in logs/errors: values of known secrets + regex for common key formats.
- Plugins access only secrets they declare in `permissions.secrets`.

**Details (clarified in M1-08, owner's decisions 2026-11-29):**

- **Where the code lives.** `packages/engine` owns the `SecretStore` interface and its SQLite implementation (`createSqliteSecretStore`, table `credentials`), plus `ctx.secrets`. `apps/server` resolves the master key at startup.
- **Encryption.** AES-256-GCM with the 32-byte master key, a random 12-byte IV per save and a 16-byte tag. The credential `id` is bound as additional data, so a ciphertext cannot be moved to another row. A wrong key or a changed row → `CONFIG_INVALID` (`details.setting: AGENTLOOM_MASTER_KEY`).
- **Secret names** (`SecretRef`) match `^[A-Za-z_][A-Za-z0-9_.-]{0,127}$` and are unique; saving a name again replaces the old secret.
- **The store's API.**
  - `list()` returns `{ id, name, providerKind, hint: "••••abcd", createdAt }`, never a value. Values shorter than 8 characters show only `••••`.
  - `reveal(name)` is for the engine and adapters only.
- **Master key**, tried in this order:
  1. `AGENTLOOM_MASTER_KEY` (32 bytes, base64; anything else → `CONFIG_INVALID` at startup).
  2. The OS keychain via `@napi-rs/keyring` (service `agentloom`, account `master-key`). It is created there on first start. An invalid value found there is reported and never replaced.
  3. When the machine has no usable keychain (Docker, WSL, Linux without Secret Service): the file `<dataDir>/master.key`, mode `0600`, created on first start. The CLI prints a warning naming the file.
  - Headless mode (`serve --headless`) accepts only `AGENTLOOM_MASTER_KEY` and refuses to start without it.
  - In Docker the fallback file lives in the `/data` volume; set `AGENTLOOM_MASTER_KEY` to keep the key outside it.
- **`ctx.secrets.get(name)`.**
  - Only names in the node type's `permissions.secrets`; any other name → `INTERNAL_ERROR` (a node bug).
  - A declared name that was never saved → `SECRET_MISSING` (`details.name`).
  - Every value a node reads is masked (`••••`) in that attempt's `node.log` events and in its error (message, hint and details), through `maskSecrets` in `packages/schema`, which providers use too.

## 2. Network exposure

- Default bind `127.0.0.1:4777`. Binding elsewhere requires `AGENTLOOM_AUTH=on` (password login for Studio, API keys for API) — enforced at startup.
- **Studio login (clarified in M1-09).**
  - With `AGENTLOOM_AUTH=on`, every `/api/studio/*` route except `/api/studio/auth*` needs a session cookie (`agentloom_session`: `HttpOnly`, `SameSite=Strict`, 7 days).
  - The first visit sets the password (`POST /api/studio/auth/setup`, ≥ 8 characters, only while none is set), or `AGENTLOOM_PASSWORD` sets it on start. It is stored as a scrypt hash with a random salt in `<dataDir>/auth.json` (mode 0600), never in plain text.
  - Sessions are random 32-byte tokens kept in memory: a restart signs everyone out. Wrong password → `AUTH_REQUIRED`.
- **Origin check (clarified in M1-09).** A browser request to `/api/studio/*` (REST and the WebSocket) whose `Origin` is neither this server's own host nor listed in `AGENTLOOM_ALLOWED_ORIGINS` (comma-separated) is refused with `403 ORIGIN_NOT_ALLOWED`, also with auth off, so another website cannot start runs or read run events on `127.0.0.1` (CSRF / cross-site WebSocket). Requests without `Origin` (curl, SDKs) pass. The Vite dev proxy must forward a same-host origin (or the dev origin must be listed).
- CORS: Studio same-origin; API keys may define `allowedOrigins`.
- `/mcp` validates `Origin`; non-loopback requires bearer token with `mcp` scope.
- Webhook triggers require a secret path segment or HMAC header; rate-limited.

## 3. CLI agents

- Never read/copy/log credential files of any CLI (`~/.claude*`, `~/.codex/auth.json`, Antigravity/Gemini credential stores).
- Run in per-run workspace; default tool restrictions: Claude Code `--allowedTools` limited to Read/Edit/Write (no Bash) unless the node enables "Allow commands"; Codex `--sandbox workspace-write`; Gemini/agy without auto-approve.
- `projectDir` (real user folder) requires explicit selection and shows a warning badge on the node.
- "Dangerous mode" (full permissions) is per node, off by default, red warning, logged to `audit_log`.

## 4. Prompt injection & untrusted content

- Outputs of `video.download`, `data.http`, `mcp.*` fetch/browser tools, uploaded files and transcripts are tagged `trust: "untrusted"` in the run context.
- Nodes consuming untrusted content default to read-only MCP tools and approval `ask` for any side-effect tool; CLI nodes consuming it default to no command execution.
- System prompts of AI nodes wrap untrusted content in clearly delimited blocks with an instruction not to follow instructions inside.

## 5. User code

- `code.js@1`: QuickJS WASM, no `fs`/`net`/`process`, memory limit 64 MB, time limit 10 s (configurable).
- `code.python@1`: subprocess with timeout, temp working dir, no inherited secrets env; optional Docker sandbox in headless mode.
- Expressions: `packages/expr` parser only.

## 6. Templates & plugins

- Import shows a permission summary: MCP servers (with commands), CLI agents used, network domains (from node configs), secrets required, dangerous mode flags, plugin packages to install.
- Plugins declare `permissions` in manifest: `network: string[] | "*"`, `fs: "workspace" | "data" | "none"`, `secrets: string[]`, `ffmpeg`, `worker`, `spawn: string[]`. Undeclared access throws at runtime where enforceable; install UI shows them.
- Registry entries link to source repo; npm provenance preferred.

## 7. Supply chain & repo

- Lockfile committed; Renovate weekly; `pnpm audit` in CI (fail on high in core packages).
- No postinstall scripts in our packages.
- `SECURITY.md`: report via GitHub Security Advisories; acknowledge within 72 h.

## 8. Audit log

Record: logins, API key create/revoke, secret create/delete, dangerous-mode runs, MCP side-effect tool calls (args redacted), CLI commands with `projectDir`, plugin install/uninstall, publish/unpublish.
