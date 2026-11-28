# Spec: Code-first SDK `@agentloom/core` and Agents

Owner package: `packages/core`. Inspired by Mastra's ergonomics (agents, workflows with `.then()/.branch()/.parallel()`, memory, server, client SDK). Ergonomics only: everything is our own code on top of `packages/engine`, no Mastra dependency (ADR-0006, Accepted).

## 1. Project layout for code users

```
my-app/
  agentloom.config.ts      # export default new AgentLoom({...})
  src/agentloom/workflows/*.ts
  src/agentloom/agents/*.ts
```

`agentloom dev` loads `agentloom.config.ts`, starts the server on 4777 with Studio showing code-defined workflows (read-only canvas) and agents (chat playground), hot reloads on change.

## 2. Workflows

```ts
import { defineWorkflow, z } from "@agentloom/core";
import { video, audio, ai, logic } from "@agentloom/nodes";

export const dub = defineWorkflow({
  id: "video_dub_vi",
  name: "Dịch video sang tiếng Việt",
  input: z.object({ url: z.string().url(), targetLang: z.string().default("vi") }),
  output: z.object({ video: z.custom<FileRef>(), srt: z.custom<FileRef>() }),
})
  .then("download", video.download({ url: ({ input }) => input.url }))
  .then("asr", audio.transcribe({ engine: "api" }))
  .forEach("translate", ({ steps }) => steps.asr.segments, ai.translate({ batchSize: 30 }), {
    concurrency: 1,
  })
  .branch(({ input }) => input.targetLang === "vi", {
    true: (w) => w.then("tts", audio.speak({ voice: "vi-VN-HoaiMyNeural" })),
    false: (w) => w.then("tts", audio.speak({ voice: "auto" })),
  })
  .parallel({ subs: video.writeSubtitles(), mix: audio.mix() })
  .then("mux", video.muxAudio())
  .output(({ steps }) => ({ video: steps.mux.video, srt: steps.subs.srt }))
  .commit();
```

Rules:

- The builder compiles to the **same** `Workflow` JSON (`workflow-schema.md`) → `toJSON()`; node factories from `@agentloom/nodes` are the same node types as Studio (`audio.transcribe@1`, …).
- Inline functions (`({ input }) => input.url`) compile to expressions when trivially mappable; otherwise to a `code.js@1` node (QuickJS) with the function source — documented limitation: closures over outer variables are not allowed (lint rule + runtime error `CODE_CLOSURE_UNSUPPORTED`).
- Custom steps: `step("name", async ({ input, steps, ctx }) => {...}, { input: zSchema, output: zSchema })` → registered as an inline node type `inline.<workflowId>.<name>@1` (code-first only, not editable in Studio).

## 3. Agents

```ts
import { defineAgent } from "@agentloom/core";

export const support = defineAgent({
  id: "support-bot",
  name: "CSKH",
  instructions: "Bạn là nhân viên CSKH của cửa hàng... Trả lời ngắn, lịch sự.",
  model: "openrouter:google/gemini-2.5-flash",
  fallbackModels: ["ollama:qwen3:14b"],
  tools: {
    mcp: { servers: ["shop-db"], approval: "auto" },
    workflows: [dub], // exposed as tools with the workflow input schema
    agents: [], // sub-agents as tools
  },
  memory: {
    lastMessages: 20,
    summarizeAfter: 40, // messages; older ones summarized into thread.summary
    semanticRecall: { topK: 4, scope: "resource" }, // sqlite-vec / pgvector
    workingMemory: {
      schema: z.object({ customerName: z.string().optional(), orderId: z.string().optional() }),
    },
  },
  knowledge: [
    { kind: "folder", path: "./docs/faq" },
    { kind: "url", url: "https://example.com/policy" },
  ],
  guardrails: {
    maxToolSteps: 8,
    blockedTopics: ["giá của đối thủ"],
    handoff: { when: "uncertain", message: "Mình chuyển bạn sang nhân viên nhé." },
  },
});
```

- Agents are stored as versioned JSON (`agents` table) — Studio's Agent page edits the same structure.
- `agent.generate(messages, { threadId, resourceId, outputSchema })` / `agent.stream(...)` → `ProviderEvent`-like stream.
- Memory semantics:
  - Thread = conversation (`threadId`); resource = end user (`resourceId`).
  - Context = instructions + working memory + thread summary + semantic recalls + last N messages.
  - Working memory updated via an internal tool `update_working_memory` validated by the schema.
- Knowledge (RAG): chunk (≈ 800 tokens, 100 overlap), embed with the configured embedding model, store in `embeddings`; retrieved chunks cited as `[n]` with source.
- Evals: `defineEval({ agent | workflow, dataset: [{ input, expected? }], scorers: ["llm-judge:helpfulness", "exact", custom] })`; `agentloom eval` prints a table and stores results to compare versions.

## 4. The AgentLoom instance

```ts
import { AgentLoom } from "@agentloom/core";
export const loom = new AgentLoom({
  workflows: { dub },
  agents: { support },
  storage: process.env.DATABASE_URL ?? "sqlite:./agentloom.db",
  files: process.env.S3_BUCKET
    ? { kind: "s3", bucket: process.env.S3_BUCKET }
    : { kind: "local", dir: "./.agentloom/files" },
  providers: { openrouter: { apiKey: process.env.OPENROUTER_API_KEY } },
  mcp: { servers: { "shop-db": { transport: "http", url: process.env.SHOP_MCP_URL! } } },
});

// Embedded in an existing backend:
const { runId } = await loom.workflows.dub.start({ url, targetLang: "vi" });
for await (const ev of loom.runs.events(runId)) {
  /* RunEvent */
}
const reply = await loom.agents.support.generate([{ role: "user", content: "Đơn của tôi đâu?" }], {
  threadId,
  resourceId: userId,
});

// Or serve it:
loom.serve({ port: 4777, studio: process.env.NODE_ENV !== "production" }); // same routes as apps/server
// Or mount into Hono/Express/Next.js:
app.route("/agentloom", loom.honoApp());
```

## 5. Export from Studio

`agentloom export ./wf.json --ts > src/agentloom/workflows/my-flow.ts` produces builder code; round-trip test: `toJSON(export(json))` equals the original modulo positions/ui.

## 6. Non-goals (v1.0)

- Editing code workflows on the canvas.
- Python code-first SDK (Python gets an API client only).
