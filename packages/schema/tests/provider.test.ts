import { describe, expect, it } from "vitest";
import { ChatMessage, ProviderEvent, TEXT_ONLY_CAPABILITIES } from "../src/provider.js";

describe("provider contract (providers.md §2)", () => {
  it.each([
    { type: "text-delta", text: "Xin" },
    { type: "tool-call", id: "c1", name: "fs.read", args: { path: "a" } },
    { type: "tool-result", id: "c1", result: "ok" },
    { type: "usage", inTokens: 10, outTokens: 3, costUsd: 0.001 },
    { type: "log", level: "warn", message: "slow" },
    { type: "done", output: "Xin chào", sessionId: "s1" },
  ])("accepts $type", (event) => {
    expect(ProviderEvent.safeParse(event).error?.issues ?? []).toEqual([]);
  });

  it.each([
    { type: "usage", inTokens: -1, outTokens: 0 },
    { type: "log", level: "debug", message: "x" },
    { type: "text-delta" },
    { type: "explode" },
  ])("rejects %j", (event) => {
    expect(ProviderEvent.safeParse(event).success).toBe(false);
  });

  it("accepts text and image chat messages, tool calls and tool results", () => {
    const file = {
      kind: "file",
      id: "f",
      path: "/a.png",
      mime: "image/png",
      bytes: 1,
      sha256: "a".repeat(64),
    };
    for (const m of [
      { role: "user", content: "hi" },
      {
        role: "user",
        content: [
          { type: "text", text: "what is this?" },
          { type: "image", file },
        ],
      },
      { role: "assistant", content: "", toolCalls: [{ id: "c1", name: "search", args: { q: 1 } }] },
      { role: "tool", content: "result", toolCallId: "c1" },
    ]) {
      expect(ChatMessage.safeParse(m).error?.issues ?? []).toEqual([]);
    }
    expect(ChatMessage.safeParse({ role: "robot", content: "x" }).success).toBe(false);
  });

  it("text-only capabilities are conservative", () => {
    expect(Object.entries(TEXT_ONLY_CAPABILITIES).filter(([, v]) => v === true)).toEqual([
      ["text", true],
    ]);
  });
});
