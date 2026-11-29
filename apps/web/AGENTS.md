# AGENTS.md — apps/web (Studio)

Read first: **`docs/specs/studio-ui.md` (whole — the detailed, binding build spec; follow it exactly)**, `docs/specs/ui-ux.md` (whole), `docs/specs/templates.md §4` (lessons), `docs/specs/node-catalog.md` (levels), `docs/CONVENTIONS.md §UI`.

## Scope

React 19 + Vite Studio: wizard, palette, React Flow canvas, inspector (JSON-Schema forms, prompt editor), console & previews, run detail, agents page with chat playground, providers/MCP/engines/API keys pages, templates gallery, lessons drawer, i18n (vi/en/ja), themes.

## Rules

- Beginner-first: every new UI element must have a Simple-mode decision (shown / hidden / simplified). When unsure, hide it in Simple mode.
- Talk to the server only via `src/api/` (typed fetch + TanStack Query; `@agentloom/client` once generated) + the WS event client; never import `packages/engine` or providers. Workspace imports allowed: `schema`, `expr`, `client`, `react`.
- Graph state in Zustand with undo/redo via command pattern; server state via TanStack Query.
- Node inspector forms are generated from the node's JSON Schema + `configUi`; no hand-written per-node forms except media previews and the subtitle table editor.
- All strings through `t()`; add `vi`, `en`, `ja` keys (ja may copy en with `TODO(i18n)`).
- Error display: map `code` → `error.<CODE>.title` + `error.<CODE>.fix` action; never show stack traces in Simple mode.
- shadcn/ui + Tailwind tokens only; lucide icons.
- Performance: 300-node canvas smooth; console virtualized; batch WS updates per animation frame.

## Commands

```bash
pnpm --filter @agentloom/web dev        # Vite on :5173, /api proxied to the server on :4777
pnpm --filter @agentloom/web dev:mock   # no server: MSW answers the Studio API (studio-ui.md §21.4)
pnpm --filter @agentloom/web build      # → dist/studio
pnpm --filter @agentloom/web test       # Vitest + Testing Library (jsdom), coverage on lib/ and stores/
```

## Tests

Vitest + Testing Library for components; Playwright E2E in `e2e/` against server with `fake:echo` provider: wizard, build-and-run 3 nodes, re-run from node, lesson 1 auto-checks, mode toggle.
