import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { startServer } from "../src/start-server.js";

let dir: string | undefined;
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
});

/** Never touch the real OS keychain in tests: no keychain → the key file in the temp data dir. */
const noKeychain = { keychain: null, env: {} } as const;

describe("startServer", () => {
  it("creates the data dir, serves health and closes", async () => {
    dir = await mkdtemp(join(tmpdir(), "agentloom-server-"));
    const dataDir = join(dir, "nested", "data");
    const server = await startServer(
      {
        port: 0,
        host: "127.0.0.1",
        auth: false,
        dataDir,
        logLevel: "silent",
      },
      noKeychain,
    );
    expect((await stat(dataDir)).isDirectory()).toBe(true);
    expect(server.url).toBe(`http://127.0.0.1:${server.port}`);
    expect(server.masterKeySource).toBe("file");
    const res = await fetch(`${server.url}/api/v1/health`);
    expect(await res.json()).toMatchObject({ ok: true });
    await server.close();
    await expect(fetch(`${server.url}/api/v1/health`)).rejects.toThrow();
  });

  it("shows 0.0.0.0 as 127.0.0.1 and rejects a busy port", async () => {
    dir = await mkdtemp(join(tmpdir(), "agentloom-server-"));
    const a = await startServer(
      {
        port: 0,
        host: "0.0.0.0",
        auth: true,
        dataDir: dir,
        logLevel: "silent",
      },
      noKeychain,
    );
    expect(a.url).toBe(`http://127.0.0.1:${a.port}`);
    await expect(
      startServer(
        { port: a.port, host: "0.0.0.0", auth: true, dataDir: dir, logLevel: "silent" },
        noKeychain,
      ),
    ).rejects.toThrow(/EADDRINUSE/);
    await a.close();
  });
});
