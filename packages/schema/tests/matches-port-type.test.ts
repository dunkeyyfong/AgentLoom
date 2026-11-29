import { describe, expect, it } from "vitest";
import { matchesPortType } from "../src/matches-port-type.js";

const file = {
  kind: "file",
  id: "f1",
  path: "/tmp/a.wav",
  mime: "audio/wav",
  bytes: 3,
  sha256: "a".repeat(64),
};
const segment = { id: "s1", startMs: 0, endMs: 900, text: "Xin chào" };

describe("matchesPortType (ADR-0009 runtime check)", () => {
  it.each([
    ["text", "hello", true],
    ["text", 3, false],
    ["json", { a: [1, null] }, true],
    ["json", { f: () => 1 }, false],
    ["any", Symbol.for("x"), true],
    ["audio", file, true],
    ["file", file, true],
    ["image", { kind: "file" }, false],
    ["subtitles", file, true],
    ["subtitles", [segment], true],
    ["subtitles", "1\n00:00", false],
    ["list<text>", ["a", "b"], true],
    ["list<text>", [], true],
    ["list<text>", ["a", 1], false],
    ["list<text>", "a", false],
    ["list<file>", [file], true],
    ["list<any>", [1, "x"], true],
  ] as const)("%s ← %j is %s", (type, value, ok) => {
    expect(matchesPortType(value, type)).toBe(ok);
  });
});
