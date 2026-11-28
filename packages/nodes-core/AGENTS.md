# AGENTS.md — packages/nodes-core

Read first: `docs/specs/node-catalog.md` (rows for trigger/input/ai/cli/mcp/logic/data/code/file/notify/output), `docs/specs/plugin-sdk.md §1`, `docs/CONVENTIONS.md`.

## Rules

- One node per folder: `src/<group>/<action>/index.ts` (definition), `prompt.ts` (preset prompts if AI), `i18n.json` (vi/en/ja title, description, field labels, examples). Its test is `tests/<group>/<action>.test.ts`.
- Implement only nodes listed in the catalog for the current milestone. New node ideas → append to catalog as a proposal row (`Milestone: proposed`) and ask.
- `level: "simple"` nodes: every config field has a default; Simple-mode fields ≤ 4 (`configUi.simple`); description written for a beginner (no jargon).
- AI preset nodes (rewrite/summarize/translate/extract/classify) must use `ctx.llm` with `outputSchema` where output is structured; prompts in Vietnamese and English variants chosen by target language.
- Side-effect nodes (`file.save`, `notify.*`, `data.http` non-GET, `mcp.tool_call` with write tools) set `sideEffects: true` (never cached).
- Use `@agentloom/sdk` public API only.

## Tests

`runNode()` from `@agentloom/sdk/testing` with fake providers/MCP; each example in the definition must execute in tests.
