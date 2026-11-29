import { runNode } from "@agentloom/sdk/testing";
import { describe, expect, it } from "vitest";
import { aiRewrite, aiSummarize, aiTranslate } from "../../src/index.js";
import { fakeAi } from "../fake-ai.js";

describe("AI preset nodes", () => {
  it.each([
    [aiRewrite, { style: "shorter" }, "much shorter"],
    [aiRewrite, { style: "formal", instructions: "Giữ tên riêng" }, "Giữ tên riêng"],
    [aiSummarize, { length: "bullets", language: "vi" }, "Answer in Vietnamese"],
    [aiSummarize, {}, "same language"],
    [
      aiTranslate,
      { targetLanguage: "ja", tone: "formal" },
      "into Japanese with a polite, formal tone",
    ],
    [aiTranslate, {}, "into English with a natural, fluent tone"],
  ])("%s builds its system prompt from the config", async (def, config, expected) => {
    const ai = fakeAi(() => "kết quả");
    const r = await runNode(def, { ...ai, config, inputs: { text: "Một đoạn chữ" } });
    expect(r.outputs).toEqual({ text: "kết quả" });
    expect(ai.requests[0]?.system).toContain(expected);
    expect(ai.requests[0]?.messages[0]?.content).toBe("Một đoạn chữ");
  });
  it("every example runs", async () => {
    for (const def of [aiRewrite, aiSummarize, aiTranslate]) {
      for (const ex of def.meta.examples)
        await runNode(def, { ...fakeAi(() => "ok"), config: ex.config, inputs: { text: "x" } });
    }
  });
});
