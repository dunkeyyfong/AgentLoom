import type {
  ModelProvider,
  ModelProviderResolver,
  ProviderEvent,
  ProviderRequest,
} from "@agentloom/schema";
import { TEXT_ONLY_CAPABILITIES } from "@agentloom/schema";
import { afterEach, describe, expect, it } from "vitest";
import { edge, node, workflow } from "./fixtures/build.js";
import { type Harness, harness } from "./fixtures/runtime.js";

const schema = {
  type: "object",
  properties: { city: { type: "string" }, temp: { type: "number" } },
  required: ["city", "temp"],
  additionalProperties: false,
};

/** Models answer from a script; `native` claims JSON-schema output. Every request is recorded. */
const requests: ProviderRequest[] = [];
const scripts: Record<string, string[]> = {
  native: ['{"city":"Huế","temp":28}'],
  fenced: ['Here it is:\n```json\n{"city":"Hà Nội","temp":20}\n```'],
  repair: ['{"city":"Đà Lạt"}', "still wrong", '{"city":"Đà Lạt","temp":17}'],
  never: ['{"city":1}', '{"city":2}', '{"city":3}'],
};
const fake: ModelProvider = {
  id: "fake",
  kind: "fake",
  displayName: "fake",
  billing: "free",
  listModels: async () => [],
  capabilities: (m) => ({ ...TEXT_ONLY_CAPABILITIES, jsonSchema: m === "native" }),
  async *run(req) {
    requests.push(req);
    const answers = scripts[req.model] ?? [];
    const turn = requests.filter((r) => r.model === req.model).length - 1;
    const text = answers[Math.min(turn, answers.length - 1)] ?? "";
    yield { type: "text-delta", text } as ProviderEvent;
    yield { type: "usage", inTokens: 10, outTokens: 5, costUsd: 0.001 } as ProviderEvent;
    yield { type: "done", output: text } as ProviderEvent;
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
  requests.length = 0;
  await h.close();
});

async function extract(ref: string, s: unknown = schema) {
  h = harness({ providers, cache: undefined as never });
  h.engine = h.newEngine({ providers, cache: undefined as never });
  const doc = workflow({
    nodes: [
      node("src", "input.text@1", { config: { value: "Thời tiết Huế 28 độ" } }),
      {
        ...node("ex", "ai.extract@1", { x: 1, config: { schema: s as never } }),
        provider: { ref },
        retry: { max: 0 },
      },
    ],
    edges: [edge("e1", "src.text", "ex.text")],
    outputs: [
      { key: "data", type: "json", from: "{{ nodes.ex.output.data }}" },
      { key: "attempts", type: "json", from: "{{ nodes.ex.output.attempts }}" },
    ],
  });
  h.save(doc);
  const { runId } = await h.engine.start({ workflowId: doc.id, inputs: {}, trigger: "api" });
  await h.engine.drain();
  return { runId, run: await h.store.getRun(runId) };
}

describe("ctx.llm.generateObject (execution-engine §5)", () => {
  it("uses native JSON-schema output when the model supports it", async () => {
    const { run } = await extract("fake:native");
    expect(run).toMatchObject({
      status: "succeeded",
      outputs: { data: { city: "Huế", temp: 28 }, attempts: 1 },
    });
    expect(requests[0]?.outputSchema).toEqual(schema);
    expect(requests[0]?.system).toBeUndefined();
  });

  it("prompts with the schema and parses (code fence) when it is not native", async () => {
    const { run } = await extract("fake:fenced");
    expect(run?.outputs).toEqual({ data: { city: "Hà Nội", temp: 20 }, attempts: 1 });
    expect(requests[0]?.outputSchema).toBeUndefined();
    expect(requests[0]?.system).toContain("JSON Schema:");
  });

  it("repairs up to two times, sending back the validation errors", async () => {
    const { runId, run } = await extract("fake:repair");
    expect(run?.outputs).toEqual({ data: { city: "Đà Lạt", temp: 17 }, attempts: 3 });
    expect(requests).toHaveLength(3);
    const second = requests[1]?.messages ?? [];
    expect(second.at(-2)).toEqual({ role: "assistant", content: '{"city":"Đà Lạt"}' });
    expect(second.at(-1)?.content).toContain("must have required property 'temp'");
    expect(requests[2]?.messages.at(-1)?.content).toContain("not valid JSON");
    const warnings = (await h.store.listEvents(runId)).filter((e) => e.type === "node.log");
    expect(warnings).toHaveLength(2);
  });

  it("fails with PROVIDER_INVALID_OUTPUT after three wrong answers", async () => {
    const { run } = await extract("fake:never");
    expect(requests).toHaveLength(3);
    expect(run).toMatchObject({ status: "failed", errorCode: "PROVIDER_INVALID_OUTPUT" });
  });

  it("fails with INTERNAL_ERROR on an invalid schema, before calling the model", async () => {
    const { run } = await extract("fake:native", { type: "nonsense" });
    expect(run).toMatchObject({ status: "failed", errorCode: "INTERNAL_ERROR" });
    expect(requests).toHaveLength(0);
  });

  it("falls back to the next model when one cannot produce valid output", async () => {
    h = harness({ providers, cache: undefined as never });
    h.engine = h.newEngine({ providers, cache: undefined as never });
    const doc = workflow({
      nodes: [
        node("src", "input.text@1", { config: { value: "x" } }),
        {
          ...node("ex", "ai.extract@1", { x: 1, config: { schema: schema as never } }),
          provider: { ref: "fake:never", fallback: ["fake:native"] },
          retry: { max: 0 },
        },
      ],
      edges: [edge("e1", "src.text", "ex.text")],
    });
    h.save(doc);
    const { runId } = await h.engine.start({ workflowId: doc.id, inputs: {}, trigger: "api" });
    await h.engine.drain();
    expect((await h.store.getRun(runId))?.status).toBe("succeeded");
    expect(h.calls).toEqual(["src", "ex@fake:never", "ex@fake:native"]);
  });
});
