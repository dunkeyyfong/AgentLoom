import { describe, expect, it } from "vitest";
import { useRunStore } from "../../src/stores/run-store.js";
import { INSPECTOR_MAX, INSPECTOR_MIN, useUiStore } from "../../src/stores/ui-store.js";

describe("ui store (§5)", () => {
  it("clamps panel sizes, toggles mode and groups, remembers recent types, persists", () => {
    const ui = useUiStore.getState();
    ui.setInspectorWidth(9999);
    expect(useUiStore.getState().inspectorWidth).toBe(INSPECTOR_MAX);
    ui.setInspectorWidth(1);
    expect(useUiStore.getState().inspectorWidth).toBe(INSPECTOR_MIN);
    ui.setConsoleHeight(5000, 1000);
    expect(useUiStore.getState().consoleHeight).toBe(600);
    ui.setConsoleHeight(10);
    expect(useUiStore.getState().consoleHeight).toBe(160);
    ui.toggleMode();
    expect(useUiStore.getState().mode).toBe("advanced");
    ui.setMode("simple");
    ui.toggleGroup("logic");
    expect(useUiStore.getState().closedGroups).toEqual(["logic"]);
    ui.toggleGroup("logic");
    expect(useUiStore.getState().closedGroups).toEqual([]);
    for (const t of ["a", "b", "c", "d", "e", "f", "b"]) ui.noteUsed(t);
    expect(useUiStore.getState().recent).toEqual(["b", "f", "e", "d", "c"]);
    ui.setPaletteCollapsed(true);
    ui.setConsoleOpen(true);
    const saved = JSON.parse(localStorage.getItem("agentloom.ui.v1") ?? "{}");
    expect(saved.state).toMatchObject({
      paletteCollapsed: true,
      consoleOpen: true,
      recent: ["b", "f", "e", "d", "c"],
    });
  });

  it("run store keeps per-node states and error codes", () => {
    const r = useRunStore.getState();
    r.setNodeState("ask", "failed", "PROVIDER_RATE_LIMIT");
    expect(useRunStore.getState().errors).toEqual({ ask: "PROVIDER_RATE_LIMIT" });
    r.setNodeState("ask", "running");
    expect(useRunStore.getState()).toMatchObject({ states: { ask: "running" }, errors: {} });
    r.reset();
    expect(useRunStore.getState().states).toEqual({});
  });
});
