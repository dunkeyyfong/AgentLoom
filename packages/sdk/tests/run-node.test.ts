import { readFile } from "node:fs/promises";
import { type ModelProvider, TEXT_ONLY_CAPABILITIES } from "@agentloom/schema";
import { describe, expect, it } from "vitest";
import { defineNode, z } from "../src/index.js";
import { runNode } from "../src/testing.js";

const def = defineNode({
  type: "test.all",
  version: 1,
  title: { en: "All" },
  description: { en: "Uses every ctx facade" },
  category: "code",
  level: "advanced",
  config: z.object({ secret: z.string().default("TOKEN") }),
  permissions: { secrets: ["TOKEN"] },
  examples: [{ title: "x", config: {} }],
  run: async ({ config, ctx }) => {
    const token = await ctx.secrets.get(config.secret);
    const answer = await ctx.llm.generate({
      messages: [{ role: "user", content: `hi ${ctx.inputs.who}` }],
    });
    ctx.progress(0.5, "half");
    ctx.emit({ type: "log", level: "info", message: "done" });
    const file = await ctx.files.save("../out.txt", answer.text);
    return { token, text: answer.text, file };
  },
});

/** Echoes the last user message (the SDK must not depend on packages/providers). */
const echo: ModelProvider = {
  id: "fake",
  kind: "fake",
  displayName: "fake",
  billing: "free",
  listModels: async () => [],
  capabilities: () => TEXT_ONLY_CAPABILITIES,
  async *run(req) {
    const text = String(req.messages.at(-1)?.content ?? "");
    yield { type: "text-delta", text };
    yield { type: "done", output: text };
  },
  healthCheck: async () => ({ ok: true }),
};

describe("@agentloom/sdk/testing runNode", () => {
  it("gives the node llm, secrets, inputs, files and records events", async () => {
    const r = await runNode(def, {
      provider: echo,
      model: "fake:echo",
      secrets: { TOKEN: "abc" },
      runInputs: { who: "Phong" },
    });
    expect(r.outputs).toMatchObject({ token: "abc", text: "hi Phong" });
    const file = r.outputs.file as { path: string; bytes: number; mime: string };
    expect(file.path.startsWith(r.filesDir)).toBe(true);
    expect(file.path.endsWith("out.txt")).toBe(true);
    expect(file.mime).toBe("text/plain");
    expect(await readFile(file.path, "utf8")).toBe("hi Phong");
    expect(r.events.map((e) => e.type)).toEqual(["node.text_delta", "node.progress", "node.log"]);
  });

  it("reports bad configs, undeclared and missing secrets, and a missing model", async () => {
    await expect(runNode(def, { config: { secret: 1 } })).rejects.toMatchObject({
      code: "NODE_CONFIG_INVALID",
    });
    await expect(runNode(def, { config: { secret: "OTHER" } })).rejects.toMatchObject({
      code: "INTERNAL_ERROR",
    });
    await expect(runNode(def, {})).rejects.toMatchObject({ code: "SECRET_MISSING" });
    await expect(runNode(def, { secrets: { TOKEN: "x" } })).rejects.toMatchObject({
      code: "INTERNAL_ERROR",
    });
  });
});
