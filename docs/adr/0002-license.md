# ADR-0002: License for AgentLoom core

- Status: **Accepted**
- Date: 2026-11-28
- Deciders: Phong (dunkeyyfong)
- Related: ROADMAP M0-09, `LICENSE`, `NOTICE`

## Context

AgentLoom is open source. The owner previously hit license problems with NocoBase (Apache-2.0 + supplementary terms restricting SaaS). n8n uses the Sustainable Use License (fair-code, not OSI). Mastra is open core (Apache-2.0 + enterprise license for some features). We want OSI-approved licensing.

Owner's requirements (2026-11-28): individuals and businesses can take AgentLoom and use it freely, including commercially; anyone who modifies and redistributes it must keep the author's name / state that their work is based on AgentLoom.

## Options

1. **Apache-2.0** — permissive, patent grant; maximum adoption by businesses; anyone may build a closed SaaS on it. Redistribution (modified or not) must keep `LICENSE`, copyright notices and the `NOTICE` file, and mark changed files (§4). No trademark grant (§6).
2. **AGPL-3.0** — OSI open source; anyone offering a modified version as a network service must publish source; discourages closed SaaS clones; some companies avoid AGPL.
3. **MIT** — permissive, shortest; no patent clause; attribution only via the copyright notice, no NOTICE mechanism.

In all options, `@agentloom/sdk`, `@agentloom/client`, `@agentloom/react` and the Python client are **MIT or Apache-2.0** so anyone can build plugins and integrations.

## Decision

**Option 1 — Apache-2.0 for the whole repository** (core, apps, SDKs, client packages, Python worker), with **no supplementary terms**.

- `LICENSE`: verbatim Apache License 2.0 text from apache.org.
- `NOTICE`: `Copyright 2026 dunkeyyfong` + attribution "Based on AgentLoom by dunkeyyfong". Apache-2.0 §4(d) obliges every redistributor of the work or a derivative to carry this NOTICE, which satisfies the owner's attribution requirement.
- The name "AgentLoom" is not licensed (§6): forks may say "based on AgentLoom" but must not present themselves as AgentLoom.
- Every `package.json` and `pyproject.toml` declares `"license": "Apache-2.0"`.

Why not AGPL: it conflicts with "businesses can take it and use it freely" (many companies forbid AGPL dependencies) and with the embedding door (ADR-0007). Why not MIT: no NOTICE mechanism and no patent grant.

## Consequences

- Known limit: a party that only runs AgentLoom as a hosted service, without distributing it, has no attribution obligation. No OSI license (AGPL included) requires attribution in that case; requiring it would need a custom, non-OSI license, which `AGENTS.md §4` forbids.
- Contributions are accepted under Apache-2.0 (§5, inbound = outbound). CONTRIBUTING (M0-07) adds a DCO sign-off (`git commit -s`); no CLA needed.
- Before the first npm/PyPI publish, each published package MUST ship copies of `LICENSE` and `NOTICE` (release task, see `specs/packaging.md §4`).
- Changing the license later requires agreement of all contributors; treat this ADR as final for 1.x.
- Third-party code copied into the repo must be Apache-2.0-compatible; its notices are appended to `NOTICE`.
