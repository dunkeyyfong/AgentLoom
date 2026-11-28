# ADR-0004: CLI agents are spawned, never impersonated

- Status: Accepted
- Date: 2026-11-28
- Deciders: Phong
- Related: docs/specs/cli-agents.md, docs/specs/security.md

## Context

Users want to use Claude Code / Codex / Antigravity subscriptions without entering API tokens. Approaches that read OAuth tokens from CLI config folders, or re-implement CLI auth, risk violating provider terms and leaking credentials. `claude -p` usage on a Claude plan draws from that plan's limits; Gemini CLI stopped serving Google AI Pro/Ultra and free users on 2026-06-18 and remains available with paid API keys; Antigravity CLI (`agy`) replaces it for subscription users.

## Decision

- AgentLoom only spawns the official binaries the user installed and logged into, in a per-run workspace, and parses their documented machine-readable output.
- AgentLoom never reads, copies or transmits CLI credential files.
- CLI nodes are flagged `localOnly`; publishing a workflow that contains them shows a warning recommending an API-key provider for serving other people.
- Each adapter declares the CLI version range it was tested against and feature-detects flags.
- Third-party proxies such as 9Router are supported only as user-configured OpenAI-compatible gateways; not bundled.

## Consequences

- Adapters break when CLIs change → weekly live tests + fallback chains.
- Docs must explain subscription vs API-key usage plainly.
