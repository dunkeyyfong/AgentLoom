# ROADMAP — authoritative task checklist

Rules for agents:

- The **current milestone** is the first one whose **Exit gate** is not fully checked. Work there.
- Tick `[x]` only when the Definition of Done in `AGENTS.md §6` is met. Add `(PR #N)` or commit hash.
- Do not reorder or delete tasks. New tasks discovered while working: append to the current milestone under "Discovered", with a one-line reason.
- Do not start a task of a later milestone unless the human asks.

Estimates assume one full-time developer. Total ≈ 23 weeks.

---

## M0 — Foundation (weeks 1–2)

- [x] M0-01 Monorepo: pnpm workspaces, Turborepo, TS project references, Biome, `tsconfig.base.json` strict
- [x] M0-02 Package skeletons per `docs/ARCHITECTURE.md §2` (empty `src/index.ts`, `package.json`, nested `AGENTS.md` already provided)
- [x] M0-03 `packages/schema`: workflow schema v1.0, port types, node definition, `AgentLoomError` + error codes — per `specs/workflow-schema.md`
- [x] M0-04 `packages/expr`: `{{ }}` parser + filters + reference extraction; property-based tests
- [x] M0-05 `packages/db`: Drizzle schema for all tables in `specs/workflow-schema.md §Tables`; migrations for SQLite + Postgres
- [x] M0-06 CI (GitHub Actions): lint, typecheck, test on ubuntu/macos/windows × Node 22; dependency-cruiser rule set
- [x] M0-07 Docs site skeleton (Astro Starlight, vi/en/ja), CONTRIBUTING, CODE_OF_CONDUCT, SECURITY
- [x] M0-08 **Spike for ADR-0006**: same 5-node workflow (ForEach + Human review + checkpoint/resume) on own minimal engine vs Mastra workflows; write findings into ADR-0006 → human decides
- [x] M0-09 Human decides ADR-0002 (license); add `LICENSE`

**Exit gate**

- [x] CI green on Linux, macOS, Windows
- [x] Workflow schema + expr have tests (≥ 90% line coverage in those two packages)
- [x] ADR-0006 and ADR-0002 status = Accepted

---

## M1 — MVP: editor + sequential engine (weeks 3–6)

- [x] M1-01 Engine compiler: validation, cycle detection, port type check, execution plan (`specs/execution-engine.md §1`)
- [x] M1-02 Engine scheduler: sequential mode, node run states, SQLite job queue, cancellation
- [x] M1-03 Checkpoint + resume from node; cache keys; pin data
- [x] M1-04 Retry policy + error classification; provider fallback chain
- [x] M1-05 `ModelProvider` interface + OpenAI-compatible adapter (covers OpenRouter, 9Router, LiteLLM, Ollama, LM Studio, vLLM)
- [x] M1-06 Anthropic + Gemini native adapters
- [x] M1-07 Structured output (`outputSchema`) with repair loop
- [x] M1-08 Credentials: encryption, OS keychain master key, masking
- [x] M1-09 Server: Hono app, internal REST for Studio, WebSocket run events
- [x] M1-10 Studio shell: layout (palette, canvas, inspector, console), React Flow, Zustand graph store, undo/redo
- [ ] M1-11 Inspector forms generated from node config JSON Schema; Simple/Advanced field split (draft on `agent/studio-inspector-forms`, pending CI and merge)
- [ ] M1-12 Prompt editor with variable chips, `{{` autocomplete, drag output → prompt
- [x] M1-13 Nodes (simple): Manual trigger, Input, Ask AI, Rewrite/Summarize/Translate, Extract data, Classify, If/Switch, Text template, Save file
- [ ] M1-14 Per-node test run; live node state colors; output previews (text, JSON)
- [ ] M1-15 First-run wizard: detect Ollama / 9Router / OpenRouter key; pick default model
- [ ] M1-16 `agentloom start` + `npx agentloom` packaging (native)
- [ ] M1-17 i18n scaffolding vi/en/ja; error code → message + fix

