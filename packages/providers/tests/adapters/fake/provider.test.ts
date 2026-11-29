import type { ProviderEvent } from "@agentloom/schema";
import { describe, expect, it } from "vitest";
import { createFakeProvider } from "../../../src/adapters/fake/provider.js";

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
