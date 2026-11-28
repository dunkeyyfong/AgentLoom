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

## For contributors and AI coding agents

Start with [`AGENTS.md`](AGENTS.md). The plan is in [`docs/PLAN.md`](docs/PLAN.md), contracts in [`docs/specs/`](docs/specs), decisions in [`docs/adr/`](docs/adr).

## License

To be decided — see [`docs/adr/0002-license.md`](docs/adr/0002-license.md).
