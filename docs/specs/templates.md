# Spec: Templates and lessons content

Location: `templates/<slug>/` containing `workflow.json`, `workflow.offline.json` (if different), `preview.png`, `README.vi.md`, `README.en.md`, and for lessons `lesson.json`.
Every template MUST run on the **Light** variant with only: an API key collected by the wizard, or a logged-in CLI agent, plus base install (FFmpeg auto-downloaded). Offline variants may require the media worker.

## 1. Flagship: Video translate + dub (`video-dub`)

Inputs: `video` (file or link), `target_lang` (default `vi`), `voice_mode` (`preset` | `clone`), `subtitle_mode` (`none` | `soft` | `burn`), `review` (bool, default true).
Outputs: `video` (MP4), `srt`, `project` (json for re-editing).

| #   | Node                                                                                                                                                                 | Light                              | Offline                       |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ----------------------------- |
| 1   | `video.download@1` (skipped if file)                                                                                                                                 | yt-dlp                             | yt-dlp                        |
| 2   | `video.extract_audio@1` → 16 kHz mono + 48 kHz original                                                                                                              | FFmpeg                             | FFmpeg                        |
| 3   | `audio.separate@1` → vocals + background                                                                                                                             | skip; duck original −18 dB instead | Demucs                        |
| 4   | `audio.transcribe@1` (word timestamps, VAD)                                                                                                                          | API Whisper                        | WhisperX large-v3 / Qwen3-ASR |
| 5   | `audio.diarize@1` (optional)                                                                                                                                         | off                                | pyannote                      |
| 6   | `code.js@1` resegment: merge fragments, split > 7 s, keep sentence boundaries                                                                                        | QuickJS                            | QuickJS                       |
| 7   | `logic.foreach@1` batches of 30 → `ai.translate@1` with video context, glossary var, 3 lines before/after; JSON keeps `id`; length target ≈ duration × speaking rate | default model / CLI                | local LLM allowed             |
| 8   | `logic.human_review@1` subtitle table (original/translation, per-line listen)                                                                                        | on if `review`                     | same                          |
| 9   | `audio.speak@1` or `audio.clone_voice@1` per segment (clone ref = cleanest 5–15 s vocals per speaker)                                                                | Edge-TTS                           | CosyVoice / F5-TTS            |
| 10  | `audio.fit_duration@1`: speed ≤ 1.25×, else ask AI to shorten (≤ 2 tries), else pad silence                                                                          | FFmpeg                             | FFmpeg                        |
| 11  | assemble dub track by `startMs`                                                                                                                                      | FFmpeg                             | FFmpeg                        |
| 12  | `audio.mix@1` dub + background, ducking, loudnorm −14…−16 LUFS                                                                                                       | FFmpeg                             | FFmpeg                        |
| 13  | `video.subtitles@1` SRT/ASS soft or burn                                                                                                                             | FFmpeg                             | FFmpeg                        |
| 14  | `video.mux_audio@1` (+ original as track 2 optional)                                                                                                                 | FFmpeg                             | FFmpeg                        |
| 15  | `file.save@1` + optional `notify.*`                                                                                                                                  | —                                  | —                             |

Cache expectation: editing a translation line re-runs from step 9 only.

## 2. Image from idea (`image-from-idea`) — no ComfyUI

idea + style (enum: Photo, Anime, 3D, Flat illustration, Watercolor, Cinematic) + aspect → `ai.extract@1` creates 4 prompt variants (subject, setting, lighting, camera) → `logic.foreach@1` → `image.generate@1` → `ai.vision@1` scores fit (0–10) → pick best → `logic.human_review@1` → `image.upscale@1` → `file.save@1`. Advanced users may swap `image.generate` for `image.comfyui`.

## 3. Gallery (v1.0)

| Slug                    | Chain                                                                                  | Needs              |
| ----------------------- | -------------------------------------------------------------------------------------- | ------------------ |
| `youtube-to-blog`       | download → transcribe → summarize → write article → generate image → save .md          | key or CLI         |
| `long-to-shorts`        | transcribe → AI picks highlights (json timestamps) → cut → reframe 9:16 → subtitles    | FFmpeg + key       |
| `translate-srt`         | read SRT → foreach translate → write SRT                                               | model only         |
| `article-to-podcast`    | MCP fetch → 2-host script → speak (2 voices) → mix                                     | Edge-TTS           |
| `research-report`       | agent + MCP fetch/browser → synthesize → markdown report                               | tool-capable model |
| `fix-issue-with-agents` | issue text → Claude Code fix in repo → Codex review → human review → PR via GitHub MCP | CLI agents         |
| `social-batch`          | CSV topics → foreach caption + image → CSV results                                     | key                |
| `ai-short-film`         | idea → script → shot list → keyframes → image-to-video → join + music                  | image + video APIs |
| `feedback-triage`       | CSV → classify → switch → notify Telegram                                              | model only         |
| `ask-my-docs`           | PDF folder → embed → search → ask AI                                                   | model + embeddings |

## 4. Lessons (`lessons/01-…` to `08-…`)

| #   | Learner builds                            | Concept                      | Auto-check (lesson.json)                                  |
| --- | ----------------------------------------- | ---------------------------- | --------------------------------------------------------- |
| 1   | Input → Ask AI → Save file                | nodes, edges, run            | 3 nodes of those types connected; run succeeded           |
| 2   | add variable into prompt; run single node | expressions, test run        | prompt contains `{{ inputs.` ; a single-node run happened |
| 3   | CSV → For each → caption                  | ForEach, tables              | foreach present; output list length = CSV rows            |
| 4   | Classify → Switch → Notify                | branching                    | switch has ≥ 2 connected branches                         |
| 5   | Generate image + AI score + Human review  | media, human-in-loop         | review node resumed                                       |
| 6   | Video → subtitles → translate → speak     | long pipeline, cache, re-run | a re-run with ≥ 1 cached node                             |
| 7   | Add MCP fetch to an AI Agent              | tools, MCP                   | agent node with ≥ 1 allowed tool executed a tool call     |
| 8   | Publish via MCP; call from Claude Code    | AgentLoom as MCP server      | a run with trigger `mcp` exists                           |

`lesson.json` = `{ id, title, steps: [{ text, check: { kind, params } }] }`; check kinds are implemented in `apps/web/src/lessons/checks.ts`.
