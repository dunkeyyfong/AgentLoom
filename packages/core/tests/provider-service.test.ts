import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createRuntime, type Runtime } from "../src/index.js";

let rt: Runtime | undefined;
let dir = "";
afterEach(async () => {
  await rt?.close();
  if (dir) await rm(dir, { recursive: true, force: true });
});

/** A fake upstream: GET /models lists two models; counts calls. */
function upstream() {
  const calls: string[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    calls.push(
      `${init?.method ?? "GET"} ${url} ${new Headers(init?.headers).get("authorization") ?? "-"}`,
    );
    if (url.startsWith("http://localhost:11434/v1/models"))
      return Response.json({ data: [{ id: "qwen3:14b" }] });
    if (url.startsWith("http://localhost:20128/v1/models"))
      return new Response("no key", { status: 401 });
    if (url.startsWith("https://") && url.endsWith("/models"))
      return Response.json({ data: [{ id: "a/model" }, { id: "b/model" }] });
    throw new TypeError("connection refused");
  };
  return { calls, fetchImpl };
}

async function runtime(fetchImpl: typeof fetch) {
  dir = await mkdtemp(join(tmpdir(), "agentloom-prov-"));
  rt = await createRuntime({
    dataDir: dir,
    masterKey: randomBytes(32),
    fakeProvider: true,
    fetch: fetchImpl,
  });
  return rt;
}

describe("provider service", () => {
  it("adds a preset with its key in the secret store, lists without the key, caches models, resolves refs", async () => {
    const up = upstream();
    const r = await runtime(up.fetchImpl);
    const added = await r.providers.add({ id: "openrouter", apiKey: "sk-or-v1-secret-1234" });
    expect(added).toMatchObject({
      id: "openrouter",
      kind: "gateway",
      adapter: "openai-compatible",
      hasKey: true,
      baseUrl: "https://openrouter.ai/api/v1",
    });
    expect(JSON.stringify(await r.providers.list())).not.toContain("sk-or-v1");
    expect((await r.secrets.list()).map((s) => [s.name, s.hint])).toEqual([
      ["provider.openrouter.apiKey", "••••1234"],
    ]);
    expect((await r.providers.models("openrouter")).map((m) => m.id)).toEqual([
      "a/model",
      "b/model",
    ]);
    await r.providers.models("openrouter");
    expect(up.calls.filter((c) => c.includes("/models"))).toHaveLength(1);
    await r.providers.models("openrouter", { refresh: true });
    expect(up.calls.filter((c) => c.includes("/models"))).toHaveLength(2);
    expect(up.calls[0]).toContain("Bearer sk-or-v1-secret-1234");
    expect(r.providers.resolver.resolve("openrouter:a/model")?.model).toBe("a/model");
    expect(r.providers.resolver.resolve("fake:echo")?.provider.id).toBe("fake");
    expect(r.providers.resolver.resolve("nope:x")).toBeUndefined();
    expect(await r.providers.health("openrouter")).toMatchObject({ ok: true });
    expect(await r.providers.models("fake")).toEqual([expect.objectContaining({ id: "echo" })]);
  });

  it("supports native adapters and custom gateways; refuses a custom one without a URL", async () => {
    const r = await runtime(upstream().fetchImpl);
    expect(await r.providers.add({ id: "anthropic", apiKey: "sk-ant-x" })).toMatchObject({
      kind: "api",
      adapter: "anthropic",
    });
    expect(await r.providers.add({ id: "gemini", apiKey: "AIza-x" })).toMatchObject({
      adapter: "gemini",
    });
    expect(await r.providers.add({ id: "openai", apiKey: "sk-x" })).toMatchObject({
      kind: "api",
      baseUrl: "https://api.openai.com/v1",
    });
    expect(
      await r.providers.add({
        id: "my-gw",
        baseUrl: "https://gw.example/v1",
        displayName: "Công ty",
      }),
    ).toMatchObject({
      displayName: "Công ty",
      hasKey: false,
    });
    await expect(r.providers.add({ id: "nourl" })).rejects.toMatchObject({ code: "INPUT_INVALID" });
    expect(r.providers.resolver.resolve("anthropic:claude-x")?.provider.id).toBe("anthropic");
    expect(await r.providers.remove("my-gw")).toBe(true);
    expect(await r.providers.remove("my-gw")).toBe(false);
    expect(r.providers.resolver.resolve("my-gw:x")).toBeUndefined();
    await expect(r.providers.models("ghost")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(r.providers.health("ghost")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("detects local servers on their preset ports", async () => {
    const r = await runtime(upstream().fetchImpl);
    expect(await r.providers.detect()).toEqual([
      { preset: "9router", baseUrl: "http://localhost:20128/v1", models: 0 },
      { preset: "ollama", baseUrl: "http://localhost:11434/v1", models: 1 },
    ]);
  });
});
