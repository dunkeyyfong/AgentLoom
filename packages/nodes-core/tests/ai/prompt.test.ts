import { runNode } from "@agentloom/sdk/testing";
import { describe, expect, it } from "vitest";
import { aiPrompt } from "../../src/index.js";
import { fakeAi } from "../fake-ai.js";

describe("ai.prompt@1", () => {
  it("sends the prompt plus the connected text, with system and temperature", async () => {
    const ai = fakeAi(() => "  Trả lời  ");
    const r = await runNode(aiPrompt, {
      ...ai,
      inputs: { text: "Ngữ cảnh" },
      config: { prompt: "Giải thích", system: "Ngắn gọn", temperature: 0.2 },
    });
    expect(r.outputs).toEqual({ text: "Trả lời" });
    expect(ai.requests[0]).toMatchObject({
      system: "Ngắn gọn",
      temperature: 0.2,
      messages: [{ role: "user", content: "Giải thích\n\nNgữ cảnh" }],
    });
  });
  it("needs something to ask", async () => {
    await expect(
      runNode(
        aiPrompt,
        fakeAi(() => "x"),
      ),
    ).rejects.toMatchObject({ code: "PORT_REQUIRED" });
  });
});
