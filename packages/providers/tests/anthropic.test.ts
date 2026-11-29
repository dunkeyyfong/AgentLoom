import { readFileSync } from "node:fs";
import type { ProviderEvent, ProviderRequest } from "@agentloom/schema";
import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createAnthropicProvider } from "../src/adapters/anthropic.js";

const BASE = "https://anthropic.test/v1";
const KEY = "sk-ant-api03-SECRETSECRETSECRET";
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

const provider = () =>
  createAnthropicProvider({
    apiKey: KEY,
    baseUrl: BASE,
    now: () => Date.parse("2026-11-29T10:00:00Z"),
    readFile: async () => new Uint8Array([1, 2, 3]),
  });
const req = (extra: Partial<ProviderRequest> = {}): ProviderRequest => ({
  model: "claude-sonnet-4-5",
  messages: [{ role: "user", content: "Chào" }],
  ...extra,
});
async function collect(it: AsyncIterable<ProviderEvent>) {
  const out: ProviderEvent[] = [];
  for await (const e of it) out.push(e);
  return out;
}
function answer(body: string, init: ResponseInit = {}) {
  const seen: { body?: unknown; headers?: Headers } = {};
  server.use(
    http.post(`${BASE}/messages`, async ({ request }) => {
      seen.body = await request.json();
      seen.headers = request.headers;
      return sse(body, init);
    }),
  );
  return seen;
}
const run = (r = req()) => collect(provider().run(r, new AbortController().signal));

describe("Anthropic adapter", () => {
  it("streams text, usage and one done; sends the auth headers and max_tokens", async () => {
    const seen = answer(fixture("anthropic-text.sse"));
    expect(await run()).toEqual([
      { type: "text-delta", text: "Xin " },
      { type: "text-delta", text: "chào" },
      { type: "usage", inTokens: 25, outTokens: 4 },
      { type: "done", output: "Xin chào" },
    ]);
    expect(seen.headers?.get("x-api-key")).toBe(KEY);
    expect(seen.headers?.get("anthropic-version")).toBe("2023-06-01");
    expect(seen.body).toEqual({
      model: "claude-sonnet-4-5",
      max_tokens: 4096,
      stream: true,
      messages: [{ role: "user", content: [{ type: "text", text: "Chào" }] }],
    });
  });

  it("collects tool use and maps system, images, tool calls, tool results and tools", async () => {
    const seen = answer(fixture("anthropic-tool.sse"));
    const file = {
      kind: "file",
      id: "f",
      path: "/a.png",
      mime: "image/png",
      bytes: 3,
      sha256: "a".repeat(64),
    } as const;
    const events = await run(
      req({
        system: "Be brief",
        maxTokens: 200,
        temperature: 0,
        outputSchema: { type: "object" }, // not native on Anthropic: not sent
        tools: [{ name: "weather", description: "Weather now", inputSchema: { type: "object" } }],
        messages: [
          { role: "system", content: "Answer in Vietnamese" },
          { role: "user", content: "Thời tiết?" },
          { role: "user", content: [{ type: "image", file }] },
          {
            role: "assistant",
            content: "Checking",
            toolCalls: [{ id: "toolu_0", name: "weather", args: { city: "Huế" } }],
          },
          { role: "tool", content: "28°C", toolCallId: "toolu_0" },
        ],
      }),
    );
    expect(events).toEqual([
      { type: "text-delta", text: "Let me check." },
      { type: "tool-call", id: "toolu_1", name: "weather", args: { city: "Hà Nội" } },
      { type: "usage", inTokens: 40, outTokens: 30 },
      { type: "done", output: "Let me check." },
    ]);
    expect(seen.body).toEqual({
      model: "claude-sonnet-4-5",
      max_tokens: 200,
      stream: true,
      temperature: 0,
      system: "Be brief\n\nAnswer in Vietnamese",
      tools: [{ name: "weather", description: "Weather now", input_schema: { type: "object" } }],
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "Thời tiết?" },
            { type: "image", source: { type: "base64", media_type: "image/png", data: "AQID" } },
          ],
        },
        {
          role: "assistant",
          content: [
            { type: "text", text: "Checking" },
            { type: "tool_use", id: "toolu_0", name: "weather", input: { city: "Huế" } },
          ],
        },
        {
          role: "user",
          content: [{ type: "tool_result", tool_use_id: "toolu_0", content: "28°C" }],
        },
      ],
    });
  });

  it.each([
    ["anthropic-overloaded.sse", "PROVIDER_UNAVAILABLE", "Overloaded"],
    ["anthropic-cut.sse", "PROVIDER_INVALID_OUTPUT", "message_stop"],
    ["anthropic-bad.sse", "PROVIDER_INVALID_OUTPUT", "unexpected shape"],
    ["anthropic-bad-tool.sse", "PROVIDER_INVALID_OUTPUT", "not JSON"],
  ])("fails %s with %s", async (name, code, text) => {
    answer(fixture(name));
    await expect(run()).rejects.toMatchObject({ code, message: expect.stringContaining(text) });
  });

  it.each([
    [
      401,
      {},
      '{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}',
      "PROVIDER_AUTH",
    ],
    [
      429,
      { "retry-after": "12" },
      '{"type":"error","error":{"type":"rate_limit_error","message":"slow"}}',
      "PROVIDER_RATE_LIMIT",
    ],
    [
      529,
      {},
      '{"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}',
      "PROVIDER_UNAVAILABLE",
    ],
    [
      400,
      {},
      '{"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low to access the Anthropic API."}}',
      "PROVIDER_QUOTA",
    ],
  ])("maps HTTP %i", async (status, headers, body, code) => {
    answer(body, { status, headers });
    const err = (await run().catch((e: unknown) => e)) as {
      code: string;
      details: Record<string, unknown>;
      message: string;
    };
    expect(err.code).toBe(code);
    expect(err.message).not.toContain(KEY);
    if (status === 429) expect(err.details.retryAfterMs).toBe(12_000);
  });

  it("rethrows an abort", async () => {
    answer(fixture("anthropic-text.sse"));
    const c = new AbortController();
    c.abort("stop");
    await expect(collect(provider().run(req(), c.signal))).rejects.toBe("stop");
  });

  it("lists models with Claude capabilities, conservative for others; checks health", async () => {
    server.use(
      http.get(`${BASE}/models`, () =>
        HttpResponse.json(JSON.parse(fixture("anthropic-models.json"))),
      ),
    );
    const p = provider();
    expect(await p.listModels()).toEqual([
      {
        id: "claude-sonnet-4-5",
        name: "Claude Sonnet 4.5",
        caps: expect.objectContaining({ vision: true, tools: true, jsonSchema: false }),
      },
      {
        id: "other-model",
        name: "other-model",
        caps: expect.objectContaining({ vision: false, tools: false }),
      },
    ]);
    expect(p.capabilities("claude-haiku-4-5").tools).toBe(true);
    expect(await p.healthCheck()).toMatchObject({ ok: true });
    server.use(http.get(`${BASE}/models`, () => HttpResponse.json({ nope: 1 })));
    expect(await p.healthCheck()).toMatchObject({
      ok: false,
      error: { code: "PROVIDER_INVALID_OUTPUT" },
    });
  });
});
