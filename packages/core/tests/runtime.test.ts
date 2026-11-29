import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createRuntime, type Runtime } from "../src/index.js";

let rt: Runtime | undefined;
let dir = "";
afterEach(async () => {
  await rt?.close();
  rt = undefined;
  if (dir) await rm(dir, { recursive: true, force: true });
});

async function runtime(extra: Partial<Parameters<typeof createRuntime>[0]> = {}) {
  dir = await mkdtemp(join(tmpdir(), "agentloom-rt-"));
  rt = await createRuntime({
    dataDir: dir,
    masterKey: randomBytes(32),
    fakeProvider: true,
    ...extra,
  });
  return rt;
}

const exitGate = (id: string) => ({
  schemaVersion: "1.0",
  id,
  name: "Hỏi AI rồi lưu",
  inputs: [{ key: "topic", type: "text" }],
  vars: {},
  nodes: [
    {
      id: "input",
      type: "input.text@1",
      position: { x: 0, y: 0 },
      config: { value: "Giải thích {{ inputs.topic }}" },
    },
    {
      id: "ask",
      type: "ai.prompt@1",
      position: { x: 300, y: 0 },
      provider: { ref: "fake:echo" },
      config: {},
    },
    { id: "save", type: "file.save@1", position: { x: 600, y: 0 }, config: { name: "answer.txt" } },
  ],
  edges: [
    { id: "e1", source: "input", sourcePort: "text", target: "ask", targetPort: "text" },
    { id: "e2", source: "ask", sourcePort: "text", target: "save", targetPort: "content" },
  ],
});

async function waitFor(fn: () => Promise<boolean>) {
  for (let i = 0; i < 400; i++) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error("timeout");
}

describe("runtime (core)", () => {
  it("creates, saves and runs the M1 exit-gate workflow with core nodes and the fake provider", async () => {
    const r = await runtime();
    const created = await r.workflows.create({ name: "Hỏi AI rồi lưu" });
    expect(created.id).toBe("hoi-ai-roi-luu");
    await r.workflows.saveDraft(created.id, exitGate("ignored-id"));
    expect((await r.workflows.get(created.id))?.draft.id).toBe(created.id);
    r.startWorker();
    const { runId } = await r.engine.start({
      workflowId: created.id,
      version: "draft",
      inputs: { topic: "AI" },
      trigger: "manual",
    });
    await waitFor(async () => (await r.runs.getRun(runId))?.status === "succeeded");
    const nodes = await r.runs.nodeRunsOf(runId);
    const saved = nodes.find((n) => n.nodeId === "save")?.output as {
      file: { id: string; path: string };
    };
    expect(await readFile(saved.file.path, "utf8")).toBe("Giải thích AI");
    expect(await r.artifacts.find(saved.file.id)).toMatchObject({
      mime: "text/plain",
      bytes: Buffer.byteLength("Giải thích AI"),
    });
    expect((await r.workflows.list())[0]).toMatchObject({
      id: created.id,
      lastRun: { status: "succeeded" },
    });
  });

  it("keeps unique workflow ids, imports documents, rejects invalid ones and deletes", async () => {
    const r = await runtime();
    expect((await r.workflows.create({ name: "Hỏi AI rồi lưu" })).id).toBe("hoi-ai-roi-luu");
    expect((await r.workflows.create({ name: "Hỏi AI rồi lưu" })).id).toBe("hoi-ai-roi-luu-2");
    expect((await r.workflows.create({ name: "AI" })).id).toBe("workflow-ai");
    const imported = await r.workflows.create({ doc: exitGate("whatever") });
    expect(imported.draft.nodes).toHaveLength(3);
    await expect(r.workflows.create({ doc: { nope: 1 } })).rejects.toMatchObject({
      code: "WORKFLOW_INVALID",
    });
    await expect(r.workflows.saveDraft("ghost", exitGate("x"))).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(await r.workflows.remove(imported.id)).toBe(true);
    expect(await r.workflows.get(imported.id)).toBeUndefined();
    expect(await r.workflows.load("ghost", "draft")).toBeUndefined();
    expect(await r.workflows.load("hoi-ai-roi-luu", "latest")).toBeUndefined();
  });

  it("uses the default model from settings for AI nodes without a provider", async () => {
    const r = await runtime();
    await r.settings.update({ defaultModel: "fake:echo", wizardDone: true });
    const wf = await r.workflows.create({ name: "Default model" });
    const doc = exitGate(wf.id);
    delete (doc.nodes[1] as { provider?: unknown }).provider;
    await r.workflows.saveDraft(wf.id, doc);
    r.startWorker();
    const { runId } = await r.engine.start({
      workflowId: wf.id,
      version: "draft",
      inputs: { topic: "x" },
      trigger: "manual",
    });
    await waitFor(async () =>
      ["succeeded", "failed"].includes((await r.runs.getRun(runId))?.status ?? ""),
    );
    expect((await r.runs.getRun(runId))?.status).toBe("succeeded");
    expect(JSON.parse(await readFile(join(dir, "settings.json"), "utf8"))).toMatchObject({
      defaultModel: "fake:echo",
      wizardDone: true,
    });
  });

  it("refuses Postgres for now", async () => {
    dir = await mkdtemp(join(tmpdir(), "agentloom-rt-"));
    await expect(
      createRuntime({
        dataDir: dir,
        masterKey: randomBytes(32),
        dbUrl: "postgres://u:p@127.0.0.1:1/x",
      }),
    ).rejects.toBeTruthy();
  });
});
