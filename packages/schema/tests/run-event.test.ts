import { describe, expect, it } from "vitest";
import { RunEvent } from "../src/run-event.js";

const at = "2026-11-29T08:00:00.000Z";
const error = { code: "NODE_TIMEOUT", message: "slow", retryable: true, errorClass: "timeout" };

describe("RunEvent (execution-engine §10)", () => {
  it.each([
    { seq: 1, type: "run.started", runId: "r1", at },
    { seq: 2, type: "node.started", nodeId: "a", attempt: 1, at },
    { seq: 3, type: "node.progress", nodeId: "a", fraction: 0.5, message: "half" },
    { seq: 4, type: "node.text_delta", nodeId: "a", text: "Hel" },
    {
      seq: 5,
      type: "node.tool_call",
      nodeId: "a",
      tool: "fs.read",
      args: { p: 1 },
      approval: "auto",
    },
    { seq: 6, type: "node.tool_result", nodeId: "a", tool: "fs.read", ok: true },
    { seq: 7, type: "node.log", nodeId: "a", level: "warn", message: "careful" },
    { seq: 8, type: "node.succeeded", nodeId: "a", outputSummary: { text: "hi" } },
    { seq: 9, type: "node.cached", nodeId: "b" },
    { seq: 10, type: "node.skipped", nodeId: "c" },
    { seq: 11, type: "node.failed", nodeId: "d", error, willRetry: false },
    { seq: 12, type: "run.waiting_human", nodeId: "e", request: { title: "Check", data: [1] } },
    { seq: 13, type: "run.usage", tokensIn: 10, tokensOut: 5, costUsd: 0.01 },
    { seq: 14, type: "run.finished", status: "succeeded", outputs: { x: 1 } },
  ])("accepts $type", (event) => {
    expect(RunEvent.safeParse(event).error?.issues ?? []).toEqual([]);
  });

  it.each([
    ["seq 0", { seq: 0, type: "run.started", runId: "r", at }],
    ["unknown type", { seq: 1, type: "node.exploded", nodeId: "a" }],
    ["fraction > 1", { seq: 1, type: "node.progress", nodeId: "a", fraction: 2 }],
    ["extra key", { seq: 1, type: "node.skipped", nodeId: "a", why: "x" }],
    ["bad status", { seq: 1, type: "run.finished", status: "done" }],
    ["bad time", { seq: 1, type: "run.started", runId: "r", at: "yesterday" }],
  ])("rejects %s", (_name, event) => {
    expect(RunEvent.safeParse(event).success).toBe(false);
  });
});
