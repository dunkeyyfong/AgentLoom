import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runNode } from "@agentloom/sdk/testing";
import { describe, expect, it } from "vitest";
import { inputFile } from "../../src/index.js";

describe("input.file@1", () => {
  it("turns a local file into a FileRef", async () => {
    const path = join(await mkdtemp(join(tmpdir(), "nodes-")), "ghi-chu.txt");
    await writeFile(path, "abc");
    const { outputs } = await runNode(inputFile, { config: { path } });
    expect(outputs.file).toMatchObject({ kind: "file", path, mime: "text/plain", bytes: 3 });
  });
  it("asks for a file when empty or unreadable", async () => {
    await expect(runNode(inputFile, {})).rejects.toMatchObject({
      code: "NODE_CONFIG_INVALID",
      details: { field: "path" },
    });
    await expect(runNode(inputFile, { config: { path: "/no/such/file" } })).rejects.toMatchObject({
      code: "NODE_CONFIG_INVALID",
    });
  });
});
