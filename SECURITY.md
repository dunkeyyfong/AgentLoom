# Security policy

## Supported versions

AgentLoom is pre-alpha. Security fixes go to the `main` branch only until the first release.

## Reporting a vulnerability

**Do not open a public issue.** Report privately through GitHub Security Advisories:

1. Open the repository's **Security** tab.
2. Click **Report a vulnerability** and describe the problem.

You will get an acknowledgement **within 72 hours**. We will keep you updated while we investigate and fix it, and credit you in the advisory unless you prefer otherwise.

Please include:

- the affected version or commit, and how AgentLoom was run (native, Docker, headless);
- steps to reproduce, or a proof of concept;
- the impact you expect (for example: data exposure, code execution, auth bypass).

**Never include real secrets** in a report: no API keys, no CLI login tokens (`~/.claude*`, `~/.codex/auth.json`, Antigravity or Gemini credential files), no `AGENTLOOM_MASTER_KEY`. Replace them with placeholders.

## Scope and design notes

These are deliberate and documented in [`docs/specs/security.md`](docs/specs/security.md); reports about bypassing them are very welcome:

- The server listens on `127.0.0.1` by default and refuses a non-loopback address unless `AGENTLOOM_AUTH=on`.
- Saved secrets are encrypted at rest (AES-256-GCM) and never sent back to the browser.
- AgentLoom never reads or copies the login tokens of CLI agents; it only starts the official CLI.
- Template expressions are parsed by a hand-written parser (no `eval`); user code runs in a sandbox.
- CLI agents run in a per-run workspace with restricted tools unless "dangerous mode" is turned on for a node.
