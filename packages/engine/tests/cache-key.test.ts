import { openSqlite } from "@agentloom/db";
import { describe, expect, it } from "vitest";
import { cacheKey, canonicalJson, inputHash } from "../src/run/cache-key.js";
import { createSqliteCacheStore } from "../src/sqlite-cache-store.js";
import { FakeClock } from "./fixtures/runtime.js";

const file = (sha: string) => ({
  kind: "file",
  id: "f",
  path: `/tmp/${sha}`,
  mime: "audio/wav",
  bytes: 1,
  sha256: sha.repeat(64),
});

describe("cache key (execution-engine §4)", () => {
  it("canonical JSON sorts keys at every level", () => {
    expect(canonicalJson({ b: 1, a: { d: [2, { y: 1, x: null }], c: undefined } })).toBe(
      '{"a":{"c":null,"d":[2,{"x":null,"y":1}]},"b":1}',
    );
  });

  it("ignores key order, hashes files by sha256, and changes with type, model and inputs", () => {
    const h = inputHash({ text: "hi", audio: file("a") });
    expect(inputHash({ audio: file("a"), text: "hi" })).toBe(h);
    // Same content hash, different path: same input.
    expect(inputHash({ audio: { ...file("a"), path: "/elsewhere" }, text: "hi" })).toBe(h);
    expect(inputHash({ audio: file("b"), text: "hi" })).not.toBe(h);

    const base = cacheKey("ai.prompt@1", { a: 1, b: 2 }, h, "openrouter:x");
    expect(cacheKey("ai.prompt@1", { b: 2, a: 1 }, h, "openrouter:x")).toBe(base);
    expect(cacheKey("ai.prompt@2", { a: 1, b: 2 }, h, "openrouter:x")).not.toBe(base);
    expect(cacheKey("ai.prompt@1", { a: 1, b: 2 }, h, "ollama:y")).not.toBe(base);
    expect(cacheKey("ai.prompt@1", { a: 1, b: 3 }, h, "openrouter:x")).not.toBe(base);
  });

  it("the SQLite cache store upserts and records hits", async () => {
    const db = openSqlite(":memory:");
    const clock = new FakeClock();
    const cache = createSqliteCacheStore(db, { clock });
    expect(await cache.get("k")).toBeUndefined();
    await cache.put("k", "ai.prompt@1", { text: "one" });
    await cache.put("k", "ai.prompt@1", { text: "two" });
    clock.advance(5000);
    expect(await cache.get("k")).toEqual({ output: { text: "two" } });
    const row = db.client.prepare("select created_at, last_hit_at from cache").get() as {
      created_at: number;
      last_hit_at: number;
    };
    expect(row.last_hit_at - row.created_at).toBe(5000);
    await db.close();
  });
});
