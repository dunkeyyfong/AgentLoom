# AgentLoom

> Working name. Open-source, local-first AI automation: drag nodes, write a prompt per node, run them in order — on your API keys, OpenRouter/9Router, local models, or the Claude Code / Codex / Antigravity CLI you already use.

**Status:** pre-alpha — planning and scaffolding (milestone M0). See [`docs/ROADMAP.md`](docs/ROADMAP.md).

## Why

- **Beginner-first.** Simple mode shows ~20 one-job nodes that run with defaults. Lessons and templates are built in.
- **Bring any model.** API keys, OpenAI-compatible gateways (OpenRouter, 9Router, LiteLLM), local (Ollama, LM Studio, vLLM), or logged-in CLI agents — no token needed for those.
- **MCP both ways.** Nodes call MCP tools; your published workflows become MCP tools for Claude Code and Cursor.
- **Three doors, one engine.** Studio (visual) · `@agentloom/core` (code) · REST API, SDKs, OpenAI-compatible endpoint and chat widget for embedding in your product.
- **Media built in.** Video translation + dubbing, TTS, voice cloning, image generation.

## Quick start (target for v1.0)

```bash
npx agentloom@latest          # opens http://127.0.0.1:4777
```

or `docker compose up` (API-key / local-model use only; CLI agents need the native install).

## Run with Docker

Works today for checking each milestone (only the health endpoint exists so far; Studio arrives in M1). Needs Docker Desktop or Docker Engine with Compose.

```bash
cp .env.example .env            # optional; on Linux set AGENTLOOM_UID/GID to `id -u` / `id -g`
docker compose up -d --build    # first build takes a few minutes
curl http://127.0.0.1:4777/api/v1/health
docker compose logs -f          # watch logs
docker compose down             # stop
```

Data lives in `./data`. Local models: `docker compose --profile local-llm up -d` (Ollama at `http://ollama:11434` from the app).

## Develop

Requires Node ≥ 22.12 (Node 22 LTS), pnpm via corepack, and [uv](https://docs.astral.sh/uv/) for the optional Python worker.

```bash
corepack enable
pnpm install
pnpm lint && pnpm typecheck && pnpm test   # Definition of Done checks
pnpm depcruise                             # package dependency rules (docs/ARCHITECTURE.md §2)
cd workers/python && uv sync && uv run pytest
```

Docs site (en/vi/ja): `pnpm --filter @agentloom/docs dev` → http://localhost:4321

## For contributors and AI coding agents

Read [`CONTRIBUTING.md`](CONTRIBUTING.md) (branches, commits, DCO sign-off), the [Code of Conduct](CODE_OF_CONDUCT.md) and the [security policy](SECURITY.md). AI coding agents start with [`AGENTS.md`](AGENTS.md). The plan is in [`docs/PLAN.md`](docs/PLAN.md), contracts in [`docs/specs/`](docs/specs), decisions in [`docs/adr/`](docs/adr).

## License

[Apache License 2.0](LICENSE) — Copyright 2026 dunkeyyfong. Free to use, modify and use commercially; redistributions must keep [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE) ("Based on AgentLoom by dunkeyyfong"). The AgentLoom name is not licensed for forks. Rationale: [ADR-0002](docs/adr/0002-license.md).
