# CLAUDE.md

All project instructions live in `AGENTS.md` (shared by every coding agent). Claude Code imports it below.

@AGENTS.md

## Claude Code specifics

- Start each session by reading `docs/agent/PROGRESS.md` and the current milestone in `docs/ROADMAP.md`, as `AGENTS.md §3` says.
- Use plan mode for any task touching more than one package or any spec in `docs/specs/`.
- When you dispatch subagents, pass them the relevant `docs/specs/*.md` paths and the nested `AGENTS.md` of the package; subagents do not inherit this context automatically.
- Do not run `claude -p` recursively from inside this repo's tests. CLI adapter tests use recorded fixtures (`packages/cli-agents/AGENTS.md`).
- Never open or print files under `~/.claude` — that is the user's login data (see `AGENTS.md §4 Security`).
