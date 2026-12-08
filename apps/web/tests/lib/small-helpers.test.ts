import { describe, expect, it } from "vitest";
import { autoConnect, snap } from "../../src/lib/auto-connect.js";
import { defaultConfig } from "../../src/lib/default-config.js";
import { relativeTime } from "../../src/lib/format.js";
import { humanize, resolveText } from "../../src/lib/i18n-text.js";
import { emptyMetaIndex, indexMetas } from "../../src/lib/meta-index.js";
import { newNode } from "../../src/lib/new-node.js";
import { uniqueNodeId } from "../../src/lib/node-id.js";
import { groupMetas, visibleIn } from "../../src/lib/palette-groups.js";
import { isListPort, portColor, portTypeKey } from "../../src/lib/port-colors.js";
import { doc, metas } from "./helpers.js";

describe("small lib helpers", () => {
  it("resolves schema text and humanizes port names", () => {
    expect(resolveText({ vi: "Chào", en: "Hi" }, "vi")).toBe("Chào");
    expect(resolveText({ vi: "Chào", en: "Hi" }, "ja")).toBe("Hi");
    expect(resolveText({ ja: "やあ" }, "vi")).toBe("やあ");
    expect(resolveText("plain", "vi")).toBe("plain");
    expect(resolveText(undefined, "vi")).toBeUndefined();
    expect(humanize("source_text")).toBe("Source text");
  });

  it("makes node ids from the type action", () => {
    expect(uniqueNodeId("ai.prompt@1", [])).toBe("prompt");
    expect(uniqueNodeId("ai.prompt@1", ["prompt", "prompt_2"])).toBe("prompt_3");
    expect(uniqueNodeId("x.9lives@1", [])).toBe("step_9lives");
  });

  it("takes defaults, and the first example only when a required field has none", () => {
    expect(
      defaultConfig({
        configSchema: { properties: { a: { default: 1 }, b: {} } },
        examples: [{ title: "x", config: { b: 2 } }],
      }),
    ).toEqual({ a: 1 });
    expect(
      defaultConfig({
        configSchema: { properties: { b: {} }, required: ["b"] },
        examples: [{ title: "x", config: { b: 2 } }],
      }),
    ).toEqual({ b: 2 });
  });

  it("colours ports by item type", () => {
    expect(portColor("list<image>")).toBe("var(--port-image)");
    expect(isListPort("list<text>")).toBe(true);
    expect(portTypeKey("text")).toEqual({ base: "text", list: false });
  });

  it("groups the palette by job and filters by mode", () => {
    const simple = groupMetas(metas.latest, "simple").map((g) => g.key);
    expect(simple).toEqual(["start", "askAi", "files", "data", "logic", "notify"]);
    const adv = {
      ...metas.latest[0],
      level: "advanced",
      localOnly: true,
    } as (typeof metas.latest)[number];
    expect(visibleIn("simple", adv)).toBe(false);
    expect(visibleIn("advanced", adv)).toBe(true);
    expect(groupMetas([{ ...adv, category: "cli" }], "simple")).toEqual([]);
    expect(groupMetas([{ ...adv, category: "cli" }], "advanced").map((g) => g.key)).toEqual([
      "cli",
    ]);
  });

  it("indexes metas once and keeps the highest version", () => {
    const m = metas.latest[0] as (typeof metas.latest)[number];
    const index = indexMetas([m, { ...m, version: 2 }]);
    expect(index.latest.map((x) => x.version)).toEqual([2]);
    expect(index.get(`${m.type}@1`)).toBe(m);
    expect(emptyMetaIndex().all).toEqual([]);
  });

  it("creates a node with a localized label", () => {
    const meta = metas.get("ai.prompt@1");
    if (!meta) throw new Error("fixture");
    const node = newNode(
      meta,
      doc([{ id: "prompt", type: "ai.prompt@1" }]),
      { x: 16, y: 32 },
      "vi",
    );
    expect(node).toEqual({
      id: "prompt_2",
      type: "ai.prompt@1",
      position: { x: 16, y: 32 },
      config: { prompt: "", system: "" },
      label: "Hỏi AI",
    });
  });

  it("auto-connects to a nearby card or from the selected one", () => {
    const d = doc([
      { id: "input", type: "input.text@1", x: 0, y: 0 },
      { id: "save", type: "file.save@1", x: 1000, y: 0 },
    ]);
    const ask = {
      id: "prompt",
      type: "ai.prompt@1" as const,
      position: { x: 300, y: 0 },
      config: {},
    };
    expect(autoConnect(d, metas.get, ask)).toMatchObject({
      source: "input",
      sourcePort: "text",
      target: "prompt",
      targetPort: "text",
    });
    const right = { ...ask, position: { x: 880, y: 0 } };
    expect(autoConnect(d, metas.get, right)).toMatchObject({
      source: "prompt",
      target: "save",
      targetPort: "content",
    });
    expect(autoConnect(d, metas.get, { ...ask, position: { x: 500, y: 600 } })).toBeUndefined();
    expect(
      autoConnect(d, metas.get, { ...ask, position: { x: 500, y: 600 } }, { from: "input" }),
    ).toMatchObject({ source: "input" });
    d.edges.push({
      id: "taken",
      source: "input",
      sourcePort: "text",
      target: "save",
      targetPort: "content",
    });
    const intoSave = {
      id: "prompt",
      type: "ai.prompt@1" as const,
      position: { x: 880, y: 0 },
      config: {},
    };
    expect(autoConnect(d, metas.get, intoSave)).toBeUndefined();
    expect(
      autoConnect(d, metas.get, { ...ask, type: "ghost.x@1" as "ai.prompt@1" }),
    ).toBeUndefined();
    expect(snap(23)).toBe(16);
  });

  it("formats relative times", () => {
    expect(relativeTime(0, "en", 0)).toBe("now");
    expect(relativeTime(0, "en", 2 * 60_000)).toBe("2 minutes ago");
  });
});
