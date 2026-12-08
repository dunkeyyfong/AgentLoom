import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRuntime, type Runtime } from "@agentloom/core";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../src/create-app.js";
import { startServer } from "../src/start-server.js";
import { createStudioAuth } from "../src/studio/studio-auth.js";

let rt: Runtime | undefined;
let dir = "";
afterEach(async () => {
  await rt?.close();
  rt = undefined;
  if (dir) await rm(dir, { recursive: true, force: true });
  dir = "";
});

const S = "http://localhost/api/studio";

async function studio(
  opts: { required?: boolean; password?: string; allowedOrigins?: string[] } = {},
) {
  dir = await mkdtemp(join(tmpdir(), "agentloom-studio-"));
  rt = await createRuntime({ dataDir: dir, masterKey: randomBytes(32), fakeProvider: true });
  const auth = await createStudioAuth({
    required: opts.required ?? false,
    dataDir: dir,
    password: opts.password,
  });
  const app = createApp({
    studio: { runtime: rt, auth, allowedOrigins: opts.allowedOrigins },
  });
  let cookie = "";
  const call = async (method: string, path: string, json?: unknown) => {
    const res = await app.request(`${S}${path}`, {
      method,
      headers: {
        ...(json === undefined ? {} : { "content-type": "application/json" }),
        ...(cookie ? { cookie } : {}),
      },
      ...(json === undefined ? {} : { body: JSON.stringify(json) }),
    });
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0] ?? "";
    return res;
  };
  return { app, call, runtime: rt };
}

