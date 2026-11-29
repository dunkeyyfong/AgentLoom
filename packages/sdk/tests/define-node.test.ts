import { describe, expect, it } from "vitest";
import { createNodeRegistry, defineNode, NodeDefinitionError, z } from "../src/index.js";
import { runNode } from "../src/testing.js";

const base = {
  type: "text.upper" as const,
  version: 1,
  title: { en: "Upper", vi: "Viết hoa" },
  description: { en: "Uppercases text" },
  category: "data" as const,
  level: "simple" as const,
  inputs: { text: { type: "text" as const, required: true } },
  outputs: { text: { type: "text" as const } },
  config: z.object({ suffix: z.string().default("") }),
  configUi: { simple: ["suffix"] },
  examples: [{ title: "Basic", config: {} }],
  run: async ({
    inputs,
    config,
  }: {
    inputs: Record<string, unknown>;
    config: { suffix: string };
  }) => ({
    text: `${String(inputs.text).toUpperCase()}${config.suffix}`,
  }),
};

describe("defineNode (plugin-sdk §1)", () => {
  it("builds metadata with a JSON Schema config and parses configs with defaults", async () => {
    const def = defineNode(base);
    expect(def.meta).toMatchObject({
      type: "text.upper",
      version: 1,
      sideEffects: false,
      cacheable: true,
      localOnly: false,
      resources: [],
      configSchema: { type: "object", properties: { suffix: { type: "string", default: "" } } },
    });
    expect(def.parseConfig({})).toEqual({ ok: true, config: { suffix: "" } });
    expect(def.parseConfig({ suffix: 3 })).toMatchObject({
      ok: false,
      issues: [{ path: ["suffix"] }],
    });
    expect(
      (await runNode(def, { inputs: { text: "abc" }, config: { suffix: "!" } })).outputs,
    ).toEqual({ text: "ABC!" });
  });

  it("side-effect nodes are not cacheable by default", () => {
    expect(defineNode({ ...base, sideEffects: true }).meta.cacheable).toBe(false);
  });

  it.each([
    [
      "a simple node without defaults",
      {
        config: z.object({ must: z.string() }),
        examples: [{ title: "x", config: { must: "a" } }],
        configUi: {},
      },
      "default value",
    ],
    ["an unknown simple field", { configUi: { simple: ["nope"] } }, "not a config field"],
    [
      "more than 4 simple fields",
      {
        config: z.object({
          a: z.string().default(""),
          b: z.string().default(""),
          c: z.string().default(""),
          d: z.string().default(""),
          e: z.string().default(""),
        }),
        configUi: { simple: ["a", "b", "c", "d", "e"] },
      },
      "at most 4",
    ],
    [
      "an example that does not parse",
      { examples: [{ title: "x", config: { suffix: 1 } }] },
      "examples[0]",
    ],
    ["bad metadata", { type: "Bad Type" }, "type"],
  ])("rejects %s with a readable error", (_name, patch, text) => {
    let error: unknown;
    try {
      defineNode({ ...base, ...patch } as never);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(NodeDefinitionError);
    expect((error as Error).message).toContain(text);
  });

  it("registry: get, versions, list; refuses duplicates", () => {
    const v1 = defineNode(base);
    const v2 = defineNode({ ...base, version: 2 });
    const reg = createNodeRegistry([v1, v2]);
    expect(reg.get("text.upper@2")).toBe(v2);
    expect(reg.get("text.upper@3")).toBeUndefined();
    expect(reg.versions("text.upper")).toEqual([1, 2]);
    expect(reg.list().map((m) => m.version)).toEqual([1, 2]);
    expect(() => createNodeRegistry([v1, v1])).toThrow(NodeDefinitionError);
  });
});
