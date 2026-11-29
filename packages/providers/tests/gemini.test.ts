import { readFileSync } from "node:fs";
import type { ProviderEvent, ProviderRequest } from "@agentloom/schema";
import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createGeminiProvider } from "../src/adapters/gemini.js";

const BASE = "https://gemini.test/v1beta";
const KEY = "AIzaSyDUMMYKEYDUMMYKEY12345";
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
  createGeminiProvider({
    apiKey: KEY,
    baseUrl: BASE,
    now: () => Date.parse("2026-11-29T10:00:00Z"),
    readFile: async () => new Uint8Array([1, 2, 3]),
  });
const req = (extra: Partial<ProviderRequest> = {}): ProviderRequest => ({
  model: "gemini-2.5-flash",
  messages: [{ role: "user", content: "Chào" }],
  ...extra,
});
async function collect(it: AsyncIterable<ProviderEvent>) {
  const out: ProviderEvent[] = [];
  for await (const e of it) out.push(e);
  return out;
}
function answer(body: string, init: ResponseInit = {}) {
  const seen: { body?: unknown; headers?: Headers; url?: string } = {};
  server.use(
    http.post(`${BASE}/models/:call`, async ({ request }) => {
      seen.body = await request.json();
      seen.headers = request.headers;
      seen.url = request.url;
      return sse(body, init);
    }),
  );
  return seen;
}
const run = (r = req()) => collect(provider().run(r, new AbortController().signal));

