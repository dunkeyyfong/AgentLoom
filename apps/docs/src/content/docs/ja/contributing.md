---
title: コントリビュート
description: AgentLoom への変更の提案方法。
---

ご協力ありがとうございます！完全なガイドは [`CONTRIBUTING.md`](https://github.com/dunkeyyfong/AgentLoom/blob/main/CONTRIBUTING.md) にあります。要点:

1. 作業ごとにブランチを作り、内容を表す名前にします（例: `feat/subtitle-preview`）。`m1-02` のようなロードマップ ID は使いません。
2. [Conventional Commits](https://www.conventionalcommits.org/) 形式の小さなコミットにし、[Developer Certificate of Origin](https://developercertificate.org/) に基づいて各コミットに**署名**（`git commit -s`）します。
3. テストはパッケージの `tests/` フォルダーに置き、`pnpm lint && pnpm typecheck && pnpm test` を実行します。
4. ユーザー向けのテキストにはベトナム語・英語・日本語が必要です。
5. プルリクエストを作成すると、CI が通った後にマージコミットでマージされます。

[行動規範](https://github.com/dunkeyyfong/AgentLoom/blob/main/CODE_OF_CONDUCT.md) を守ってください。セキュリティの問題は公開 issue ではなく [`SECURITY.md`](https://github.com/dunkeyyfong/AgentLoom/blob/main/SECURITY.md) の手順で報告してください。
