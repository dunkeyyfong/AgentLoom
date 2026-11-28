# ADR-0002: License for AgentLoom core

- Status: **Proposed** (human decision required — agents must not pick)
- Date: 2026-11-28
- Deciders: Phong
- Related: ROADMAP M0-09

## Context

AgentLoom is open source. The owner previously hit license problems with NocoBase (Apache-2.0 + supplementary terms restricting SaaS). n8n uses the Sustainable Use License (fair-code, not OSI). Mastra is open core (Apache-2.0 + enterprise license for some features). We want OSI-approved licensing.

## Options

1. **Apache-2.0** — permissive, patent grant; maximum adoption by businesses; anyone may build a closed SaaS on it.
2. **AGPL-3.0** — OSI open source; anyone offering a modified version as a network service must publish source; discourages closed SaaS clones; some companies avoid AGPL.
3. **MIT** — permissive, shortest; no patent clause.

In all options, `@agentloom/sdk`, `@agentloom/client`, `@agentloom/react` and the Python client are **MIT or Apache-2.0** so anyone can build plugins and integrations.

## Decision

_(pending)_

## Consequences

- Choose before first public release; changing later requires contributor agreement.
- If AGPL: add CLA or DCO policy to CONTRIBUTING.