describe("Gemini adapter", () => {
  it("streams text and usage; the key goes in the header, never the URL", async () => {
    const seen = answer(fixture("gemini-text.sse"));
    expect(await run()).toEqual([
      { type: "text-delta", text: "Xin " },
      { type: "text-delta", text: "chào" },
      { type: "usage", inTokens: 9, outTokens: 3 },
      { type: "done", output: "Xin chào" },
    ]);
    expect(seen.url).toBe(`${BASE}/models/gemini-2.5-flash:streamGenerateContent?alt=sse`);
    expect(seen.url).not.toContain(KEY);
    expect(seen.headers?.get("x-goog-api-key")).toBe(KEY);
    expect(seen.body).toEqual({ contents: [{ role: "user", parts: [{ text: "Chào" }] }] });
  });

  it("emits function calls with generated ids and maps the whole request", async () => {
    const seen = answer(fixture("gemini-tool.sse"));
    const file = {
      kind: "file",
      id: "f",
      path: "/a.ogg",
      mime: "audio/ogg",
      bytes: 3,
      sha256: "a".repeat(64),
    } as const;
    const events = await run(
      req({
        system: "Be brief",
        temperature: 0.1,
        maxTokens: 100,
        outputSchema: { type: "object", properties: { ok: { type: "boolean" } } },
        tools: [{ name: "weather", description: "Weather", inputSchema: { type: "object" } }],
        messages: [
          { role: "system", content: "Vietnamese only" },
          {
            role: "user",
            content: [
              { type: "text", text: "Nghe này" },
              { type: "image", file },
            ],
          },
          {
            role: "assistant",
            content: "",
            toolCalls: [{ id: "c9", name: "weather", args: { city: "Huế" } }],
          },
          { role: "tool", content: "28°C", toolCallId: "c9" },
          { role: "tool", content: "?", toolCallId: "unknown" },
        ],
      }),
    );
    expect(events).toEqual([
      { type: "tool-call", id: "call_0", name: "weather", args: { city: "Huế" } },
      { type: "tool-call", id: "call_1", name: "clock", args: {} },
      { type: "usage", inTokens: 20, outTokens: 6 },
      { type: "done", output: "" },
    ]);
    expect(seen.body).toEqual({
      contents: [
        {
          role: "user",
          parts: [{ text: "Nghe này" }, { inlineData: { mimeType: "audio/ogg", data: "AQID" } }],
        },
        { role: "model", parts: [{ functionCall: { name: "weather", args: { city: "Huế" } } }] },
        {
          role: "user",
          parts: [
            { functionResponse: { name: "weather", response: { result: "28°C" } } },
            { functionResponse: { name: "unknown", response: { result: "?" } } },
          ],
        },
      ],
      systemInstruction: { parts: [{ text: "Be brief\n\nVietnamese only" }] },
      tools: [
        {
          functionDeclarations: [
            { name: "weather", description: "Weather", parameters: { type: "object" } },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 100,
        responseMimeType: "application/json",
        responseJsonSchema: { type: "object", properties: { ok: { type: "boolean" } } },
      },
    });
  });

  it("logs a safety stop and returns the text so far", async () => {
    answer(fixture("gemini-safety.sse"));
    expect(await run()).toEqual([
      { type: "text-delta", text: "Part" },
      { type: "log", level: "warn", message: "gemini stopped the answer: SAFETY" },
      { type: "done", output: "Part" },
    ]);
  });

  it.each([
    ["gemini-error.sse", "PROVIDER_UNAVAILABLE"],
    ["gemini-bad.sse", "PROVIDER_INVALID_OUTPUT"],
  ])("fails %s with %s", async (name, code) => {
    answer(fixture(name));
    await expect(run()).rejects.toMatchObject({ code });
  });

  it("fails an empty stream", async () => {
    answer("");
    await expect(run()).rejects.toMatchObject({
      code: "PROVIDER_INVALID_OUTPUT",
      message: expect.stringContaining("no data"),
    });
  });

  const googleError = (code: number, status: string, message: string, extra = "") =>
    `{"error":{"code":${code},"message":"${message}","status":"${status}"${extra}}}`;

  it.each([
    [
      400,
      googleError(400, "INVALID_ARGUMENT", "API key not valid. Please pass a valid API key."),
      {},
      "PROVIDER_AUTH",
      undefined,
    ],
    [
      403,
      googleError(403, "PERMISSION_DENIED", "Permission denied"),
      {},
      "PROVIDER_AUTH",
      undefined,
    ],
    [
      429,
      googleError(
        429,
        "RESOURCE_EXHAUSTED",
        "Quota exceeded for metric: generate_content_free_tier_requests, limit: 10 per minute",
        ',"details":[{"@type":"type.googleapis.com/google.rpc.RetryInfo","retryDelay":"31s"}]',
      ),
      {},
      "PROVIDER_RATE_LIMIT",
      31_000,
    ],
    [
      429,
      googleError(429, "RESOURCE_EXHAUSTED", "Resource has been exhausted"),
      { "retry-after": "5" },
      "PROVIDER_RATE_LIMIT",
      5000,
    ],
    [
      429,
      googleError(429, "RESOURCE_EXHAUSTED", "Quota exceeded: requests per day, limit: 0"),
      {},
      "PROVIDER_QUOTA",
      undefined,
    ],
    [
      503,
      googleError(503, "UNAVAILABLE", "The model is overloaded."),
      {},
      "PROVIDER_UNAVAILABLE",
      undefined,
    ],
    [
      404,
      googleError(404, "NOT_FOUND", "models/x is not found"),
      {},
      "PROVIDER_UNAVAILABLE",
      undefined,
    ],
  ])("maps HTTP %i", async (status, body, headers, code, retryAfterMs) => {
    answer(body, { status, headers });
    const err = (await run().catch((e: unknown) => e)) as {
      code: string;
      details: Record<string, unknown>;
      message: string;
    };
    expect(err.code).toBe(code);
    expect(err.details.retryAfterMs).toBe(retryAfterMs);
    expect(err.message).not.toContain(KEY);
  });

  it("lists generateContent models only, with known Gemini capabilities", async () => {
    let url = "";
    server.use(
      http.get(`${BASE}/models`, ({ request }) => {
        url = request.url;
        return HttpResponse.json(JSON.parse(fixture("gemini-models.json")));
      }),
    );
    const p = provider();
    expect(p.capabilities("gemini-2.0-flash").jsonSchema).toBe(true);
    const models = await p.listModels();
    expect(url).toContain("pageSize=1000");
    expect(models.map((m) => m.id)).toEqual(["gemini-2.5-flash", "gemma-3-27b-it"]);
    expect(models[0]?.caps).toMatchObject({
      vision: true,
      audioIn: true,
      tools: true,
      jsonSchema: true,
      contextTokens: 1048576,
    });
    expect(models[1]?.caps).toMatchObject({ vision: false, tools: false });
    expect(p.capabilities("gemini-2.5-flash").contextTokens).toBe(1048576);
    expect(await p.healthCheck()).toMatchObject({ ok: true });
    server.use(http.get(`${BASE}/models`, () => HttpResponse.json({ data: [] })));
    await expect(p.listModels()).rejects.toMatchObject({ code: "PROVIDER_INVALID_OUTPUT" });
  });
});