**Exit gate**

- [ ] Usability test: a person new to automation builds Input → Ask AI → Save file on OpenRouter or Ollama in ≤ 10 minutes without docs
- [ ] Re-run from a failed node works; cached nodes are skipped
- [ ] Playwright E2E for build-and-run flow passes

---

## M2 — CLI agents + MCP + public API v0 (weeks 7–9)

- [ ] M2-01 CLI detection (`which`, `--version`) + login health check + UI guidance
- [ ] M2-02 Claude Code adapter (`claude -p`, stream-json, `--json-schema`, `--allowedTools`, `--mcp-config`, `--resume`)
- [ ] M2-03 Codex adapter (`codex exec --json`, `--output-schema`, `--sandbox`)
- [ ] M2-04 Antigravity CLI (`agy`) adapter — verify headless flags against installed version first; Gemini CLI (API-key users) adapter; OpenCode adapter
- [ ] M2-05 Per-run workspace, process groups, resource slots `cli.*`, quota error mapping
- [ ] M2-06 MCP hub: stdio + Streamable HTTP (spec 2026-07-28 + 2025-11-25 compat), tool discovery cache, test-call UI, import `.mcp.json`
- [ ] M2-07 Agent loop for API providers with MCP tools; approval policy auto/ask/deny; `maxSteps`
- [ ] M2-08 MCP config injection for CLI nodes
- [ ] M2-09 MCP Tool Call + MCP Resource Read nodes
- [ ] M2-10 AgentLoom as MCP server: `/mcp` + `agentloom mcp` (stdio); `run_<slug>`, `list_workflows`, `get_run`, `cancel_run`; Origin validation
- [ ] M2-11 Workflow publishing + versions
- [ ] M2-12 Public API v0: `/api/v1/workflows/{id}/runs`, `/runs/{id}`, `/runs/{id}/events` (SSE), `/resume`, `/cancel`, `/files`; OpenAPI 3.1 via `@hono/zod-openapi`; docs at `/docs/api`
- [ ] M2-13 API keys (`sk_`), scopes, rate limit, per-key usage log
- [ ] M2-14 `@agentloom/client` generated from OpenAPI + example script
- [ ] M2-15 Triggers: cron, webhook (secret/HMAC), folder watch, `agentloom run`

**Exit gate**

- [ ] Claude Code (`claude mcp add --transport http agentloom http://127.0.0.1:4777/mcp`) runs a published workflow
- [ ] A Node script using `@agentloom/client` runs a workflow and streams events
- [ ] A Codex node edits a file inside its workspace only

---

## M3 — Media worker + video translation & dubbing (weeks 10–14)

- [ ] M3-01 `workers/python` skeleton: uv, HTTP JSON API, job model, SSE progress, token auth
- [ ] M3-02 Engine installer: per-engine venv, hardware detection (CPU/CUDA/Apple Silicon), HF download with resume + checksum, license labels, 3-second self-test
- [ ] M3-03 FFmpeg static download + FFmpeg node helpers with `-progress` parsing
- [ ] M3-04 Nodes: Download video (yt-dlp), Extract audio, Cut/Concat/Reframe, Burn subtitles, Mux audio, Thumbnail
- [ ] M3-05 Nodes: Separate vocals (Demucs), Transcribe (API Whisper default; faster-whisper/WhisperX/Qwen3-ASR offline), Diarization (pyannote, advanced)
- [ ] M3-06 Nodes: Speak/TTS (Edge-TTS default; OpenAI TTS, ElevenLabs, Gemini TTS), Voice clone (CosyVoice / F5-TTS / GPT-SoVITS / IndexTTS, advanced)
- [ ] M3-07 Nodes: Fit duration (atempo/rubberband + shorten-with-AI loop), Mix (ducking + loudnorm)
- [ ] M3-08 ForEach (batchSize, concurrency), Human review node, subtitle table editor with per-line audio preview
- [ ] M3-09 Media previews: audio waveform, video player, subtitle table
- [ ] M3-10 GPU slot + model unload policy; worker crash handling
- [ ] M3-11 Template "Video translate + dub" Light and Offline variants (`specs/templates.md §1`)
- [ ] M3-12 Golden media test (10-second sample) in CI

