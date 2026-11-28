---
title: Contributing
description: How to propose changes to AgentLoom.
---

Thank you for helping! The full guide is [`CONTRIBUTING.md`](https://github.com/dunkeyyfong/AgentLoom/blob/main/CONTRIBUTING.md). The short version:

1. One branch per task, named after what it does: `feat/subtitle-preview`, never a roadmap id like `m1-02`.
2. Small commits in [Conventional Commits](https://www.conventionalcommits.org/) style, each **signed off** (`git commit -s`) under the [Developer Certificate of Origin](https://developercertificate.org/).
3. Tests go in the package's `tests/` folder; run `pnpm lint && pnpm typecheck && pnpm test`.
4. User-facing text needs Vietnamese, English and Japanese.
5. Open a pull request; it is merged with a merge commit once CI is green.

Please follow the [Code of Conduct](https://github.com/dunkeyyfong/AgentLoom/blob/main/CODE_OF_CONDUCT.md). Security problems go through [`SECURITY.md`](https://github.com/dunkeyyfong/AgentLoom/blob/main/SECURITY.md), never public issues.
