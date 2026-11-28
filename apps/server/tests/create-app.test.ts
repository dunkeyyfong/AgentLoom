import { AgentLoomError } from "@agentloom/schema";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/create-app.js";

describe("createApp", () => {
  it("serves health with a request id", async () => {
    const res = await createApp({ version: "1.2.3" }).request("/api/v1/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, version: "1.2.3" });
    expect(res.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("returns NOT_FOUND in the public error shape", async () => {
    const res = await createApp().request("/api/v1/nope", { method: "POST" });
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: Record<string, unknown> };
    expect(body.error).toEqual({
      code: "NOT_FOUND",
      message: "No route for POST /api/v1/nope",
      requestId: res.headers.get("x-request-id"),
    });
  });

  it("maps AgentLoomError codes to statuses and hides internal messages", async () => {
    const app = createApp();
    app.get("/known", () => {
      throw new AgentLoomError({
        code: "API_SCOPE_DENIED",
        message: "no scope",
        hint: "add scope",
      });
    });
    app.get("/boom", () => {
      throw new Error("/secret/path leaked");
    });
    const known = await app.request("/known");
    expect(known.status).toBe(403);
    expect(await known.json()).toMatchObject({
      error: { code: "API_SCOPE_DENIED", message: "no scope", hint: "add scope" },
    });
    const boom = await app.request("/boom");
    expect(boom.status).toBe(500);
    expect(await boom.json()).toMatchObject({
      error: { code: "INTERNAL_ERROR", message: "Internal error" },
    });
    const other = createApp();
    other.get("/x", () => {
      throw new AgentLoomError({ code: "FFMPEG_FAILED", message: "ffmpeg" });
    });
    expect((await other.request("/x")).status).toBe(500);
  });
});
