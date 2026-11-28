import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseWorkflow } from "../src/parse-workflow.js";

/** packages/schema/AGENTS.md: every example JSON in docs/specs/*.md must parse. */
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

describe("JSON examples in docs/specs", () => {
  it("finds at least the workflow example", () => {
    expect(blocks.some((b) => b.body.includes('"schemaVersion"'))).toBe(true);
  });

  it.each(blocks)(
    "$name is valid JSON, and a valid Workflow when it has schemaVersion",
    ({ body }) => {
      const value: unknown = JSON.parse(body);
      if (!body.includes('"schemaVersion"')) return;
      const r = parseWorkflow(value);
      expect(r.ok ? [] : r.error.details).toEqual([]);
    },
  );
});