const doc = (id: string) => ({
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
  for (let i = 0; i < 500; i++) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error("timeout");
}

describe("studio auth", () => {
  it("is open when auth is off", async () => {
    const { call } = await studio();
    expect(await (await call("GET", "/auth")).json()).toEqual({
      required: false,
      configured: false,
      signedIn: true,
    });
    expect((await call("GET", "/settings")).status).toBe(200);
  });

  it("requires a session; setup, logout, login, wrong password, weak password", async () => {
    const { call } = await studio({ required: true });
    const denied = await call("GET", "/workflows");
    expect(denied.status).toBe(401);
    expect(await denied.json()).toMatchObject({ error: { code: "AUTH_REQUIRED" } });
    expect((await call("POST", "/auth/setup", { password: "short" })).status).toBe(400);
    const setup = await call("POST", "/auth/setup", { password: "correct horse" });
    expect(setup.status).toBe(200);
    expect(setup.headers.get("set-cookie")).toMatch(/agentloom_session=.+HttpOnly/i);
    expect((await call("GET", "/workflows")).status).toBe(200);
    expect((await call("POST", "/auth/setup", { password: "another one" })).status).toBe(401);
    expect((await call("POST", "/auth/logout")).status).toBe(204);
    expect((await call("GET", "/workflows")).status).toBe(401);
    expect((await call("POST", "/auth/login", { password: "wrong pass" })).status).toBe(401);
    expect((await call("POST", "/auth/login", { password: "correct horse" })).status).toBe(200);
    expect(await (await call("GET", "/auth")).json()).toEqual({
      required: true,
      configured: true,
      signedIn: true,
    });
  });

  it("takes the password from AGENTLOOM_PASSWORD and keeps it across restarts", async () => {
    const first = await studio({ required: true, password: "from the env" });
    expect((await first.call("POST", "/auth/login", { password: "from the env" })).status).toBe(
      200,
    );
    const again = await createStudioAuth({ required: true, dataDir: dir });
    expect(again.configured()).toBe(true);
    await expect(again.login("from the env")).resolves.toEqual(expect.any(String));
    expect(again.valid("not-a-token")).toBe(false);
    expect(again.valid(undefined)).toBe(false);
  });
});

describe("studio origin check", () => {
  it("allows no Origin, the same host and listed origins; refuses other sites", async () => {
    const { app } = await studio({ allowedOrigins: ["http://localhost:5173"] });
    const get = (headers: Record<string, string>) =>
      app.request(`${S}/settings`, { headers: { host: "localhost", ...headers } });
    expect((await get({})).status).toBe(200);
    expect((await get({ origin: "http://localhost" })).status).toBe(200);
    expect((await get({ origin: "http://localhost:5173" })).status).toBe(200);
    const evil = await app.request(`${S}/runs`, {
      method: "POST",
      headers: { host: "localhost", origin: "https://evil.example", "content-type": "text/plain" },
      body: JSON.stringify({ workflowId: "x" }),
    });
    expect(evil.status).toBe(403);
    expect(await evil.json()).toMatchObject({ error: { code: "ORIGIN_NOT_ALLOWED" } });
    expect((await get({ origin: "null" })).status).toBe(403);
  });
});

describe("studio routes", () => {
  it("serves the node types the Studio mock mode uses (apps/web/src/mocks/fixtures/node-types.json)", async () => {
    const { call } = await studio();
    const fixture = JSON.parse(
      await readFile(
        new URL("../../web/src/mocks/fixtures/node-types.json", import.meta.url),
        "utf8",
      ),
    );
    // On a mismatch, refresh the fixture from GET /api/studio/node-types (studio-ui.md §21.4).
    expect(await (await call("GET", "/node-types")).json()).toEqual(fixture);
  });

  it("runs through the chosen step and leaves following steps unstarted", async () => {
    const { call, runtime } = await studio();
    const created = await call("POST", "/workflows", { doc: doc("test-partial") });
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: string };
    const response = await call("POST", "/runs", {
      workflowId: id,
      inputs: { topic: "AI" },
      stopAfter: "ask",
    });
    expect(response.status).toBe(201);
    const { runId } = (await response.json()) as { runId: string };
    await runtime.engine.drain();
    expect((await runtime.runs.nodeRunsOf(runId)).map(({ nodeId }) => nodeId)).toEqual([
      "ask",
      "input",
    ]);
    expect(await (await call("GET", `/runs/${runId}`)).json()).toMatchObject({
      run: { status: "succeeded", stopAfter: "ask" },
    });
    expect((await call("GET", `/runs/${runId}/nodes/save`)).status).toBe(404);
  });

  it("creates, saves and runs a workflow; reads run, node and file", async () => {
    const { app, call, runtime } = await studio();
    runtime.startWorker();
    const types = (await (await call("GET", "/node-types")).json()) as {
      type: string;
      version: number;
    }[];
    expect(types.map((t) => `${t.type}@${t.version}`)).toContain("ai.prompt@1");

    expect((await call("POST", "/workflows", {})).status).toBe(400);
    const created = await call("POST", "/workflows", { name: "Hỏi AI rồi lưu" });
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: string };
    expect((await call("PUT", `/workflows/${id}/draft`, doc("anything"))).status).toBe(200);
    expect(await (await call("GET", `/workflows/${id}`)).json()).toMatchObject({
      draft: { id, nodes: expect.any(Array) },
    });
    expect((await call("GET", "/workflows/ghost")).status).toBe(404);

    const started = await call("POST", "/runs", { workflowId: id, inputs: { topic: "AI" } });
    expect(started.status).toBe(201);
    const { runId } = (await started.json()) as { runId: string };
    await waitFor(async () => (await runtime.runs.getRun(runId))?.status === "succeeded");
    const detail = (await (await call("GET", `/runs/${runId}`)).json()) as {
      run: { status: string };
      nodes: { nodeId: string; output?: unknown }[];
    };
    expect(detail.run.status).toBe("succeeded");
    expect(detail.nodes.map((n) => n.nodeId).sort()).toEqual(["ask", "input", "save"]);
    expect(detail.nodes.every((n) => n.output === undefined)).toBe(true);

    const node = (await (await call("GET", `/runs/${runId}/nodes/save`)).json()) as {
      output: { file: { id: string } };
      attempts: unknown[];
    };
    expect(node.attempts).toHaveLength(1);
    const file = await call("GET", `/files/${node.output.file.id}`);
    expect(file.headers.get("content-type")).toBe("text/plain");
    expect(await file.text()).toBe("Giải thích AI");
    const bytes = Buffer.from("Giải thích AI");
    const part = await app.request(`${S}/files/${node.output.file.id}`, {
      headers: { range: "bytes=0-3" },
    });
    expect(part.status).toBe(206);
    expect(part.headers.get("content-range")).toBe(`bytes 0-3/${bytes.length}`);
    expect(Buffer.from(await part.arrayBuffer())).toEqual(bytes.subarray(0, 4));
    const tail = await app.request(`${S}/files/${node.output.file.id}`, {
      headers: { range: "bytes=-2" },
    });
    expect(await tail.text()).toBe("AI");
    const open = await app.request(`${S}/files/${node.output.file.id}`, {
      headers: { range: `bytes=${bytes.length - 2}-` },
    });
    expect(await open.text()).toBe("AI");
    const past = await app.request(`${S}/files/${node.output.file.id}`, {
      headers: { range: "bytes=999-" },
    });
    expect(past.status).toBe(416);
    expect((await call("GET", "/files/nope")).status).toBe(404);
    expect((await call("GET", `/runs/${runId}/nodes/ghost`)).status).toBe(404);
    expect((await call("GET", "/runs/ghost")).status).toBe(404);

    const list = (await (await call("GET", `/runs?workflowId=${id}&limit=1`)).json()) as {
      items: { id: string }[];
      nextCursor?: string;
    };
    expect(list.items.map((r) => r.id)).toEqual([runId]);
    expect(list.nextCursor).toEqual(expect.any(String));
    expect(
      ((await (await call("GET", `/runs?cursor=${list.nextCursor}`)).json()) as { items: [] })
        .items,
    ).toEqual([]);
    expect(
      ((await (await call("GET", "/runs?status=failed")).json()) as { items: [] }).items,
    ).toEqual([]);

    const rerun = await call("POST", `/runs/${runId}/rerun-from`, {
      nodeId: "save",
      overrides: { ask: { text: "khác" } },
    });
    expect(rerun.status).toBe(201);
    const second = ((await rerun.json()) as { runId: string }).runId;
    await waitFor(async () => (await runtime.runs.getRun(second))?.status === "succeeded");
    expect((await call("POST", `/runs/${second}/cancel`)).status).toBe(204);

    const wfs = (await (await call("GET", "/workflows?limit=1")).json()) as {
      items: { id: string; lastRun?: unknown }[];
    };
    expect(wfs.items[0]).toMatchObject({ id, lastRun: { status: "succeeded" } });
    expect((await call("DELETE", `/workflows/${id}`)).status).toBe(204);
    expect((await call("DELETE", `/workflows/${id}`)).status).toBe(404);
  });

  it("imports a document, rejects a bad run request", async () => {
    const { call } = await studio();
    const created = await call("POST", "/workflows", { doc: doc("imported-flow") });
    expect(created.status).toBe(201);
    expect(((await created.json()) as { id: string }).id).toBe("imported-flow");
    const bad = await call("POST", "/runs", { workflowId: "imported-flow", extra: 1 });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ error: { code: "INPUT_INVALID" } });
    expect((await call("POST", "/runs", { workflowId: "ghost" })).status).toBe(404);
  });

  it("manages providers, credentials and settings without leaking keys", async () => {
    const { call } = await studio();
    const providers = (await (await call("GET", "/providers")).json()) as { id: string }[];
    expect(providers.map((p) => p.id)).toContain("fake");
    expect(await (await call("GET", "/providers/fake/models")).json()).toEqual([
      expect.objectContaining({ id: "echo" }),
    ]);
    expect((await call("POST", "/providers/fake/health")).status).toBe(200);
    expect((await call("POST", "/providers", { id: "nourl" })).status).toBe(400);
    const added = await call("POST", "/providers", {
      id: "my-gw",
      baseUrl: "https://gw.invalid/v1",
      apiKey: "sk-test-secret-9876",
    });
    expect(added.status).toBe(201);
    expect(JSON.stringify(await (await call("GET", "/providers")).json())).not.toContain("sk-test");
    expect((await call("DELETE", "/providers/my-gw")).status).toBe(204);
    expect((await call("DELETE", "/providers/my-gw")).status).toBe(404);
    expect((await call("GET", "/providers/ghost/models")).status).toBe(404);

    const saved = await call("PUT", "/credentials/github.token", { value: "ghp_abcdef1234" });
    expect(await saved.json()).toMatchObject({ name: "github.token", hint: "••••1234" });
    const creds = await (await call("GET", "/credentials")).json();
    expect(JSON.stringify(creds)).not.toContain("ghp_");
    expect((await call("PUT", "/credentials/x", {})).status).toBe(400);
    expect((await call("DELETE", "/credentials/github.token")).status).toBe(204);
    expect((await call("DELETE", "/credentials/github.token")).status).toBe(404);

    expect(await (await call("GET", "/settings")).json()).toMatchObject({
      theme: "system",
      defaultMode: "simple",
      wizardDone: false,
    });
    expect(
      await (await call("PUT", "/settings", { language: "vi", defaultModel: "fake:echo" })).json(),
    ).toMatchObject({ language: "vi", defaultModel: "fake:echo" });
    expect((await call("PUT", "/settings", { theme: "pink" })).status).toBe(400);
  });
});

