# Spec: Node catalog v1.0

Owner packages: `nodes-core`, `nodes-media`, `nodes-image`. Each node is defined with `defineNode` (`plugin-sdk.md`).
`level`: **S** = simple (shown in Simple mode), **A** = advanced. "Default engine" is what runs with zero configuration.

Every node definition MUST include: `title` and `description` (vi/en/ja), `examples` (≥ 1), `level`, `category`, typed `inputs`/`outputs`, `config` Zod schema with defaults, `resources`, `sideEffects: boolean`, `suggestNext: string[]`, `lessonUrl?`.

| Type                                                         | Title (en)                         | Level | Inputs → Outputs                         | Default engine → options                                        | Milestone                   |
| ------------------------------------------------------------ | ---------------------------------- | ----- | ---------------------------------------- | --------------------------------------------------------------- | --------------------------- |
| `trigger.manual@1`                                           | Run manually                       | S     | — → workflow inputs                      | form                                                            | M1                          |
| `trigger.schedule@1`                                         | On a schedule                      | S     | — → `run.at`                             | croner (calendar picker)                                        | M2                          |
| `trigger.webhook@1`                                          | Webhook                            | A     | — → body json                            | HTTP                                                            | M2                          |
| `trigger.folder@1`                                           | Watch folder                       | A     | — → file                                 | chokidar                                                        | M2                          |
| `input.text@1` / `input.file@1` / `input.url@1`              | Input                              | S     | — → text / file / text                   | —                                                               | M1                          |
| `ai.prompt@1`                                                | Ask AI                             | S     | text, image? → text                      | default model                                                   | M1                          |
| `ai.rewrite@1` `ai.summarize@1` `ai.translate@1`             | Rewrite / Summarize / Translate    | S     | text \| subtitles → same                 | preset prompts                                                  | M1 (translate subtitles M3) |
| `ai.extract@1`                                               | Extract data                       | S     | text → json                              | structured output; fields defined by form                       | M1                          |
| `ai.classify@1`                                              | Classify                           | S     | text → text (label)                      | labels list                                                     | M1                          |
| `ai.vision@1`                                                | AI looks at image                  | S     | image, text → text \| json               | vision model                                                    | M4                          |
| `ai.agent@1`                                                 | AI Agent (with tools)              | A     | text → text \| json                      | tool-capable model + MCP                                        | M2                          |
| `ai.embed@1` / `ai.search@1`                                 | Embed / Semantic search            | A     | text → json                              | sqlite-vec                                                      | M5                          |
| `cli.claude@1`                                               | Claude Code                        | A     | text, files → text \| json, files        | `claude -p`                                                     | M2                          |
| `cli.codex@1`                                                | Codex                              | A     | same                                     | `codex exec`                                                    | M2                          |
| `cli.agy@1` / `cli.gemini@1`                                 | Antigravity / Gemini CLI           | A     | same                                     | `agy` / `gemini -p`                                             | M2                          |
| `cli.opencode@1`                                             | OpenCode                           | A     | same                                     | `opencode -p`                                                   | M2                          |
| `mcp.tool_call@1`                                            | Call MCP tool                      | A     | json → json \| text                      | hub                                                             | M2                          |
| `mcp.resource_read@1`                                        | Read MCP resource                  | A     | — → text \| json \| file                 | hub                                                             | M2                          |
| `logic.if@1` / `logic.switch@1`                              | If / Switch                        | S     | any → branches                           | form conditions                                                 | M1                          |
| `logic.foreach@1`                                            | For each item                      | S     | list<T> → list<U>                        | child nodes (`parentId`, ADR-0010)                              | M3                          |
| `logic.loop_until@1`                                         | Loop until                         | A     | any → any                                | maxIterations ≤ 50                                              | M4                          |
| `logic.merge@1`                                              | Merge                              | A     | any* → any                               | wait all / first                                                | M3                          |
| `logic.human_review@1`                                       | Human review                       | S     | any → any                                | Studio form / API resume                                        | M3                          |
| `logic.wait@1`                                               | Wait                               | A     | any → any                                | timer                                                           | M4                          |
| `logic.subworkflow@1`                                        | Sub-workflow                       | A     | inputs → outputs                         | engine                                                          | M4                          |
| `data.template@1`                                            | Text template                      | S     | vars → text                              | expr                                                            | M1                          |
| `data.csv_read@1` / `data.csv_write@1` / `data.excel_*@1`    | CSV / Excel                        | S     | file ↔ list<json>                        | SheetJS                                                         | M4                          |
| `data.http@1`                                                | HTTP request                       | A     | json → json \| text \| file              | fetch                                                           | M4                          |
| `data.json_transform@1`                                      | Transform JSON                     | A     | json → json                              | form or JSONata                                                 | M4                          |
| `code.js@1` / `code.python@1`                                | Code                               | A     | any → any                                | QuickJS / subprocess                                            | M4                          |
| `file.save@1` / `file.folder@1` / `file.zip@1`               | Save file / folder / zip           | S     | any → file                               | local                                                           | M1                          |
| `file.s3_upload@1`                                           | Upload to S3/R2                    | A     | file → text (url)                        | S3 API                                                          | M4                          |
| `video.download@1`                                           | Download video from link           | S     | text → video                             | yt-dlp                                                          | M3                          |
| `video.extract_audio@1`                                      | Extract audio                      | S     | video → audio                            | FFmpeg                                                          | M3                          |
| `video.cut@1` `video.concat@1` `video.reframe@1`             | Cut / Join / Change frame (9:16)   | S     | video → video                            | FFmpeg                                                          | M3                          |
| `video.subtitles@1`                                          | Add subtitles                      | S     | video, subtitles → video \| file         | FFmpeg + ASS                                                    | M3                          |
| `video.mux_audio@1`                                          | Put audio into video               | S     | video, audio → video                     | FFmpeg                                                          | M3                          |
| `video.thumbnail@1` / `video.scenes@1`                       | Thumbnail / Scene detect           | A     | video → image / list<json>               | FFmpeg / PySceneDetect                                          | M3                          |
| `video.generate@1`                                           | Generate video                     | A     | text, image? → video                     | provider APIs                                                   | M4                          |
| `audio.separate@1`                                           | Separate voice & music             | S     | audio → audio ×2                         | Demucs (worker)                                                 | M3                          |
| `audio.transcribe@1`                                         | Speech to text                     | S     | audio → subtitles                        | API Whisper (Groq/OpenAI) → faster-whisper, WhisperX, Qwen3-ASR | M3                          |
| `audio.diarize@1`                                            | Who is speaking                    | A     | audio, subtitles → subtitles             | pyannote (HF token)                                             | M3                          |
| `audio.speak@1`                                              | Text to speech                     | S     | text \| subtitles → audio \| list<audio> | Edge-TTS → OpenAI TTS, ElevenLabs, Gemini TTS                   | M3                          |
| `audio.clone_voice@1`                                        | Speak with a cloned voice          | A     | text \| subtitles, audio(ref) → audio    | CosyVoice / F5-TTS / GPT-SoVITS / IndexTTS                      | M3                          |
| `audio.fit_duration@1`                                       | Fit to subtitle timing             | S     | list<audio>, subtitles → audio track     | atempo ≤ 1.25 + shorten loop                                    | M3                          |
| `audio.mix@1`                                                | Mix audio                          | S     | audio ×n → audio                         | FFmpeg loudnorm, sidechaincompress                              | M3                          |
| `image.generate@1`                                           | Generate image                     | S     | text → image \| list<image>              | OpenRouter Image API → OpenAI, Gemini, local                    | M4                          |
| `image.edit@1`                                               | Edit image with words              | S     | image, text → image                      | image-edit model                                                | M4                          |
| `image.remove_bg@1` `image.upscale@1` `image.overlay_text@1` | Remove bg / Upscale / Text overlay | S     | image → image                            | rembg / Real-ESRGAN / sharp                                     | M4                          |
| `image.comfyui@1`                                            | Run ComfyUI workflow               | A     | mapped inputs → image \| video           | user's ComfyUI (`/prompt`, websocket progress, `/view`)         | M4                          |
| `notify.telegram@1` `notify.discord@1` `notify.email@1`      | Notify                             | S     | text, file? → —                          | bot token / webhook / SMTP                                      | M4                          |
| `output.return@1`                                            | Return result                      | S     | any → workflow output                    | —                                                               | M1                          |

