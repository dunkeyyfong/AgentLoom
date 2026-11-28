# Contributing to AgentLoom

Thank you for helping build AgentLoom. Every contribution counts: bug reports, docs, translations (Vietnamese, English, Japanese), templates, nodes and code.

AgentLoom is pre-alpha. Check [`docs/ROADMAP.md`](docs/ROADMAP.md) for the current milestone and [`docs/agent/PROGRESS.md`](docs/agent/PROGRESS.md) for what is in progress before you start something big. For larger changes, open an issue first so we can agree on the approach.

## Ground rules

- Be kind. Everyone here follows the [Code of Conduct](CODE_OF_CONDUCT.md).
- Security problems are reported privately: see [SECURITY.md](SECURITY.md). Never open a public issue for them.
- The docs are the contract. When code and docs disagree, the order is: accepted ADRs (`docs/adr/`) → specs (`docs/specs/`) → plan and roadmap → `AGENTS.md` → code. Changing a contract needs an ADR (`docs/adr/0000-template.md`).
- Keep Simple mode simple: the main users are beginners learning automation.

## Set up

Requirements: Node.js ≥ 22.12 (Node 22 LTS), pnpm via corepack, and [uv](https://docs.astral.sh/uv/) for the optional Python worker.

```bash
corepack enable
pnpm install
```

Or run everything with Docker: `docker compose up -d --build` (see the [README](README.md)).

## Before you open a pull request

A change is done when:

- [ ] `pnpm lint && pnpm typecheck && pnpm test` pass (and `cd workers/python && uv run pytest` if the worker changed);
- [ ] new logic has tests, in the package's **`tests/` folder** mirroring `src/` (`src/a/b.ts` → `tests/a/b.test.ts`);
- [ ] user-facing text exists in **vi, en and ja** (English may be copied into `ja` with a `// TODO(i18n)` marker);
- [ ] specs or ADRs are updated if behaviour they describe changed;
- [ ] no secrets, no debug `console.log`, no commented-out code.

More conventions (naming, errors, logging, UI copy): [`docs/CONVENTIONS.md`](docs/CONVENTIONS.md).

## Branches, commits and merging

- **One branch per task**, named after what it does: `feat/subtitle-preview`, `fix/worker-token-file`. AI agents use `agent/<what-it-does>`. **Never put roadmap ids in branch names** (not `feat/m1-02`); mention the id in the commit body or PR description instead.
- **Conventional Commits**: `feat(engine): …`, `fix(providers): …`, `docs(spec): …`, `refactor(db): …`, `test(expr): …`, `ci: …`, `chore: …`. The scope is the package name without the `@agentloom/` prefix.
- Small, focused commits. Do not commit `.env`, credentials, model weights or anything from `~/.agentloom`.
- Pull requests are merged into `main` with a **merge commit** ("Create a merge commit" on GitHub, `git merge --no-ff` locally) after CI is green. No squash or rebase merges, so each task stays visible as its own branch.

## Sign your work (DCO)

AgentLoom uses the [Developer Certificate of Origin](https://developercertificate.org/) instead of a CLA. Every commit must carry a `Signed-off-by` line with your real name or GitHub handle and an email you control:

```bash
git commit -s -m "feat(expr): add the slice filter"
# → Signed-off-by: Your Name <you@example.com>
```

By signing off you certify that you wrote the change, or otherwise have the right to submit it under the project's license. Paraphrased from DCO 1.1 (the [full text](https://developercertificate.org/) is what applies):

> (a) The contribution was created in whole or in part by me and I have the right to submit it under the open source license indicated in the file; or (b) it is based upon previous work that, to the best of my knowledge, is covered under an appropriate open source license and I have the right to submit that work with modifications; or (c) it was provided directly to me by some other person who certified (a), (b) or (c) and I have not modified it. (d) I understand and agree that this project and the contribution are public and that a record of the contribution (including my sign-off) is maintained indefinitely.

Forgot to sign off? `git commit --amend -s` for the last commit, or `git rebase --signoff main` for the whole branch.

## License

AgentLoom is licensed under [Apache-2.0](LICENSE). Contributions are accepted under the same license (inbound = outbound, Apache-2.0 §5). Redistributions keep [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE).

## For AI coding agents

Read [`AGENTS.md`](AGENTS.md) first. It is the instruction file for every coding agent in this repo (Claude Code, Codex, Gemini CLI, Cursor, Copilot…).

## Documentation site

```bash
pnpm --filter @agentloom/docs dev    # http://localhost:4321
```

Pages are in `apps/docs/src/content/docs/` (English at the root, `vi/` and `ja/` for translations). Astro collects anonymous telemetry by default; set `ASTRO_TELEMETRY_DISABLED=1` or run `pnpm --filter @agentloom/docs exec astro telemetry disable` to opt out.
