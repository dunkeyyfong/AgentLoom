# Spec: Security

Applies to every package. Biggest risks: an AI agent damaging the user's machine via prompt injection, malicious community templates/plugins, leaked API keys, an exposed server.

## 1. Secrets

- Stored in `credentials` encrypted with AES-256-GCM; master key from OS keychain (`@napi-rs/keyring` or equivalent) or `AGENTLOOM_MASTER_KEY` (Docker/headless). Missing master key in headless → refuse to start.
- Never returned to the frontend after save (UI shows `••••abcd`). Never written to exported workflows (exports keep `SecretRef` names only).
- Masked in logs/errors: values of known secrets + regex for common key formats.
- Plugins access only secrets they declare in `permissions.secrets`.

## 2. Network exposure

- Default bind `127.0.0.1:4777`. Binding elsewhere requires `AGENTLOOM_AUTH=on` (password login for Studio, API keys for API) — enforced at startup.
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
