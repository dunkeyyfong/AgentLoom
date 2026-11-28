# Spec: Plugin SDK `@agentloom/sdk`

Owner: `packages/sdk`. License: Apache-2.0 (same as core, ADR-0002); must stay permissive. Core nodes are written with this same SDK.

## 1. defineNode

```ts
import { defineNode, z } from "@agentloom/sdk";

export default defineNode({
  type: "audio.normalize",
  version: 1,
  title: { vi: "Chuẩn hoá âm lượng", en: "Normalize loudness", ja: "ラウドネス正規化" },
  description: { vi: "Đưa audio về cùng mức to nhỏ, hợp với YouTube/TikTok", en: "…" },
  category: "audio",
  level: "simple",
  icon: "volume-2", // lucide icon name
  inputs: { audio: { type: "audio", required: true } },
  outputs: { audio: { type: "audio" } },
  config: z.object({
    lufs: z.number().min(-30).max(-5).default(-14).describe("Target LUFS"),
  }),
  configUi: { simple: ["lufs"] }, // fields shown in Simple mode
  resources: [], // e.g. ["gpu"]
  sideEffects: false,
  cacheable: true,
  localOnly: false,
  permissions: { ffmpeg: true },
  suggestNext: ["video.mux_audio@1", "file.save@1"],
  examples: [{ title: { vi: "Video YouTube", en: "YouTube video" }, config: { lufs: -14 } }],
  async run({ inputs, config, ctx }) {
    const out = ctx.files.temp("normalized.wav");
    await ctx.ffmpeg(["-i", inputs.audio.path, "-af", `loudnorm=I=${config.lufs}`, out.path], {
      onProgress: (f) => ctx.progress(f),
    });
    return { audio: out };
  },
  migrate: undefined, // (oldConfig, fromVersion) => newConfig for @2+
});
```

**Containers (ADR-0010).** A type that runs a body of child nodes declares `body: { inputs, outputs }` (port specs, like `inputs`/`outputs`). `body.outputs` are offered to children (For each: `item`, `index`) and `body.inputs` are fed by them (For each: `result`). Body port names must differ from the outer port names.

**Serialized metadata.** The registry sends Studio `NodeDefinitionMeta` (`packages/schema`): every field above except `run`/`migrate`, with the Zod `config` replaced by `configSchema` (its JSON Schema 2020-12). `category` is one of the core groups: `trigger input ai cli mcp logic data code file image audio video notify output`. `permissions` follows `security.md §6`.

Validation at registration: unique `type@version`, i18n has `en` at minimum (warn if `vi`/`ja` missing), `level: "simple"` requires defaults for every config field and no `localOnly`.

## 2. defineProvider

```ts
import { defineProvider } from "@agentloom/sdk";
export default defineProvider({
  id: "my-company-llm",
  kind: "gateway",
  displayName: { en: "My Company LLM" },
  billing: "per_token",
  settings: z.object({ baseUrl: z.string().url(), apiKey: z.string() }),
  create(settings) {
    return { listModels, capabilities, run, healthCheck } satisfies ModelProviderImpl;
  },
});
```

## 3. Python nodes (worker)

```python
from agentloom_worker import node, AudioFile

@node(type="audio.separate_demucs", version=1, resources=["gpu"], level="advanced",
      title={"en": "Separate (Demucs)", "vi": "Tách giọng (Demucs)"})
def separate(audio: AudioFile, model: str = "htdemucs", *, ctx) -> dict:
    vocals, background = run_demucs(audio.path, model, on_progress=ctx.progress)
    return {"vocals": AudioFile(vocals), "background": AudioFile(background)}
```

Python node definitions are exported to the TS registry via the worker's `GET /engines` manifest.

## 4. Packaging & distribution

- npm package `agentloom-plugin-<name>` or `@scope/agentloom-plugin-<name>`; `package.json` field `"agentloom": { "nodes": ["dist/nodes/*.js"], "providers": [...], "permissions": {...}, "minAppVersion": "1.0.0" }`.
- Python plugins: `agentloom.toml` + pip package installed into its own uv venv.
- Registry: GitHub repo `agentloom/registry`, file `plugins.json` (name, npm, repo, description i18n, verified flag). Studio "Discover plugins" reads it.
- Scaffold: `npx create-agentloom-plugin`.

## 5. Testing helpers

`@agentloom/sdk/testing`: `runNode(def, { inputs, config, providers: fake, mcp: fake })` returns outputs + events; `fakeFile(path)`.
