import { describe, expect, it } from "vitest";
import { findPreset, PROVIDER_PRESETS } from "../src/presets.js";

describe("presets", () => {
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
});
