import { sqliteSchema } from "@agentloom/db";
import type { ModelProvider, ModelProviderResolver, ProviderEvent } from "@agentloom/schema";
import { AgentLoomError, TEXT_ONLY_CAPABILITIES } from "@agentloom/schema";
import { asc, eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { edge, node, workflow } from "./fixtures/build.js";
import { type Harness, harness } from "./fixtures/runtime.js";

/** In-test provider (the engine never imports packages/providers). */
const scripts: Record<string, (text: string) => unknown[]> = {
  echo: (text) => [
    { type: "log", level: "info", message: "thinking" },
    { type: "text-delta", text: text.slice(0, 2) },
    { type: "text-delta", text: text.slice(2) },
    { type: "usage", inTokens: 4, outTokens: 2, costUsd: 0.01 },
    { type: "done", output: text },
  ],
  bad: () => [{ type: "text-delta" }],
  nodone: () => [{ type: "text-delta", text: "half" }],
};
const fake: ModelProvider = {
  id: "fake",
  kind: "fake",
  displayName: "fake",
  billing: "free",
  listModels: async () => [],
  capabilities: () => TEXT_ONLY_CAPABILITIES,
  async *run(req, signal) {
    if (req.model === "down") {
      throw new AgentLoomError({ code: "PROVIDER_UNAVAILABLE", message: "down" });
    }
    const content = req.messages.at(-1)?.content;
    for (const e of scripts[req.model]?.(typeof content === "string" ? content : "") ?? []) {
      if (signal.aborted) throw signal.reason;
      yield e as ProviderEvent;
    }
  },
  healthCheck: async () => ({ ok: true }),
};
const providers: ModelProviderResolver = {
  resolve: (ref) => {
    const [id, model] = ref.split(":");
    return id === "fake" && model ? { provider: fake, model } : undefined;
  },
};

let h: Harness;
afterEach(async () => {
  await h.close();
});

const ask = (provider: { ref: string; fallback?: string[] } | undefined) =>
  workflow({
    nodes: [
      node("src", "input.text@1", { config: { value: "Xin chào" } }),
      {
        ...node("ask", "ai.ask@1", { x: 1 }),
        ...(provider ? { provider } : {}),
        retry: { max: 0 },
      },
    ],
    edges: [edge("e1", "src.text", "ask.text")],
    outputs: [
      { key: "text", type: "text", from: "{{ nodes.ask.output.text }}" },
      { key: "usage", type: "json", from: "{{ nodes.ask.output.usage }}" },
    ],
  });

async function run(doc: ReturnType<typeof workflow>) {
  h = harness({ providers, cache: undefined as never });
  h.engine = h.newEngine({ providers, cache: undefined as never });
  h.save(doc);
  const { runId } = await h.engine.start({ workflowId: doc.id, inputs: {}, trigger: "api" });
  await h.engine.drain();
  return runId;
}

const attempts = (runId: string) =>
  h.db.db
    .select()
    .from(sqliteSchema.nodeRuns)
    .where(eq(sqliteSchema.nodeRuns.runId, runId))
    .orderBy(asc(sqliteSchema.nodeRuns.attempt))
    .all()
    .filter((r) => r.nodeId === "ask");

describe("ctx.llm (execution-engine §3)", () => {
  it("generates through ctx.model and streams text and logs as run events", async () => {
    const runId = await run(ask({ ref: "fake:echo" }));
    expect(await h.store.getRun(runId)).toMatchObject({
      status: "succeeded",
      outputs: { text: "Xin chào", usage: { inTokens: 4, outTokens: 2, costUsd: 0.01 } },
    });
    const events = await h.store.listEvents(runId);
    expect(
      events.filter((e) => e.type === "node.text_delta").map((e) => "text" in e && e.text),
    ).toEqual(["Xi", "n chào"]);
    expect(events).toContainEqual(
      expect.objectContaining({ type: "node.log", level: "info", message: "thinking" }),
    );
    expect(attempts(runId)[0]?.providerUsed).toBe("fake:echo");
  });

  it.each([
    ["a failing model", "fake:down"],
    ["a model with no provider set up", "nowhere:x"],
  ])("falls back from %s to the next model", async (_name, primary) => {
    const runId = await run(ask({ ref: primary, fallback: ["fake:echo"] }));
    expect(h.calls).toEqual(["src", `ask@${primary}`, "ask@fake:echo"]);
    expect(attempts(runId).map((r) => [r.status, r.providerUsed])).toEqual([
      ["failed", primary],
      ["succeeded", "fake:echo"],
    ]);
  });

  it.each([
    ["fake:bad", "PROVIDER_INVALID_OUTPUT"],
    ["fake:nodone", "PROVIDER_INVALID_OUTPUT"],
    ["nowhere:x", "PROVIDER_UNAVAILABLE"],
  ])("fails %s with %s", async (ref, code) => {
    const runId = await run(ask({ ref }));
    expect(await h.store.getRun(runId)).toMatchObject({ status: "failed", errorCode: code });
  });

  it("fails a node without a provider that calls ctx.llm", async () => {
    const runId = await run(ask(undefined));
    expect(await h.store.getRun(runId)).toMatchObject({
      status: "failed",
      errorCode: "INTERNAL_ERROR",
    });
  });

  it("is unavailable when the engine has no providers", async () => {
    h = harness({ cache: undefined as never });
    h.engine = h.newEngine({ cache: undefined as never });
    const doc = ask({ ref: "fake:echo" });
    h.save(doc);
    const { runId } = await h.engine.start({ workflowId: doc.id, inputs: {}, trigger: "api" });
    await h.engine.drain();
    expect(await h.store.getRun(runId)).toMatchObject({
      status: "failed",
      errorCode: "PROVIDER_UNAVAILABLE",
    });
  });

  it("gives an AI node without a provider the default model", async () => {
    const doc = { ...ask(undefined), defaults: { model: "fake:echo" } };
    const runId = await run(doc as never);
    expect(await h.store.getRun(runId)).toMatchObject({
      status: "succeeded",
      outputs: { text: "Xin chào" },
    });
    expect(attempts(runId)[0]?.providerUsed).toBe("fake:echo");
  });
});
