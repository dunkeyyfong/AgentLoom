import type { ProviderEvent } from "@agentloom/schema";
import { describe, expect, it } from "vitest";
import { createFakeProvider } from "../src/adapters/fake.js";
import { maskSecrets, parseRetryAfter } from "../src/adapters/openai-compatible-errors.js";
import { findPreset, PROVIDER_PRESETS } from "../src/presets.js";
import { createProviderRegistry } from "../src/provider-registry.js";
import { sseData } from "../src/sse.js";

async function all<T>(it: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const x of it) out.push(x);
  return out;
}

describe("fake provider", () => {
  it("echo answers with the last user message, scripts run, unknown models fail", async () => {
    const fake = createFakeProvider({
      boom: () => {
        throw new Error("scripted failure");
      },
      two: () => [{ type: "done", output: 2 }],
    });
    const signal = new AbortController().signal;
    const echo = await all(
      fake.run(
        {
          model: "echo",
          messages: [
            { role: "user", content: "a" },
            { role: "assistant", content: "x" },
            { role: "user", content: [{ type: "text", text: "Xin chào" }] },
          ],
        },
        signal,
      ),
    );
    expect(echo).toEqual<ProviderEvent[]>([
      { type: "text-delta", text: "Xin chào" },
      { type: "usage", inTokens: 8, outTokens: 8, costUsd: 0 },
      { type: "done", output: "Xin chào" },
    ]);
    expect(await all(fake.run({ model: "two", messages: [] }, signal))).toEqual([
      { type: "done", output: 2 },
    ]);
    await expect(all(fake.run({ model: "boom", messages: [] }, signal))).rejects.toThrow(
      "scripted failure",
    );
    await expect(all(fake.run({ model: "nope", messages: [] }, signal))).rejects.toMatchObject({
      code: "PROVIDER_UNAVAILABLE",
      retryable: false,
    });
    const aborted = new AbortController();
    aborted.abort("stop");
    await expect(all(fake.run({ model: "echo", messages: [] }, aborted.signal))).rejects.toBe(
      "stop",
    );
    expect((await fake.listModels()).map((m) => m.id)).toEqual(["echo", "boom", "two"]);
    expect(fake.capabilities("echo").text).toBe(true);
    expect(await fake.healthCheck()).toEqual({ ok: true, latencyMs: 0 });
  });
});

describe("presets and registry", () => {
  it("presets are plain data for the generic adapter", () => {
    expect(PROVIDER_PRESETS.map((p) => p.id)).toEqual([
      "openrouter",
      "9router",
      "litellm",
      "ollama",
      "lmstudio",
      "vllm",
    ]);
    expect(findPreset("ollama")).toMatchObject({
      baseUrl: "http://localhost:11434/v1",
      kind: "local",
      needsKey: false,
    });
    expect(findPreset("9router")?.baseUrl).toBe("http://localhost:20128/v1");
    expect(findPreset("nope")).toBeUndefined();
  });

  it("resolves model refs; the model part may contain ':' and '/'", () => {
    const fake = createFakeProvider();
    const registry = createProviderRegistry([fake]);
    expect(registry.resolve("fake:echo")).toEqual({ provider: fake, model: "echo" });
    expect(registry.resolve("fake:a/b:c")?.model).toBe("a/b:c");
    expect(registry.resolve("ollama:qwen3:14b")).toBeUndefined();
    expect(registry.list()).toEqual([fake]);
  });
});

describe("helpers", () => {
  it("masks known secrets and common key formats", () => {
    expect(
      maskSecrets("key=abcd1234 and sk-proj-AAAA1111BBBB Bearer xyz.123", ["abcd1234", "ab"]),
    ).toBe("key=•••• and •••• ••••");
  });

  it("parses Retry-After seconds and dates", () => {
    const now = Date.parse("2026-11-29T10:00:00Z");
    expect(parseRetryAfter("1.5", now)).toBe(1500);
    expect(parseRetryAfter("Sun, 29 Nov 2026 10:01:00 GMT", now)).toBe(60_000);
    expect(parseRetryAfter("soon", now)).toBeUndefined();
    expect(parseRetryAfter(null, now)).toBeUndefined();
  });

  it("splits SSE events across chunks, joins multi-line data, skips comments", async () => {
    const encoder = new TextEncoder();
    const parts = [": hello\r\n", "data: one\n\nda", "ta: two\ndata: lines\n\n", "data: last"];
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        for (const p of parts) c.enqueue(encoder.encode(p));
        c.close();
      },
    });
    expect(await all(sseData(body))).toEqual(["one", "two\nlines", "last"]);
  });
});
