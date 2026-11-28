# AGENTS.md — workers/python (`agentloom_worker`)

Read first: `docs/specs/media-worker.md` (whole), `docs/specs/security.md §1, §5`.

## Scope
HTTP worker (127.0.0.1 + bearer token), job model with SSE progress, hardware detection, engine installer (uv venv per engine, HF downloads with resume + sha256, license labels, self-test), engines listed in the spec, ComfyUI bridge.

## Rules
- Python 3.11+, managed with `uv`. `ruff`, `mypy --strict`, `pytest`.
- Each engine is isolated in its own venv; the worker core venv stays light (no torch in core).
- Accept file paths only inside `AGENTLOOM_DATA_DIR`; reject others.
- Never download weights without showing license info to the user first (install is triggered from Studio after confirmation).
- Check `ctx.cancelled` at least every 2 s; report progress at least every 2 s.
- No telemetry, no network calls except declared model downloads and engines that are online by nature (edge-tts) — declared in manifest.

## Commands
```bash
cd workers/python
uv sync
uv run agentloom-worker --port 8700 --token dev --data-dir ~/.agentloom
uv run pytest
uv run ruff check . && uv run mypy agentloom_worker
```
