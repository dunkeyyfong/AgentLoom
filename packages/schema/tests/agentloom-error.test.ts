import { describe, expect, it } from "vitest";
import {
  AgentLoomError,
  isAgentLoomError,
  SerializedError,
  serializeError,
} from "../src/agentloom-error.js";
import { ERROR_CODES, ErrorCode, errorCodeDefaults } from "../src/error-codes.js";

describe("error codes", () => {
  it("contains every code listed in execution-engine §14 plus the schema codes, without duplicates", () => {
    const spec14 =
      `NODE_TYPE_MISSING NODE_CONFIG_INVALID GRAPH_CYCLE GRAPH_INVALID PORT_TYPE_MISMATCH PORT_REQUIRED
      EXPR_SYNTAX EXPR_UNKNOWN_REF EXPR_NOT_ANCESTOR PROVIDER_AUTH PROVIDER_RATE_LIMIT PROVIDER_QUOTA
      PROVIDER_TIMEOUT PROVIDER_UNAVAILABLE PROVIDER_INVALID_OUTPUT MODEL_CAPABILITY_MISSING
      CLI_NOT_INSTALLED CLI_NOT_LOGGED_IN CLI_QUOTA_EXCEEDED CLI_VERSION_UNSUPPORTED CLI_FAILED
      MCP_SERVER_UNAVAILABLE MCP_TOOL_DENIED MCP_TOOL_FAILED WORKER_NOT_INSTALLED ENGINE_NOT_INSTALLED
      WORKER_CRASH FFMPEG_FAILED BUDGET_EXCEEDED RUN_CANCELLED NODE_TIMEOUT SECRET_MISSING
      API_KEY_INVALID AUTH_REQUIRED ORIGIN_NOT_ALLOWED API_SCOPE_DENIED API_RATE_LIMITED WORKFLOW_INVALID WORKFLOW_SCHEMA_UNSUPPORTED INPUT_INVALID
      CONFIG_INVALID NOT_FOUND INTERNAL_ERROR`.split(/\s+/);
    expect([...ERROR_CODES].sort()).toEqual([...spec14].sort());
    expect(new Set(ERROR_CODES).size).toBe(ERROR_CODES.length);
    for (const code of ERROR_CODES) expect(code).toMatch(/^[A-Z]+(_[A-Z]+)+$/);
  });

  it("classifies transient errors as retryable with an ErrorClass", () => {
    expect(errorCodeDefaults("PROVIDER_RATE_LIMIT")).toEqual({
      retryable: true,
      errorClass: "rate_limit",
    });
    expect(errorCodeDefaults("PROVIDER_QUOTA")).toEqual({ retryable: false, errorClass: "quota" });
    expect(errorCodeDefaults("GRAPH_CYCLE")).toEqual({ retryable: false });
  });
});

describe("AgentLoomError", () => {
  it("uses per-code defaults and keeps cause", () => {
    const cause = new Error("429");
    const err = new AgentLoomError({ code: "PROVIDER_RATE_LIMIT", message: "Rate limited", cause });
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe("AgentLoomError");
    expect(err.retryable).toBe(true);
    expect(err.errorClass).toBe("rate_limit");
    expect(err.cause).toBe(cause);
    expect(err.hint).toBeUndefined();
  });

  it("lets the thrower override retryable and class", () => {
    const err = new AgentLoomError({
      code: "CLI_FAILED",
      message: "x",
      retryable: true,
      errorClass: "network",
    });
    expect([err.retryable, err.errorClass]).toEqual([true, "network"]);
  });

  it("serializes without stack/cause and omits empty fields", () => {
    const err = new AgentLoomError({
      code: "PROVIDER_RATE_LIMIT",
      message: "Rate limited by OpenRouter",
      hint: "Wait a moment",
      details: { retryAfterMs: 2000 },
      cause: new Error("secret-bearing upstream body"),
    });
    const json = err.toJSON();
    expect(json).toEqual({
      code: "PROVIDER_RATE_LIMIT",
      message: "Rate limited by OpenRouter",
      hint: "Wait a moment",
      retryable: true,
      errorClass: "rate_limit",
      details: { retryAfterMs: 2000 },
    });
    expect(JSON.stringify(err)).not.toContain("secret");
    expect(new AgentLoomError({ code: "GRAPH_CYCLE", message: "c" }).toJSON()).toEqual({
      code: "GRAPH_CYCLE",
      message: "c",
      retryable: false,
    });
  });

  it("round-trips through fromJSON and rejects bad payloads", () => {
    const err = new AgentLoomError({ code: "NODE_TIMEOUT", message: "t", details: { ms: 5 } });
    expect(AgentLoomError.fromJSON(JSON.parse(JSON.stringify(err))).toJSON()).toEqual(err.toJSON());
    expect(() =>
      AgentLoomError.fromJSON({ code: "NOPE", message: "x", retryable: false }),
    ).toThrow();
  });
});

describe("isAgentLoomError / serializeError", () => {
  const foreign = {
    name: "AgentLoomError",
    code: "SECRET_MISSING",
    message: "m",
    toJSON: () => ({ code: "SECRET_MISSING", message: "m", retryable: false }),
  };

  it("recognises instances and structurally-equal errors from another package copy", () => {
    expect(isAgentLoomError(new AgentLoomError({ code: "RUN_CANCELLED", message: "c" }))).toBe(
      true,
    );
    expect(isAgentLoomError(foreign)).toBe(true);
    for (const v of [
      null,
      "x",
      new Error("x"),
      { name: "AgentLoomError", code: "NOPE", toJSON() {} },
      { ...foreign, toJSON: 1 },
      { name: "AgentLoomError" },
    ]) {
      expect(isAgentLoomError(v)).toBe(false);
    }
  });

  it("maps anything thrown to a valid SerializedError", () => {
    expect(serializeError(foreign)).toEqual({
      code: "SECRET_MISSING",
      message: "m",
      retryable: false,
    });
    expect(serializeError(new TypeError("bad"))).toEqual({
      code: "INTERNAL_ERROR",
      message: "bad",
      retryable: false,
    });
    expect(serializeError("str")).toEqual({
      code: "INTERNAL_ERROR",
      message: "Unknown error",
      retryable: false,
    });
    expect(SerializedError.safeParse(serializeError(42)).success).toBe(true);
    expect(ErrorCode.safeParse(serializeError(undefined).code).success).toBe(true);
  });
});