**Implemented in M1-13** (`packages/nodes-core`, `CORE_NODES`): `trigger.manual@1` (outputs the run inputs as `inputs: json`), `input.text@1`, `input.file@1` (local path → `FileRef`), `input.url@1`, `ai.prompt@1`, `ai.summarize@1`, `ai.rewrite@1`, `ai.translate@1` (text; subtitles in M3), `ai.extract@1` (fields → strict JSON Schema via `ctx.llm.generateObject`), `ai.classify@1`, `logic.if@1` (outputs `true` / `false`, the other stays inactive), `logic.switch@1` (outputs `case_1`…`case_4` + `otherwise`), `data.template@1`, `file.save@1` (side effect), `output.return@1`. Each node has vi/en/ja title, description, port and field labels in its `i18n.json`.

Simple-mode count target: ~20 visible at once (palette groups collapse the rest by default).

## Converter suggestions (Studio)

| From → To              | Suggested node          |
| ---------------------- | ----------------------- |
| video → audio          | `video.extract_audio@1` |
| audio → subtitles/text | `audio.transcribe@1`    |
| subtitles → audio      | `audio.speak@1`         |
| text → image           | `image.generate@1`      |
| file(csv) → list<json> | `data.csv_read@1`       |
| json → text            | `data.template@1`       |
