import { readFile } from "node:fs/promises";
import { runNode } from "@agentloom/sdk/testing";
import { describe, expect, it } from "vitest";
import { fileSave } from "../../src/index.js";

describe("file.save@1", () => {
  it("saves text, JSON and copies of files; it is a side effect", async () => {
    expect(fileSave.meta).toMatchObject({ sideEffects: true, cacheable: false });
    const text = await runNode(fileSave, { inputs: { content: "Xin chào" } });
    const ref = text.outputs.file as { path: string; kind: string };
    expect(await readFile(ref.path, "utf8")).toBe("Xin chào");
    const json = await runNode(fileSave, {
      inputs: { content: { a: [1] } },
      config: { name: "data.json" },
    });
    expect(
      JSON.parse(await readFile((json.outputs.file as { path: string }).path, "utf8")),
    ).toEqual({ a: [1] });
    const copy = await runNode(fileSave, {
      inputs: { content: ref },
      config: { name: "copy.txt" },
    });
    expect(await readFile((copy.outputs.file as { path: string }).path, "utf8")).toBe("Xin chào");
    const empty = await runNode(fileSave, { inputs: {} });
    expect((empty.outputs.file as { bytes: number }).bytes).toBe(0);
  });
});
