import { readFileSync } from "node:fs";
import type { ProviderEvent, ProviderRequest } from "@agentloom/schema";
import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createOpenAiCompatibleProvider } from "../../../src/adapters/openai-compatible/provider.js";

const BASE = "https://gateway.test/v1";
const KEY = "sk-test-SECRETSECRET1234";
const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const sse = (body: string, init: ResponseInit = {}) =>
  new HttpResponse(body, {
    ...init,
    headers: { "content-type": "text/event-stream", ...init.headers },
  });

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const provider = (extra = {}) =>
  createOpenAiCompatibleProvider({
    id: "gw",
    kind: "gateway",
    displayName: "Test gateway",
    billing: "per_token",
    baseUrl: `${BASE}/`,
    apiKey: KEY,
    headers: { "x-title": "AgentLoom" },
    now: () => Date.parse("2026-11-29T10:00:00Z"),
    readFile: async () => new Uint8Array([1, 2, 3]),
    ...extra,
  });

const req = (extra: Partial<ProviderRequest> = {}): ProviderRequest => ({
  model: "google/gemini-2.5-flash",
  messages: [{ role: "user", content: "Chào" }],
  ...extra,
});

async function collect(it: AsyncIterable<ProviderEvent>, signal?: AbortSignal) {
  const out: ProviderEvent[] = [];
  for await (const e of it) {
    out.push(e);
    void signal;
  }
  return out;
}

/** Captures the request the adapter sends, answering with `body`. */
function answer(body: string, init: ResponseInit = {}) {
  const seen: { body?: unknown; headers?: Headers } = {};
  server.use(
    http.post(`${BASE}/chat/completions`, async ({ request }) => {
      seen.body = await request.json();
      seen.headers = request.headers;
      return sse(body, init);
    }),
  );
  return seen;
}

