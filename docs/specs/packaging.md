# Spec: Packaging, install, configuration

## 1. Native (recommended, required for CLI agents)

```bash
npx agentloom@latest            # first run: creates ~/.agentloom, opens http://127.0.0.1:4777
npm i -g agentloom
agentloom start [--port 4777] [--host 127.0.0.1] [--data-dir ~/.agentloom]
agentloom dev                   # code-first project (agentloom.config.ts)
agentloom run ./wf.json --input video=./clip.mp4 [--json]
agentloom mcp                   # stdio MCP server
agentloom serve --headless      # API only
agentloom engines install whisperx demucs edge-tts | list | remove <name> | doctor
agentloom export ./wf.json --ts
agentloom doctor                # versions, detected CLIs, providers, ports, disk space (paste into bug reports)
```

Install scripts (domain TBD): `install.sh` (macOS/Linux) and `install.ps1` (Windows) install Node 22 via fnm if missing, then `npm i -g agentloom`, download FFmpeg static into `~/.agentloom/bin` if missing, create a desktop shortcut that runs `agentloom start` and opens the browser.

## 2. Docker Compose

```yaml
services:
  app:
    image: ghcr.io/agentloom/agentloom:latest
    ports: ["127.0.0.1:4777:4777"]
    volumes: ["./data:/data"]
    environment:
      AGENTLOOM_DATA_DIR: /data
      AGENTLOOM_HOST: 0.0.0.0          # inside container; published only on loopback above
      AGENTLOOM_AUTH: "on"
      AGENTLOOM_MASTER_KEY: ${AGENTLOOM_MASTER_KEY}
      AGENTLOOM_WORKER_URL: http://worker:8700
  worker:
    image: ghcr.io/agentloom/worker:cpu   # or :cuda (add GPU device reservation)
    volumes: ["./data:/data"]
    environment: { AGENTLOOM_DATA_DIR: /data, AGENTLOOM_WORKER_TOKEN: ${AGENTLOOM_WORKER_TOKEN} }
  ollama:
    image: ollama/ollama
    profiles: ["local-llm"]
```

CLI agents are not supported inside the official image (documented); use native install for them.

Until images are published (ROADMAP M5-11) the repo's `docker-compose.yml` adds `build:` to each service and tags images `agentloom/agentloom:dev` and `agentloom/worker:cpu-dev`. Both images use the shared `docker/entrypoint.sh`. It starts as root, gives `/data` to `AGENTLOOM_UID:AGENTLOOM_GID` (default `1000:1000`; on Linux set them to `id -u` / `id -g` so the user owns `./data`), then drops root with `setpriv`. The app image defaults to `AGENTLOOM_HOST=0.0.0.0` and `AGENTLOOM_AUTH=on`. CI builds the compose stack and waits until every service is healthy.

## 3. Environment variables

| Var                    | Default                                  | Meaning                                                                                      |
| ---------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------- |
| `AGENTLOOM_PORT`       | `4777`                                   | Studio + API + `/mcp` + `/v1`                                                                |
| `AGENTLOOM_HOST`       | `127.0.0.1`                              | Non-loopback requires `AGENTLOOM_AUTH=on`                                                    |
| `AGENTLOOM_AUTH`       | `off` (native loopback)                  | `on` enables Studio login + API key enforcement                                              |
| `AGENTLOOM_DATA_DIR`   | `~/.agentloom`                           | All data                                                                                     |
| `AGENTLOOM_DB_URL`     | SQLite in data dir                       | `postgres://…`                                                                               |
| `AGENTLOOM_REDIS_URL`  | —                                        | Enables BullMQ queue                                                                         |
| `AGENTLOOM_MASTER_KEY` | OS keychain, else `<dataDir>/master.key` | 32-byte base64 key for secrets (`openssl rand -base64 32`); required for `serve --headless`  |
| `AGENTLOOM_STORAGE`    | `local`                                  | `s3` (+ `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_REGION`) |
| `AGENTLOOM_WORKER_URL` | auto-spawn                               | External worker URL                                                                          |
| `AGENTLOOM_LOG_LEVEL`  | `info`                                   | pino level                                                                                   |
| `AGENTLOOM_TELEMETRY`  | `off`                                    | Anonymous usage stats opt-in                                                                 |
| `AGENTLOOM_LIVE`       | —                                        | Tests: enable live provider/CLI tests                                                        |

`config.yaml` mirrors these plus `slots`, `exposedEnv`, `language`, `retentionDays` (runs/workspaces, default 7 for workspaces, 30 for runs).

## 4. Release

- Changesets → npm (`agentloom`, `@agentloom/*`), GHCR images multi-arch (amd64, arm64): `agentloom`, `worker:cpu`, `worker:cuda`.
- Semver; v1.0.0 when M5 exit gate passes.
- After v1.0: Tauri desktop app bundling the server as sidecar (not before).
