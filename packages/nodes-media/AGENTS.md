# AGENTS.md — packages/nodes-media

Read first: `docs/specs/node-catalog.md` (video/audio rows), `docs/specs/media-worker.md`, `docs/specs/templates.md §1`, `docs/specs/execution-engine.md §4, §6, §9`.

## Scope

Video and audio nodes; FFmpeg helpers (argument builders, `-progress pipe:1` parser, probing via ffprobe); `worker-client.ts` (HTTP + SSE client for the Python worker); engine selection logic (API default → local engine when installed and chosen).

## Rules

- Build FFmpeg args as arrays with helper functions; never via shell strings. Simple-mode users never see commands; Advanced shows the generated argv read-only with "copy".
- Every node works on the **Light** path (FFmpeg or API) when `level: "simple"`; local engines are options, surfaced with install buttons (`ENGINE_NOT_INSTALLED` → UI install action).
- Long jobs report progress at least every 2 s and honour `ctx.signal`.
- Output `FileRef.meta` must include `durationMs` (audio/video) and `width/height` (video).
- Subtitles are `SubtitleSegment[]` in ms; SRT/ASS writers live in `src/subtitles/`.
- Declare `resources: ["gpu"]` for nodes that call GPU engines.

## Tests

Unit tests for arg builders and parsers; golden media test (10-s sample in `test/data/`) for the dub pipeline: per-line drift < 200 ms, loudness within ±1 LU of target.
