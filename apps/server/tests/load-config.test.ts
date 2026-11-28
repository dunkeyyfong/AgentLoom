import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { isLoopbackHost, loadConfig } from "../src/load-config.js";

const HOME = "/home/test";

function configError(fn: () => unknown) {
  try {
    fn();
  } catch (err) {
    return err as { code: string; details?: { setting?: string }; hint?: string };
  }
  throw new Error("expected CONFIG_INVALID");
}

describe("loadConfig", () => {
  it("uses safe defaults", () => {
    expect(loadConfig({}, {}, HOME)).toEqual({
      port: 4777,
      host: "127.0.0.1",
      auth: false,
      dataDir: join(HOME, ".agentloom"),
      logLevel: "info",
    });
  });

  it("reads env vars and lets CLI flags win", () => {
    const env = {
      AGENTLOOM_PORT: "5000",
      AGENTLOOM_HOST: "0.0.0.0",
      AGENTLOOM_AUTH: "ON",
      AGENTLOOM_DATA_DIR: "/data",
      AGENTLOOM_LOG_LEVEL: "debug",
    };
    expect(loadConfig(env, {}, HOME)).toEqual({
      port: 5000,
      host: "0.0.0.0",
      auth: true,
      dataDir: "/data",
      logLevel: "debug",
    });
    expect(
      loadConfig(env, { port: "6000", host: "127.0.0.1", dataDir: "~/x" }, HOME),
    ).toMatchObject({
      port: 6000,
      host: "127.0.0.1",
      dataDir: join(HOME, "x"),
    });
  });

  it("treats blank values as unset and expands ~", () => {
    expect(loadConfig({ AGENTLOOM_PORT: " ", AGENTLOOM_DATA_DIR: "~" }, {}, HOME)).toMatchObject({
      port: 4777,
      dataDir: HOME,
    });
    expect(loadConfig({ AGENTLOOM_DATA_DIR: "rel" }, {}, HOME).dataDir).toBe(resolve("rel"));
  });

  it("refuses a non-loopback host without auth", () => {
    const err = configError(() => loadConfig({ AGENTLOOM_HOST: "0.0.0.0" }, {}, HOME));
    expect(err).toMatchObject({ code: "CONFIG_INVALID", details: { setting: "AGENTLOOM_HOST" } });
    expect(err.hint).toContain("AGENTLOOM_AUTH=on");
    expect(() => loadConfig({}, { host: "192.168.1.5" }, HOME)).toThrow(/without authentication/);
  });

  it.each([
    [{ AGENTLOOM_PORT: "abc" }, {}, "AGENTLOOM_PORT"],
    [{ AGENTLOOM_PORT: "70000" }, {}, "AGENTLOOM_PORT"],
    [{}, { port: "-1" }, "--port"],
    [{ AGENTLOOM_AUTH: "yes" }, {}, "AGENTLOOM_AUTH"],
    [{ AGENTLOOM_LOG_LEVEL: "verbose" }, {}, "AGENTLOOM_LOG_LEVEL"],
  ])("rejects %o %o", (env, overrides, setting) => {
    expect(configError(() => loadConfig(env, overrides, HOME))).toMatchObject({
      code: "CONFIG_INVALID",
      details: { setting },
    });
  });
});

describe("isLoopbackHost", () => {
  it.each([
    ["127.0.0.1", true],
    ["127.1.2.3", true],
    ["localhost", true],
    ["::1", true],
    ["0.0.0.0", false],
    ["::", false],
    ["192.168.0.10", false],
    ["127.0.0.1.evil.com", false],
  ])("%s → %s", (host, expected) => {
    expect(isLoopbackHost(host)).toBe(expected);
  });
});
