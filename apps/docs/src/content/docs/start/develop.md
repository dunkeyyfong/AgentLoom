---
title: Develop locally
description: Set up the monorepo and run the checks.
---

## Requirements

- Node.js **22.12 or newer** (Node 22 LTS)
- pnpm through corepack (`corepack enable`)
- [uv](https://docs.astral.sh/uv/) — only for the optional Python media worker

## Setup

```bash
corepack enable
pnpm install
```

## Checks (Definition of Done)

```bash
pnpm lint && pnpm typecheck && pnpm test   # Biome, TypeScript, Vitest
pnpm depcruise                             # package dependency rules
cd workers/python && uv sync && uv run pytest
```

## This documentation site

```bash
pnpm --filter @agentloom/docs dev      # http://localhost:4321
pnpm --filter @agentloom/docs build
```

Pages live in `apps/docs/src/content/docs/` — English at the root, translations in `vi/` and `ja/`. A page that is not translated yet falls back to English.
