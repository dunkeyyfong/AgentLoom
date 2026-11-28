---
title: Docker で起動
description: Node.js をインストールせずに Docker Compose で AgentLoom を起動します。
---

AgentLoom を試すいちばん簡単な方法は Docker です。コマンドひとつで、ほかに何もインストールする必要はありません。

## 必要なもの

- [Docker Desktop](https://www.docker.com/products/docker-desktop/)（Windows、macOS）または Compose プラグイン付きの Docker Engine（Linux）
- AgentLoom のソースコード（GitHub から ZIP をダウンロード、または `git clone`）

## 起動

AgentLoom のフォルダーで:

```bash
docker compose up -d --build
```

初回のビルドには数分かかります。起動したか確認します:

```bash
curl http://127.0.0.1:4777/api/v1/health
```

`{"ok":true,...}` と表示されれば動いています。Studio（ビジュアルエディター）はリリース後に同じアドレスで開きます。

## よく使うコマンド

| 作業                           | コマンド                                   |
| ------------------------------ | ------------------------------------------ |
| ログを見る                     | `docker compose logs -f`                   |
| 停止                           | `docker compose down`                      |
| 新しいコードを取得した後に更新 | `docker compose up -d --build`             |
| Ollama でローカルモデル        | `docker compose --profile local-llm up -d` |

## データ

すべて `docker-compose.yml` の隣の `data` フォルダーに保存されます。ポートは `127.0.0.1` にのみ公開されるため、開けるのはあなたのパソコンだけです。

:::tip[Linux: ファイルの所有者]
Linux では `.env.example` を `.env` にコピーし、`AGENTLOOM_UID` と `AGENTLOOM_GID` を `id -u` と `id -g` の結果にしてください。そうしないと `data` 内のファイルが別のユーザーの所有になることがあります。Windows と macOS の Docker Desktop では不要です。
:::

:::note
CLI エージェント（Claude Code、Codex、Antigravity）はパソコン上のログイン情報を使うため、コンテナー内では動きません。使う場合はネイティブインストールを利用してください。
:::
