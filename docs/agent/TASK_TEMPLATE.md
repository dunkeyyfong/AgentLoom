# Task template

Use this to turn a vague request into a task before coding. Paste it into the PR description or your plan.

```markdown
## Task: <imperative title>            (e.g. "Add Codex adapter streaming")

Milestone: M<N> · Roadmap item: M<N>-<NN>
Packages touched: <list>
Specs relied on: docs/specs/<file>.md §<section>
ADRs relied on: ADR-<NNNN>

### Goal (one sentence, user-visible outcome)

### Acceptance criteria

- [ ] <observable behaviour 1>
- [ ] <observable behaviour 2>
- [ ] Tests: <which tests prove it>
- [ ] Docs/specs updated: <which, or "none">

### Out of scope for this task

- <thing you will NOT do even if tempting>

### Plan

1. <file> — <change>
2. ...

### Risks / open questions

- <question for the human, or "none">
```

## Good task size

- Finishes in one session, touches 1–3 packages, adds < ~600 lines including tests.
- If larger, split into tasks that each leave `main` green.

## Example

```markdown
## Task: Parse Claude Code stream-json into ProviderEvents

Milestone: M2 · Roadmap item: M2-02
Packages touched: packages/cli-agents
Specs relied on: docs/specs/cli-agents.md §3, docs/specs/providers.md §2

### Goal

A node using `claude-cli:sonnet` streams text deltas, tool calls and usage into the run console.

### Acceptance criteria

- [ ] `ClaudeCliAdapter.run()` yields `text-delta`, `tool-call`, `tool-result`, `usage`, `done`
- [ ] Non-JSON stdout lines become `log` events, never crash the parser
- [ ] Exit code ≠ 0 maps to `CLI_NOT_LOGGED_IN` / `CLI_QUOTA_EXCEEDED` / `CLI_FAILED`
- [ ] Contract tests replay 3 recorded fixtures (success, tool use, not logged in)

### Out of scope

- MCP config injection (M2-05)
```
