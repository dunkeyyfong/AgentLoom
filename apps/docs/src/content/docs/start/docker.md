---
title: Run with Docker
description: Start AgentLoom with Docker Compose, without installing Node.js.
---

Docker is the easiest way to try AgentLoom: one command, nothing else to install.

## What you need

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Windows, macOS) or Docker Engine with the Compose plugin (Linux).
- The AgentLoom source code (download the ZIP from GitHub or `git clone`).

## Start

In the AgentLoom folder:

```bash
docker compose up -d --build
```

The first build takes a few minutes. Then check that it is running:

```bash
curl http://127.0.0.1:4777/api/v1/health
```

You should see `{"ok":true,...}`. The Studio (visual editor) will open at the same address once it is released.

## Useful commands

| Task                          | Command                                    |
| ----------------------------- | ------------------------------------------ |
| Watch logs                    | `docker compose logs -f`                   |
| Stop                          | `docker compose down`                      |
| Update after pulling new code | `docker compose up -d --build`             |
| Local models with Ollama      | `docker compose --profile local-llm up -d` |

## Your data

Everything is stored in the `data` folder next to `docker-compose.yml`. Only your own computer can open AgentLoom: the port is published on `127.0.0.1`.

:::tip[Linux: own your files]
On Linux, copy `.env.example` to `.env` and set `AGENTLOOM_UID` and `AGENTLOOM_GID` to the output of `id -u` and `id -g`. Otherwise the files in `data` may belong to another user. Docker Desktop on Windows and macOS does not need this.
:::

:::note
CLI agents (Claude Code, Codex, Antigravity) cannot run inside the container, because they use the login on your computer. Use the native install for them.
:::
