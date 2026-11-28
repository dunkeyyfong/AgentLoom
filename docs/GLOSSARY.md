# Glossary

| Term                       | Meaning                                                                                                                            |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| **Workflow**               | A JSON document (`schemaVersion` 1.0) with inputs, vars, nodes and edges. Also definable in code via `defineWorkflow`.             |
| **Node**                   | One step in a workflow. Instance of a node type with config, provider, MCP, retry settings.                                        |
| **Node type**              | Versioned definition `group.action@N` registered by core or a plugin (`defineNode`).                                               |
| **Port**                   | Typed input or output of a node: `text`, `json`, `image`, `audio`, `video`, `subtitles`, `file`, `list<T>`, `any`.                 |
| **Edge**                   | Connection from a source port to a target port.                                                                                    |
| **Expression**             | `{{ … }}` reference to `inputs`, `vars`, `nodes.<id>.output`, `item`, `index`, `run`, allowed `env`, with filters.                 |
| **Run**                    | One execution of a workflow version. States: queued, running, waiting_human, succeeded, failed, cancelled.                         |
| **Node run**               | One attempt of one node in a run. States: pending, running, succeeded, failed, skipped, cached.                                    |
| **Artifact / FileRef**     | A file produced or consumed by a node: `{ id, path, mime, bytes, sha256, meta }`.                                                  |
| **Checkpoint**             | Persisted node output + artifacts enabling resume from any node.                                                                   |
| **Cache key**              | sha256(node type@version + resolved config + input hashes).                                                                        |
| **Pin data**               | User-pinned sample output for a node, used instead of running it while designing.                                                  |
| **Slot**                   | Concurrency limit per resource (`gpu`, `cli.claude`, `http.openrouter`…).                                                          |
| **Provider**               | Source of models implementing `ModelProvider`. Kinds: api, gateway, local, cli.                                                    |
| **Model ref**              | `providerId:model`, e.g. `ollama:qwen3:14b`.                                                                                       |
| **CLI agent**              | An installed, user-logged-in coding agent binary spawned by AgentLoom (Claude Code, Codex, Antigravity CLI, Gemini CLI, OpenCode). |
| **localOnly**              | Flag on nodes that can only run on the user's own machine (CLI agents).                                                            |
| **MCP hub**                | AgentLoom's MCP client manager (stdio + Streamable HTTP servers).                                                                  |
| **Approval policy**        | Per-node MCP tool policy: auto, ask, deny.                                                                                         |
| **Published workflow**     | A workflow version exposed to the Public API and MCP server.                                                                       |
| **Agent**                  | instructions + model + tools (MCP, workflows, agents) + memory + guardrails.                                                       |
| **Thread**                 | A conversation of an end user with an agent (`threadId`, `resourceId`).                                                            |
| **Studio**                 | The visual editor web app.                                                                                                         |
| **Simple / Advanced mode** | Studio modes; Simple shows only `level: "simple"` nodes and essential fields.                                                      |
| **Template**               | A workflow shipped in `templates/`, with Light and Offline variants.                                                               |
| **Lesson**                 | A template + checklist that teaches one concept in Studio.                                                                         |
| **Engine (media)**         | An installable media capability in the Python worker (WhisperX, Demucs, CosyVoice…).                                               |
| **Worker**                 | The Python media process (`workers/python`).                                                                                       |
| **Three doors**            | Studio, `@agentloom/core`, Public API — all on the same engine.                                                                    |
| **API key**                | `sk_…` (server, scoped) or `pk_…` (publishable, one agent, domain allowlist).                                                      |
