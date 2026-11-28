# Conventions

## TypeScript

- `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`.
- ESM only (`"type": "module"`), Node 22 LTS, target ES2023.
- No `any`. At boundaries use `unknown` and parse with Zod. `as` casts only after a type guard, with a comment.
- No default exports in library packages except node/provider definition files (`export default defineNode(...)`).
- One exported concept per file in `packages/*/src`. Public surface re-exported from `src/index.ts` only.
- Prefer `type` aliases for unions, `interface` for object contracts that plugins implement.
- Use `AsyncIterable<T>` for streams; never callbacks + EventEmitter in new public APIs.
- Every async operation that can take > 1 s accepts `signal: AbortSignal`.

## Naming

| Thing            | Style                         | Example                                                       |
| ---------------- | ----------------------------- | ------------------------------------------------------------- |
| Files            | kebab-case                    | `claude-cli-adapter.ts`                                       |
| Types / classes  | PascalCase                    | `ModelProvider`, `RunEvent`                                   |
| Functions / vars | camelCase                     | `compileWorkflow`                                             |
| Constants        | UPPER_SNAKE                   | `DEFAULT_PORT = 4777`                                         |
| Node types       | `group.action@N`              | `audio.transcribe@1`                                          |
| Provider ids     | kebab-case                    | `openrouter`, `claude-cli`, `ollama`                          |
| Model refs       | `providerId:model`            | `openrouter:anthropic/claude-sonnet`                          |
| Error codes      | UPPER_SNAKE, prefixed by area | `PROVIDER_RATE_LIMIT`, `CLI_NOT_LOGGED_IN`, `MCP_TOOL_DENIED` |
| i18n keys        | dot.path                      | `node.audio.transcribe.title`                                 |
| DB tables        | snake_case plural             | `node_runs`                                                   |
| API paths        | kebab-case, plural nouns      | `/api/v1/workflows/{id}/runs`                                 |
| Env vars         | `AGENTLOOM_*`                 | `AGENTLOOM_PORT`                                              |

## Errors

```ts
throw new AgentLoomError({
  code: "PROVIDER_RATE_LIMIT", // stable, from packages/schema/src/errors.ts
  message: "Rate limited by OpenRouter", // developer-facing English
  retryable: true,
  cause: err,
  details: { retryAfterMs: 2000 },
});
```

- UI never shows `message`; it shows `t("error.PROVIDER_RATE_LIMIT.title")` + `t("error.PROVIDER_RATE_LIMIT.fix")`.
- Adding a code = add to the enum, add `vi/en/ja` strings, document in `docs/specs/execution-engine.md §Error codes`.

## Logging

- Inject loggers (`ctx.log`, pino child with `runId`, `nodeId`). No `console.*` in packages.
- Levels: `debug` internals, `info` lifecycle, `warn` recoverable, `error` failed node/run.
- Never log secrets, full prompts of credential-bearing nodes, or file contents > 2 KB.

## Tests

- Vitest. **All tests of a package live in its own `tests/` folder, never in `src/`**, mirroring the `src/` layout: `src/a/b.ts` → `tests/a/b.test.ts`. Tests import the code under test from `../src/…`. This layout is the owner's decision (2026-11-28) and matches `workers/python/tests/`.
- Each package with tests has `tsconfig.test.json` (`include: ["tests"]`, `noEmit`), referenced from the root `tsconfig.json`. The lib `tsconfig.json` only includes `src`, so tests never land in `dist/`. Test script: `vitest run --dir tests`.
- Contract tests use recorded fixtures in `tests/fixtures/` (HTTP via msw, CLI via fake binaries replaying JSONL). No live API calls in default `pnpm test`.
- Live tests are `tests/**/*.live.test.ts`, run only with `AGENTLOOM_LIVE=1` (weekly CI job with secrets).
- Python: pytest, sample media in `workers/python/tests/data/` (≤ 3 s clips, CC0).
- E2E: Playwright in `apps/web/tests/e2e/*.e2e.ts` (suffix keeps them out of Vitest), against a server using the fake provider `fake:echo`.

## Git & PRs

- Branch per task, created from up-to-date `main` before the first edit: `agent/<what-it-does>`, kebab-case, describing the work (`agent/db-drizzle-schema`). **No roadmap ids in branch names** (not `agent/m0-05`); the id goes in the commit body / PR description. Never commit directly on `main`.
- Merge into `main` only with a merge commit: `git merge --no-ff agent/<name>` (on GitHub: "Create a merge commit", not squash or rebase). No fast-forward merges, so each task shows up as its own branch in the graph.
- Conventional Commits: `feat(scope): …`, `fix(scope): …`, `docs(spec): …`, `refactor(scope): …`, `test(scope): …`, `chore: …`. Scope = package name without prefix (`engine`, `providers`, `web`).
- PR description uses `docs/agent/TASK_TEMPLATE.md`. Link roadmap item id (`M2-03`).
- Changesets for any change to a published package.

## UI

- shadcn/ui components; Tailwind tokens; no inline hex colors.
- All text via `t()`. Simple-mode copy: plain Vietnamese/English, no jargon ("Chuyển giọng nói thành chữ", not "ASR").
- Every node card: icon, title, one-line description, status color, order number.
- Accessibility: keyboard reachable palette and inspector; focus rings; contrast AA.

## Docs

- Specs are contracts: use MUST/SHOULD/MAY. Include TypeScript types or JSON examples.
- Update the spec in the same PR as the behaviour.
- ADR for any new dependency category, architecture change, or reversal of a previous decision.