describe("OpenAI-compatible adapter: run", () => {
  it("streams text deltas, usage with cost, and exactly one done", async () => {
    const seen = answer(fixture("text-stream.sse"));
    const events = await collect(
      provider().run(
        req({ system: "Be kind", temperature: 0.2, maxTokens: 50 }),
        new AbortController().signal,
      ),
    );
    expect(events).toEqual([
      { type: "text-delta", text: "Xin " },
      { type: "text-delta", text: "chào" },
      { type: "usage", inTokens: 12, outTokens: 3, costUsd: 0.00042 },
      { type: "done", output: "Xin chào" },
    ]);
    expect(seen.body).toEqual({
      model: "google/gemini-2.5-flash",
      messages: [
        { role: "system", content: "Be kind" },
        { role: "user", content: "Chào" },
      ],
      stream: true,
      stream_options: { include_usage: true },
      temperature: 0.2,
      max_tokens: 50,
    });
    expect(seen.headers?.get("authorization")).toBe(`Bearer ${KEY}`);
    expect(seen.headers?.get("x-title")).toBe("AgentLoom");
  });

  it("collects streamed tool calls and maps tools, structured output and history", async () => {
    const seen = answer(fixture("tool-call.sse"));
    const file = {
      kind: "file",
      id: "f",
      path: "/cat.png",
      mime: "image/png",
      bytes: 3,
      sha256: "a".repeat(64),
    } as const;
    const events = await collect(
      provider().run(
        req({
          tools: [
            { name: "search", description: "Web search", inputSchema: { type: "object" } },
            { name: "clock", inputSchema: {} },
          ],
          outputSchema: { type: "object", properties: { answer: { type: "string" } } },
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: "What is this?" },
                { type: "image", file },
              ],
            },
            {
              role: "assistant",
              content: "",
              toolCalls: [{ id: "c0", name: "search", args: { q: "x" } }],
            },
            { role: "tool", content: "found", toolCallId: "c0" },
          ],
        }),
        new AbortController().signal,
      ),
    );
    expect(events).toEqual([
      { type: "tool-call", id: "call_a", name: "search", args: { q: "mèo" } },
      { type: "tool-call", id: "call_b", name: "clock", args: {} },
      { type: "usage", inTokens: 20, outTokens: 8 },
      { type: "done", output: "" },
    ]);
    expect(seen.body).toMatchObject({
      tools: [
        {
          type: "function",
          function: { name: "search", description: "Web search", parameters: { type: "object" } },
        },
        { type: "function", function: { name: "clock", parameters: {} } },
      ],
      response_format: { type: "json_schema", json_schema: { name: "output", strict: true } },
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "What is this?" },
            { type: "image_url", image_url: { url: "data:image/png;base64,AQID" } },
          ],
        },
        {
          role: "assistant",
          content: null,
          tool_calls: [
            { id: "c0", type: "function", function: { name: "search", arguments: '{"q":"x"}' } },
          ],
        },
        { role: "tool", tool_call_id: "c0", content: "found" },
      ],
    });
  });

  it("accepts a stream that finished without [DONE]", async () => {
    answer(fixture("no-done-but-finished.sse"));
    const events = await collect(provider().run(req(), new AbortController().signal));
    expect(events.at(-1)).toEqual({ type: "done", output: "ok" });
  });

  it.each([
    ["cut-off.sse", "ended before it finished"],
    ["malformed.sse", "not JSON"],
    ["wrong-shape.sse", "unexpected shape"],
    ["bad-tool-args.sse", "arguments are not JSON"],
  ])("rejects %s as PROVIDER_INVALID_OUTPUT", async (name, why) => {
    answer(fixture(name));
    await expect(
      collect(provider().run(req(), new AbortController().signal)),
    ).rejects.toMatchObject({
      code: "PROVIDER_INVALID_OUTPUT",
      message: expect.stringContaining(why),
    });
  });

  it("maps an error sent inside the stream", async () => {
    answer(fixture("mid-stream-error.sse"));
    await expect(
      collect(provider().run(req(), new AbortController().signal)),
    ).rejects.toMatchObject({
      code: "PROVIDER_UNAVAILABLE",
      message: expect.stringContaining("upstream overloaded"),
    });
  });

  it.each([
    [
      401,
      {},
      '{"error":{"message":"No auth credentials found"}}',
      "PROVIDER_AUTH",
      false,
      undefined,
    ],
    [403, {}, "forbidden", "PROVIDER_AUTH", false, undefined],
    [402, {}, '{"error":{"message":"Payment required"}}', "PROVIDER_QUOTA", false, undefined],
    [400, {}, '{"error":{"message":"Insufficient credits"}}', "PROVIDER_QUOTA", false, undefined],
    [
      429,
      { "retry-after": "7" },
      '{"error":{"message":"slow down"}}',
      "PROVIDER_RATE_LIMIT",
      true,
      7000,
    ],
    [
      429,
      { "retry-after": "Sun, 29 Nov 2026 10:00:30 GMT" },
      "busy",
      "PROVIDER_RATE_LIMIT",
      true,
      30_000,
    ],
    [
      429,
      { "retry-after": "Sun, 29 Nov 2026 09:00:00 GMT" },
      "busy",
      "PROVIDER_RATE_LIMIT",
      true,
      undefined,
    ],
    [
      429,
      {},
      '{"error":{"code":"insufficient_quota","message":"You exceeded your quota"}}',
      "PROVIDER_QUOTA",
      false,
      undefined,
    ],
    [408, {}, "timeout", "PROVIDER_TIMEOUT", true, undefined],
    [504, {}, "gateway timeout", "PROVIDER_TIMEOUT", true, undefined],
    [503, {}, "<html>down</html>", "PROVIDER_UNAVAILABLE", true, undefined],
    [404, {}, '{"error":{"message":"model not found"}}', "PROVIDER_UNAVAILABLE", false, undefined],
  ])(
    "maps HTTP %i to the spec error",
    async (status, headers, body, code, retryable, retryAfterMs) => {
      answer(body, { status, headers });
      const err = await collect(provider().run(req(), new AbortController().signal)).catch(
        (e: unknown) => e,
      );
      expect(err).toMatchObject({ code, retryable, details: { providerId: "gw", status } });
      expect((err as { details: Record<string, unknown> }).details.retryAfterMs).toBe(retryAfterMs);
    },
  );

  it("never puts the API key in an error message", async () => {
    answer(`{"error":{"message":"bad key ${KEY} and Bearer abc.def-ghi and sk-otherkey123456"}}`, {
      status: 401,
    });
    const err = (await collect(provider().run(req(), new AbortController().signal)).catch(
      (e: unknown) => e,
    )) as Error;
    expect(err.message).not.toContain(KEY);
    expect(err.message).not.toContain("abc.def-ghi");
    expect(err.message).not.toContain("sk-otherkey");
    expect(err.message).toContain("••••");
  });

  it("maps a network failure to PROVIDER_UNAVAILABLE (network)", async () => {
    server.use(http.post(`${BASE}/chat/completions`, () => HttpResponse.error()));
    await expect(
      collect(provider().run(req(), new AbortController().signal)),
    ).rejects.toMatchObject({
      code: "PROVIDER_UNAVAILABLE",
      errorClass: "network",
      retryable: true,
    });
  });

  it("rethrows the abort reason instead of a provider error", async () => {
    server.use(http.post(`${BASE}/chat/completions`, () => sse(fixture("text-stream.sse"))));
    const controller = new AbortController();
    const reason = new Error("cancelled by the engine");
    controller.abort(reason);
    await expect(collect(provider().run(req(), controller.signal))).rejects.toBe(reason);
  });

  it("rethrows the abort reason when cancelled mid-stream", async () => {
    const controller = new AbortController();
    const reason = new Error("timeout");
    const encoder = new TextEncoder();
    server.use(
      http.post(`${BASE}/chat/completions`, () => {
        const stream = new ReadableStream({
          start(c) {
            c.enqueue(
              encoder.encode('data: {"choices":[{"index":0,"delta":{"content":"a"}}]}\n\n'),
            );
          },
        });
        return new HttpResponse(stream, { headers: { "content-type": "text/event-stream" } });
      }),
    );
    const events: ProviderEvent[] = [];
    await expect(
      (async () => {
        for await (const e of provider().run(req(), controller.signal)) {
          events.push(e);
          controller.abort(reason);
        }
      })(),
    ).rejects.toBe(reason);
    expect(events).toEqual([{ type: "text-delta", text: "a" }]);
  });
});

