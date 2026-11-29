import { describe, expect, it } from "vitest";
import { createFakeProvider } from "../src/adapters/fake/provider.js";
import { createProviderRegistry } from "../src/provider-registry.js";

describe("provider registry", () => {
  it("resolves model refs; the model part may contain ':' and '/'", () => {
    const fake = createFakeProvider();
    const registry = createProviderRegistry([fake]);
    expect(registry.resolve("fake:echo")).toEqual({ provider: fake, model: "echo" });
    expect(registry.resolve("fake:a/b:c")?.model).toBe("a/b:c");
    expect(registry.resolve("ollama:qwen3:14b")).toBeUndefined();
    expect(registry.list()).toEqual([fake]);
  });
});