describe("studio websocket", () => {
  it("streams run events after subscribe and reports bad messages", async () => {
    dir = await mkdtemp(join(tmpdir(), "agentloom-ws-"));
    const server = await startServer(
      { port: 0, host: "127.0.0.1", auth: false, dataDir: dir, logLevel: "silent" },
      { keychain: null, env: {}, fakeProvider: true },
    );
    try {
      await server.runtime.workflows.create({ doc: doc("ws-flow") });
      const { runId } = await server.runtime.engine.start({
        workflowId: "ws-flow",
        version: "draft",
        inputs: { topic: "AI" },
        trigger: "manual",
      });
      const ws = new WebSocket(`${server.url.replace("http", "ws")}/api/studio/ws`);
      const messages: { type: string; event?: { type: string } }[] = [];
      const finished = new Promise<void>((resolve) => {
        ws.addEventListener("message", (m) => {
          const msg = JSON.parse(String(m.data)) as { type: string; event?: { type: string } };
          messages.push(msg);
          if (msg.event?.type === "run.finished") resolve();
        });
      });
      await new Promise((r) => ws.addEventListener("open", r));
      ws.send("not json");
      ws.send(JSON.stringify({ type: "subscribe", runId }));
      await finished;
      expect(messages[0]).toMatchObject({ type: "error", error: { code: "INPUT_INVALID" } });
      expect(messages.filter((m) => m.type === "event").map((m) => m.event?.type)).toContain(
        "node.succeeded",
      );
      ws.send(JSON.stringify({ type: "subscribe", runId: "ghost" }));
      await waitFor(async () => messages.some((m) => m.type === "error" && "runId" in m));
      ws.send(JSON.stringify({ type: "unsubscribe", runId }));
      const evil = new WebSocket(`${server.url.replace("http", "ws")}/api/studio/ws`, {
        headers: { origin: "https://evil.example" },
      } as never);
      await new Promise((r) => evil.addEventListener("error", r));
      // Left open on purpose: close() must not hang on a connected Studio tab.
      const closed = new Promise((r) => ws.addEventListener("close", r));
      await server.close();
      await closed;
    } catch (err) {
      await server.close();
      throw err;
    }
  });
});