describe("OpenAI-compatible adapter: models and health", () => {
  it("reads OpenRouter model metadata, keeping unknown capabilities false", async () => {
    server.use(
      http.get(`${BASE}/models`, () =>
        HttpResponse.json(JSON.parse(fixture("models-openrouter.json"))),
      ),
    );
    const p = provider();
    expect(p.capabilities("google/gemini-2.5-flash").vision).toBe(false); // nothing known yet
    const models = await p.listModels();
    expect(models[0]).toEqual({
      id: "google/gemini-2.5-flash",
      name: "Google: Gemini 2.5 Flash",
      caps: {
        text: true,
        vision: true,
        tools: true,
        jsonSchema: true,
        imageOut: false,
        imageEdit: false,
        audioIn: true,
        audioOut: false,
        embeddings: false,
        contextTokens: 1048576,
      },
      pricing: { inPerMTok: 0.3, outPerMTok: 2.5, perImage: 0.001238 },
    });
    expect(models[1]).toEqual({
      id: "some/plain-model",
      name: "some/plain-model",
      caps: expect.objectContaining({ text: true, vision: false, tools: false }),
    });
    expect(p.capabilities("google/gemini-2.5-flash").tools).toBe(true);
  });

  it("reads a plain OpenAI-style list (Ollama, LM Studio, vLLM)", async () => {
    server.use(
      http.get(`${BASE}/models`, () =>
        HttpResponse.json(JSON.parse(fixture("models-ollama.json"))),
      ),
    );
    expect((await provider().listModels()).map((m) => m.id)).toEqual(["qwen3:14b"]);
  });

  it.each([
    ["not JSON", () => new HttpResponse("<html/>", { headers: { "content-type": "text/html" } })],
    ["wrong shape", () => HttpResponse.json({ models: [] })],
  ])("rejects a model list that is %s", async (_name, reply) => {
    server.use(http.get(`${BASE}/models`, reply));
    await expect(provider().listModels()).rejects.toMatchObject({
      code: "PROVIDER_INVALID_OUTPUT",
    });
  });

  it("reports health: ok with latency, or the mapped error", async () => {
    let t = 0;
    const p = provider({ now: () => (t += 25) });
    server.use(http.get(`${BASE}/models`, () => HttpResponse.json({ data: [] })));
    expect(await p.healthCheck()).toEqual({ ok: true, latencyMs: 25 });
    server.use(http.get(`${BASE}/models`, () => new HttpResponse("nope", { status: 401 })));
    expect(await p.healthCheck(new AbortController().signal)).toMatchObject({
      ok: false,
      error: { code: "PROVIDER_AUTH" },
    });
  });

  it("reports a health-check timeout as unavailable", async () => {
    server.use(http.get(`${BASE}/models`, () => new Promise<Response>(() => {})));
    const result = await provider({ healthTimeoutMs: 20 }).healthCheck();
    expect(result).toMatchObject({ ok: false, error: { code: "PROVIDER_UNAVAILABLE" } });
  });

  it("works without an API key (local servers)", async () => {
    const seen = answer(fixture("text-stream.sse"));
    const local = createOpenAiCompatibleProvider({
      id: "ollama",
      kind: "local",
      displayName: "Ollama",
      billing: "on_device",
      baseUrl: BASE,
    });
    await collect(local.run(req(), new AbortController().signal));
    expect(seen.headers?.get("authorization")).toBeNull();
  });
});
