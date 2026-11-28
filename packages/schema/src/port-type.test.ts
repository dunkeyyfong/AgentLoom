import { describe, expect, it } from "vitest";
import {
  checkPortCompatibility,
  isListPortType,
  isPortCompatible,
  PortType,
  portItemType,
} from "./port-type.js";

const ALL = PortType.options;

/**
 * Independent restatement of workflow-schema §3 as an explicit allow-list (besides identical and
 * `→ any`). Every other pair must be rejected.
 */
const EXTRA_ALLOWED: ReadonlyArray<[PortType, PortType, "wrap" | "plain"]> = [
  ["image", "file", "plain"],
  ["audio", "file", "plain"],
  ["video", "file", "plain"],
  ["subtitles", "file", "plain"],
  ["subtitles", "json", "plain"],
  ["json", "subtitles", "plain"],
  ["text", "list<text>", "wrap"],
  ["json", "list<json>", "wrap"],
  ["image", "list<image>", "wrap"],
  ["audio", "list<audio>", "wrap"],
  ["video", "list<video>", "wrap"],
  ["subtitles", "list<subtitles>", "wrap"],
  ["file", "list<file>", "wrap"],
  ["any", "list<any>", "wrap"],
];

function expected(source: PortType, target: PortType) {
  if (source === target || target === "any") return { ok: true, wrap: false };
  const hit = EXTRA_ALLOWED.find(([s, t]) => s === source && t === target);
  return hit ? { ok: true, wrap: hit[2] === "wrap" } : { ok: false };
}

describe("port compatibility (workflow-schema §3)", () => {
  it("has 16 port types", () => {
    expect(ALL).toHaveLength(16);
  });

  for (const source of ALL) {
    it(`${source} → every target matches the spec table`, () => {
      for (const target of ALL) {
        expect([target, checkPortCompatibility(source, target)]).toEqual([
          target,
          expected(source, target),
        ]);
        expect(isPortCompatible(source, target)).toBe(expected(source, target).ok);
      }
    });
  }

  it("rejects the documented converter case video → audio", () => {
    expect(isPortCompatible("video", "audio")).toBe(false);
  });
});

describe("port type helpers", () => {
  it("detects list types and their item type", () => {
    expect(isListPortType("list<audio>")).toBe(true);
    expect(isListPortType("audio")).toBe(false);
    expect(portItemType("list<subtitles>")).toBe("subtitles");
    expect(portItemType("json")).toBe("json");
  });

  it("rejects nested lists and unknown types", () => {
    for (const t of ["list<list<text>>", "List<text>", "string", "list<>"]) {
      expect(PortType.safeParse(t).success).toBe(false);
    }
  });
});
