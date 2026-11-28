---
title: ローカルで開発
description: モノレポのセットアップとチェックの実行。
---

## 必要なもの

- Node.js **22.12 以上**（Node 22 LTS）
- corepack 経由の pnpm（`corepack enable`）
- [uv](https://docs.astral.sh/uv/) — オプションの Python メディアワーカーにのみ必要

## セットアップ

```bash
corepack enable
pnpm install
```

## チェック（Definition of Done）

```bash
pnpm lint && pnpm typecheck && pnpm test   # Biome、TypeScript、Vitest
pnpm depcruise                             # パッケージ間の依存ルール
cd workers/python && uv sync && uv run pytest
```

## このドキュメントサイト

```bash
pnpm --filter @agentloom/docs dev      # http://localhost:4321
pnpm --filter @agentloom/docs build
```

ページは `apps/docs/src/content/docs/` にあります。英語はルート、翻訳は `vi/` と `ja/` です。未翻訳のページは英語で表示されます。
