import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { openPostgres } from "../src/dialect/pg/open-postgres.js";
import { type DatabaseOpeners, openDatabase, SQLITE_FILE_NAME } from "../src/open-database.js";
import { tempDir } from "./helpers.js";

function fakeOpeners() {
  const close = vi.fn(async () => {});
  const openers = {
    openSqlite: vi.fn((file: string) => ({ dialect: "sqlite", file, close }) as never),
    openPostgres: vi.fn(async (url: string) => ({ dialect: "postgres", url, close }) as never),
  } satisfies DatabaseOpeners;
  return openers;
}

describe("openDatabase", () => {
  it("uses SQLite in the data dir when no URL is set", async () => {
    const o = fakeOpeners();
    await openDatabase({ dataDir: "/data" }, o);
    await openDatabase({ dataDir: "/data", url: "  " }, o);
    expect(o.openSqlite).toHaveBeenCalledWith(join("/data", SQLITE_FILE_NAME));
    expect(o.openSqlite).toHaveBeenCalledTimes(2);
    expect(o.openPostgres).not.toHaveBeenCalled();
  });

  it("uses Postgres for postgres:// and postgresql:// URLs", async () => {
    const o = fakeOpeners();
    await openDatabase({ dataDir: "/d", url: "postgres://u:p@h/db" }, o);
    await openDatabase({ dataDir: "/d", url: "POSTGRESQL://h/db" }, o);
    expect(o.openPostgres).toHaveBeenCalledTimes(2);
  });

  it("rejects other URLs without echoing them", async () => {
    const err = await openDatabase(
      { dataDir: "/d", url: "mysql://root:hunter2@h/db" },
      fakeOpeners(),
    ).catch((e: unknown) => e);
    expect(err).toMatchObject({ code: "CONFIG_INVALID", details: { setting: "AGENTLOOM_DB_URL" } });
    expect(String((err as Error).message)).not.toContain("hunter2");
  });

  it("opens a real SQLite file by default", async () => {
    const tmp = tempDir();
    try {
      const db = await openDatabase({ dataDir: tmp.dir });
      expect(db.dialect).toBe("sqlite");
      await db.close();
    } finally {
      tmp.cleanup();
    }
  });
});

describe("openPostgres", () => {
  it("fails cleanly when the server is unreachable", async () => {
    await expect(openPostgres("postgres://agentloom:pw@127.0.0.1:1/none")).rejects.toThrow();
    await expect(
      openDatabase({ dataDir: "/d", url: "postgres://u:p@127.0.0.1:1/none" }),
    ).rejects.toThrow();
  });

  it("connects lazily when migrations are skipped and closes the pool", async () => {
    const db = await openPostgres("postgres://agentloom:pw@127.0.0.1:1/none", { migrate: false });
    expect(db.dialect).toBe("postgres");
    await db.close();
  });
});