**Exit gate**

- [ ] 10-minute EN→VI video produces MP4 + SRT on the Light variant
- [ ] Editing one translated line re-runs only from TTS (cache hits before)
- [ ] Golden test: per-line duration drift < 200 ms, loudness within target

---

## M4 — Images, gallery, lessons (weeks 15–17)

- [ ] M4-01 Nodes: Generate image (OpenRouter Image API default; OpenAI, Gemini), Edit image, Remove background, Upscale, Text overlay, AI vision
- [ ] M4-02 ComfyUI bridge node (advanced; import API-format workflow JSON)
- [ ] M4-03 Video-from-image/prompt node via APIs (advanced)
- [ ] M4-04 Notify nodes (Telegram, Discord, email); CSV/Excel read/write; HTTP request; JSON transform; Code JS/Python
- [ ] M4-05 Template gallery with 10 templates (`specs/templates.md`)
- [ ] M4-06 8 in-app lessons with auto-ticking checklists (`specs/ui-ux.md §Lessons`)
- [ ] M4-07 Workflow from natural language (schema-validated, installed nodes only, elkjs layout, explanation)
- [ ] M4-08 "Explain this workflow"; pre-run estimate (time, cost, subscription usage)
- [ ] M4-09 Next-node suggestions by port type

**Exit gate**

- [ ] All 10 templates run with one click after the wizard (Light variants)
- [ ] 3 testers new to automation complete lessons 1–3 unaided

---

## M5 — Code-first SDK, agents, embedding, v1.0 release (weeks 18–23)

- [ ] M5-01 `@agentloom/core`: `defineWorkflow` builder (`.then/.forEach/.branch/.parallel/.commit`), `defineAgent`, `new AgentLoom({...})`, `.start()/.run()/.stream()`
- [ ] M5-02 `agentloom dev`: Studio pointed at a code project; read-only canvas for code workflows; hot reload
- [ ] M5-03 `agentloom export <wf.json> --ts` (one-way JSON → TS)
- [ ] M5-04 Agents: memory (threads, last N, summaries, semantic recall via sqlite-vec/pgvector, working memory), RAG attach, guardrails, Studio agent page with chat playground
- [ ] M5-05 Evals: dataset + scorers, compare prompt/model versions
- [ ] M5-06 Public API: `/api/v1/agents/{id}/generate|stream`, threads/messages, `/v1/chat/completions` (`agent:<id>`, `workflow:<id>`), outgoing webhooks with HMAC
- [ ] M5-07 Publishable keys (`pk_`) with domain allowlist; budgets per key; usage CSV export
- [ ] M5-08 `@agentloom/react` (`<AgentChat/>`, `useWorkflowRun`) + `widget.js`; Python client
- [ ] M5-09 Headless server mode; Postgres + Redis (BullMQ) + S3 adapters; roles owner/editor/runner
- [ ] M5-10 Plugin SDK `@agentloom/sdk` public release, `create-agentloom-plugin`, registry repo
- [ ] M5-11 Docker images (app, worker:cpu, worker:cuda), multi-arch; install scripts
- [ ] M5-12 Docs complete (vi/en/ja), demo video, launch posts

**Exit gate**

- [ ] A stranger installs and runs a template in ≤ 15 minutes
- [ ] A developer embeds a chatbot (agent + widget) into a sample site in ≤ 30 minutes
- [ ] v1.0.0 tagged; npm + GHCR published

---

## After v1.0 (do not start without the human)

Desktop app (Tauri) · lip-sync · SSO/fine-grained RBAC · chat channels (Telegram/Zalo/Discord/Messenger) · continuous canvas↔code sync · hosted templates marketplace.
