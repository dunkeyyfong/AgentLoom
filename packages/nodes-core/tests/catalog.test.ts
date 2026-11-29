import { createNodeRegistry } from "@agentloom/sdk";
import { describe, expect, it } from "vitest";
import { CORE_NODES } from "../src/index.js";

describe("core node catalog", () => {
  const registry = createNodeRegistry(CORE_NODES);
  it("has the M1 rows of node-catalog.md, all simple, with vi/en/ja text", () => {
    expect(registry.list().map((m) => `${m.type}@${m.version}`)).toEqual([
      "trigger.manual@1",
      "input.text@1",
      "input.file@1",
      "input.url@1",
      "ai.prompt@1",
      "ai.summarize@1",
      "ai.rewrite@1",
      "ai.translate@1",
      "ai.extract@1",
      "ai.classify@1",
      "logic.if@1",
      "logic.switch@1",
      "data.template@1",
      "file.save@1",
      "output.return@1",
    ]);
    for (const m of registry.list()) {
      expect(m.level, m.type).toBe("simple");
      for (const t of [m.title, m.description])
        expect(Object.keys(t).sort(), m.type).toEqual(["en", "ja", "vi"]);
      expect(m.icon, m.type).toBeTruthy();
      for (const field of m.configUi?.simple ?? []) {
        expect(m.configUi?.fields?.[field]?.label, `${m.type}.${field}`).toBeTruthy();
      }
    }
  });
});
