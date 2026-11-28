import { describe, expect, it } from "vitest";
import {
  type BasePortType,
  checkPortCompatibility,
  isListPortType,
  isPortCompatible,
  PortType,
  portItemType,
} from "../src/port-type.js";

const ALL = PortType.options;

/**
 * Independent restatement of workflow-schema §3 (ADR-0009). Item-level allow-list besides identical
 * and `→ any`; list rules are derived per element. Every other pair must be rejected.
 */
const ITEM_EXTRA: ReadonlyArray<[BasePortType, BasePortType]> = [
  ["image", "file"],
  ["audio", "file"],
  ["video", "file"],
  ["subtitles", "file"],
  ["subtitles", "json"],
  ["json", "subtitles"],
];

function itemRule(s: BasePortType, t: BasePortType): "plain" | "check" | null {
  if (s === t || t === "any") return "plain";
  if (ITEM_EXTRA.some(([a, b]) => a === s && b === t)) return "plain";
  return s === "any" ? "check" : null;
}

function expected(source: PortType, target: PortType) {
  if (source === target || target === "any") return { ok: true, wrap: false, runtimeCheck: false };
  if (source === "any") return { ok: true, wrap: false, runtimeCheck: true };
  const sList = source.startsWith("list<");
  const tList = target.startsWith("list<");
  if (sList && !tList) return { ok: false };
  const rule = itemRule(portItemType(source), portItemType(target));
  if (rule === null) return { ok: false };
  return { ok: true, wrap: !sList && tList, runtimeCheck: rule === "check" };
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
    expect(isPortCompatible("list<video>", "list<audio>")).toBe(false);
  });

  it("lets an `any` output (If/Loop) feed a typed input, checked at run time", () => {
    expect(checkPortCompatibility("any", "text")).toEqual({
      ok: true,
      wrap: false,
      runtimeCheck: true,
    });
    expect(checkPortCompatibility("any", "list<image>")).toEqual({
      ok: true,
      wrap: false,
      runtimeCheck: true,
    });
    expect(checkPortCompatibility("list<any>", "list<text>")).toEqual({
      ok: true,
      wrap: false,
      runtimeCheck: true,
    });
  });

  it("applies item rules element-wise to lists", () => {
    expect(checkPortCompatibility("list<image>", "list<file>")).toEqual({
      ok: true,
      wrap: false,
      runtimeCheck: false,
    });
    expect(isPortCompatible("list<text>", "list<any>")).toBe(true);
    expect(isPortCompatible("list<subtitles>", "list<json>")).toBe(true);
    expect(checkPortCompatibility("image", "list<file>")).toEqual({
      ok: true,
      wrap: true,
      runtimeCheck: false,
    });
  });

  it("never unwraps a list into a single value", () => {
    expect(isPortCompatible("list<image>", "image")).toBe(false);
    expect(isPortCompatible("list<any>", "text")).toBe(false);
    expect(isPortCompatible("list<image>", "file")).toBe(false);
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
