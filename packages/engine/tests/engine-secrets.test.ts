import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { createSqliteSecretStore } from "../src/sqlite-secret-store.js";
import { node, workflow } from "./fixtures/build.js";
import { type Harness, harness } from "./fixtures/runtime.js";

let h: Harness;
afterEach(async () => {
  await h.close();
});

const SECRET = "tok-SUPERSECRET-1234";

async function runSecretNode(config: Record<string, unknown>, save = true) {
  h = harness();
  const secrets = createSqliteSecretStore(h.db, randomBytes(32));
  if (save) await secrets.save({ name: "API_TOKEN", providerKind: "generic", value: SECRET });
  h.engine = h.newEngine({ secrets });
  const doc = workflow({
    nodes: [{ ...node("s", "test.secret@1", { config: config as never }), retry: { max: 0 } }],
    outputs: [{ key: "length", type: "json", from: "{{ nodes.s.output.length }}" }],
  });
  h.save(doc);
  const { runId } = await h.engine.start({ workflowId: doc.id, inputs: {}, trigger: "api" });
  await h.engine.drain();
  return { run: await h.store.getRun(runId), events: await h.store.listEvents(runId) };
}

describe("ctx.secrets (security.md §1, execution-engine §3)", () => {
  it("gives a node the secrets its type declares", async () => {
    const { run } = await runSecretNode({ name: "API_TOKEN" });
    expect(run).toMatchObject({ status: "succeeded", outputs: { length: SECRET.length } });
  });

  it("masks revealed values in the node's logs and error", async () => {
    const { run, events } = await runSecretNode({ name: "API_TOKEN", log: true, fail: true });
    expect(run?.status).toBe("failed");
    const text = JSON.stringify(events);
    expect(text).not.toContain(SECRET);
    expect(text).toContain("using ••••");
    expect(text).toContain("upstream rejected ••••");
  });

  it("refuses an undeclared name (INTERNAL_ERROR) and reports a missing one (SECRET_MISSING)", async () => {
    expect((await runSecretNode({ name: "OTHER" })).run).toMatchObject({
      status: "failed",
      errorCode: "INTERNAL_ERROR",
    });
    await h.close();
    expect((await runSecretNode({ name: "API_TOKEN" }, false)).run).toMatchObject({
      status: "failed",
      errorCode: "SECRET_MISSING",
    });
  });
});
