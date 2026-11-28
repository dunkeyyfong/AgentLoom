# Spec: Media worker

Owner: `workers/python` (Python 3.11+, uv) and the TS client in `packages/nodes-media/src/worker-client.ts`.

## 1. Role

Runs local ML media engines (ASR, TTS, voice clone, separation, diarization, upscale, background removal) and bridges ComfyUI. **Not required** for FFmpeg-only or API-based nodes. Installed lazily the first time an Offline node needs it.

## 2. Process & transport

- Started by the server on demand: `uv run --project workers/python agentloom-worker --port <random> --token <random> --data-dir <dir>`; in Docker as service `worker` (`AGENTLOOM_WORKER_URL`).
- HTTP on `127.0.0.1` only; every request carries `Authorization: Bearer <token>`.
- Token source (clarified with the Docker setup): `--token` → env `AGENTLOOM_WORKER_TOKEN` → `<data-dir>/worker.token`. When none is set, the worker generates a random token once and writes that file with mode `0600`; the server reads the same file. The token is never logged. Wrong or missing token → `401 { error: { code: "API_KEY_INVALID" } }`.
- In Docker the worker binds `0.0.0.0` inside the compose network only (port not published); natively it stays on `127.0.0.1`.
- Files are passed **by path** inside the shared data dir (never uploaded through HTTP). Paths outside the data dir are rejected.

### Endpoints

| Method & path                  | Body / response                                                 |
| ------------------------------ | --------------------------------------------------------------- |
| `GET /health`                  | `{ ok, version, hardware: { profile: "cpu"                      | "cuda"           | "mps", gpus: [...], ramGb } }` |
| `GET /engines`                 | installed engines with version, license, commercialUse, sizeMb  |
| `POST /engines/{name}/install` | starts install job → `{ jobId }`                                |
| `DELETE /engines/{name}`       | uninstall (remove venv + weights unless shared)                 |
| `POST /jobs`                   | `{ engine, task, inputs: { [k]: path }, params }` → `{ jobId }` |
| `GET /jobs/{id}`               | `{ status, progress, outputs: { [k]: path                       | json }, error }` |
| `GET /jobs/{id}/events`        | SSE: `progress` (fraction, message), `log`, `done`, `error`     |
| `POST /jobs/{id}/cancel`       | cancel                                                          |

Errors use the same codes (`ENGINE_NOT_INSTALLED`, `WORKER_CRASH`, …) in `{ error: { code, message } }`.

## 3. Engines (v1.0)

| Engine           | Tasks                                               | Profiles         | License note (verify on model page)                    |
| ---------------- | --------------------------------------------------- | ---------------- | ------------------------------------------------------ |
| `faster-whisper` | transcribe                                          | cpu, cuda        | MIT code; Whisper weights MIT                          |
| `whisperx`       | transcribe + word align                             | cuda (cpu slow)  | BSD code; align models vary                            |
| `mlx-whisper`    | transcribe                                          | mps              | MIT                                                    |
| `qwen3-asr`      | transcribe                                          | cuda             | check model card                                       |
| `demucs`         | separate                                            | cpu, cuda, mps   | MIT                                                    |
| `pyannote`       | diarize                                             | cpu, cuda        | requires HF token + accepting terms                    |
| `edge-tts`       | speak                                               | any (network)    | uses Microsoft online service                          |
| `cosyvoice`      | speak, clone                                        | cuda             | check model card                                       |
| `f5-tts`         | clone                                               | cuda, mps (test) | original weights non-commercial — label it             |
| `gpt-sovits`     | clone                                               | cuda             | check                                                  |
| `indextts`       | clone                                               | cuda             | check                                                  |
| `xtts-v2`        | clone                                               | cuda             | non-commercial (Coqui Public Model License) — label it |
| `rembg`          | remove_bg                                           | cpu, cuda        | MIT                                                    |
| `realesrgan`     | upscale                                             | cuda, cpu        | BSD                                                    |
| `pyscenedetect`  | scenes                                              | cpu              | BSD                                                    |
| `comfyui-bridge` | run ComfyUI API workflow against user's ComfyUI URL | —                | user's install                                         |

Each engine lives in `workers/python/agentloom_worker/engines/<name>/` with `manifest.toml` (name, version, tasks, profiles, pip requirements per profile, model downloads with sha256, license, commercialUse), `engine.py` implementing `Engine` protocol, and `selftest.py` (3-second sample).

## 4. Install flow

1. Detect hardware (`nvidia-smi`, `platform.machine()`, macOS version).
2. Create `~/.agentloom/engines/<name>/.venv` with uv; install requirements for the profile (correct torch build).
3. Download weights to `~/.agentloom/models/<repo>/` with resume + sha256; gated models prompt for HF token (stored as a secret).
4. Run self-test; mark ready only if it passes.
5. Studio shows size, license and commercial-use label **before** step 2.

## 5. Scheduling

- Resource `gpu` slot (default 1) enforced by the engine; worker additionally serializes GPU jobs.
- Model kept in memory until idle 5 min or another model needs VRAM.
- Worker crash → running job marked `WORKER_CRASH`; engine retries once after restart.

## 6. Python conventions

- Python 3.11+, `ruff` + `mypy --strict` on `agentloom_worker`, `pytest`.
- No global state besides the model cache; every task function is `(inputs: dict[str, Path], params: Model, ctx: JobContext) -> dict`.
- Progress via `ctx.progress(fraction, message)`; check `ctx.cancelled` at least every 2 s.
