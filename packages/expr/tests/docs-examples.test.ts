import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { extractJsonRefs } from "../src/extract-refs.js";

/** Every `{{ }}` inside the JSON examples of docs/specs/*.md must parse. */
const specsDir = new URL("../../../docs/specs/", import.meta.url);

const blocks = readdirSync(specsDir)
  .filter((f) => f.endsWith(".md"))
  .flatMap((file) => {
    const md = readFileSync(new URL(file, specsDir), "utf8");
    return [...md.matchAll(/```json\n([\s\S]*?)```/g)].map((m, i) => ({
      name: `${file} #${i + 1}`,
      body: m[1] ?? "",
    }));
  });

describe("{{ }} in docs/specs JSON examples", () => {
  it("finds at least one expression", () => {
    expect(blocks.some((b) => b.body.includes("{{"))).toBe(true);
  });

  it.each(blocks)("$name parses", ({ body }) => {
    const { errors } = extractJsonRefs(JSON.parse(body));
    expect(errors.map((e) => e.message)).toEqual([]);
  });
});
