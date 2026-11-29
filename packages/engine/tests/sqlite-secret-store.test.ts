import { randomBytes } from "node:crypto";
import { openSqlite } from "@agentloom/db";
import { describe, expect, it } from "vitest";
import { createSqliteSecretStore } from "../src/sqlite-secret-store.js";

describe("SQLite secret store", () => {
  it("saves encrypted, lists without values, reveals, replaces by name, removes", async () => {
    const db = openSqlite(":memory:");
    let n = 0;
    const store = createSqliteSecretStore(db, randomBytes(32), { newId: () => `c${++n}` });
    expect(
      await store.save({
        name: "OPENROUTER_API_KEY",
        providerKind: "openrouter",
        value: "sk-or-v1-abcdefgh1234",
      }),
    ).toMatchObject({
      id: "c1",
      hint: "••••1234",
    });
    const raw = db.client.prepare("select * from credentials").all() as { ciphertext: Buffer }[];
    expect(raw[0]?.ciphertext.toString("utf8")).not.toContain("abcdefgh");
    await store.save({ name: "A_TOKEN", providerKind: "generic", value: "tok" });
    const list = await store.list();
    expect(list.map((s) => [s.name, s.hint])).toEqual([
      ["A_TOKEN", "••••"],
      ["OPENROUTER_API_KEY", "••••1234"],
    ]);
    expect(JSON.stringify(list)).not.toContain("abcdefgh");
    expect(await store.reveal("OPENROUTER_API_KEY")).toBe("sk-or-v1-abcdefgh1234");
    await store.save({
      name: "OPENROUTER_API_KEY",
      providerKind: "openrouter",
      value: "sk-or-v1-new-99998888",
    });
    expect(await store.reveal("OPENROUTER_API_KEY")).toBe("sk-or-v1-new-99998888");
    expect((await store.list()).filter((s) => s.name === "OPENROUTER_API_KEY")).toHaveLength(1);
    expect(await store.remove("A_TOKEN")).toBe(true);
    expect(await store.remove("A_TOKEN")).toBe(false);
    expect(await store.reveal("missing")).toBeUndefined();
    await expect(
      store.save({ name: "bad name!", providerKind: "x", value: "v" }),
    ).rejects.toMatchObject({ code: "CONFIG_INVALID" });
    const other = createSqliteSecretStore(db, randomBytes(32));
    await expect(other.reveal("OPENROUTER_API_KEY")).rejects.toMatchObject({
      code: "CONFIG_INVALID",
    });
    await db.close();
  });
});
