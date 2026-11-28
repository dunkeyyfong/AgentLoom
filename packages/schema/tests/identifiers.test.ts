import { describe, expect, it } from "vitest";
import { NodeId, WorkflowId } from "../src/identifiers.js";
import { ModelRef, parseModelRef } from "../src/model-ref.js";
import {
  formatNodeTypeRef,
  NodeTypeName,
  NodeTypeRef,
  parseNodeTypeRef,
} from "../src/node-type-ref.js";

const ok = (s: { safeParse(v: unknown): { success: boolean } }, v: unknown) =>
  s.safeParse(v).success;

describe("identifiers", () => {
  it("WorkflowId: 3-64 chars, lowercase, digits, _ and -", () => {
    for (const v of ["abc", "summarize_url", "video-dub", "0abc", "a".repeat(64)]) {
      expect(ok(WorkflowId, v)).toBe(true);
    }
    for (const v of ["ab", "-abc", "_abc", "Abc", "a b c", "a".repeat(65), "", 1]) {
      expect(ok(WorkflowId, v)).toBe(false);
    }
  });

  it("NodeId: starts with a letter, then lowercase/digits/_", () => {
    for (const v of ["a", "fetch", "step_2"]) expect(ok(NodeId, v)).toBe(true);
    for (const v of ["", "2step", "_a", "a-b", "A", "a.b"]) expect(ok(NodeId, v)).toBe(false);
  });
});

describe("ModelRef", () => {
  it("accepts providerId:model, model may contain ':' and '/'", () => {
    for (const v of [
      "openrouter:google/gemini-2.5-flash",
      "ollama:qwen3:14b",
      "claude-cli:sonnet",
    ]) {
      expect(ok(ModelRef, v)).toBe(true);
    }
    for (const v of ["gpt-4o", ":model", "OpenRouter:x", "openrouter:", "a:b c", "open router:x"]) {
      expect(ok(ModelRef, v)).toBe(false);
    }
  });

  it("splits on the first ':'", () => {
    expect(parseModelRef(ModelRef.parse("ollama:qwen3:14b"))).toEqual({
      providerId: "ollama",
      model: "qwen3:14b",
    });
  });
});

describe("NodeTypeRef", () => {
  it("accepts group.action@N with N >= 1", () => {
    for (const v of ["ai.translate@1", "audio.separate_demucs@12", "x1.y2@3"]) {
      expect(ok(NodeTypeRef, v)).toBe(true);
    }
    for (const v of [
      "ai.translate",
      "ai.translate@0",
      "ai.translate@01",
      "ai@1",
      "AI.x@1",
      "a.b.c@1",
      "a.b@1.5",
      "a.b@-1",
    ]) {
      expect(ok(NodeTypeRef, v)).toBe(false);
    }
  });

  it("parses and formats", () => {
    expect(parseNodeTypeRef(NodeTypeRef.parse("audio.transcribe@2"))).toEqual({
      name: "audio.transcribe",
      group: "audio",
      action: "transcribe",
      version: 2,
    });
    expect(formatNodeTypeRef(NodeTypeName.parse("file.save"), 1)).toBe("file.save@1");
    expect(() => formatNodeTypeRef(NodeTypeName.parse("file.save"), 0)).toThrow();
  });
});
