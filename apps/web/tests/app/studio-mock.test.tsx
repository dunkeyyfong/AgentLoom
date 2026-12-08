import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { createMemoryRouter } from "react-router";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { keys } from "../../src/api/keys.js";
import { App, createQueryClient, routes } from "../../src/app.js";
import { demoWorkflow } from "../../src/mocks/fixtures/demo-workflow.js";
import { createMockHandlers } from "../../src/mocks/handlers.js";
import { useGraphStore } from "../../src/stores/graph-store.js";
import { useUiStore } from "../../src/stores/ui-store.js";

let mock = createMockHandlers();
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  server.resetHandlers();
  useUiStore.setState({ mode: "simple", recent: [], closedGroups: [], paletteCollapsed: false });
});
afterAll(() => server.close());

function renderAt(path: string, queryClient = createQueryClient()) {
  mock = createMockHandlers();
  server.use(...mock.handlers);
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<App router={router} queryClient={queryClient} />);
  return router;
}

describe("Studio against the mock API (§21.4)", () => {
  it("lists workflows, opens the demo, renders its steps in plan order", async () => {
    const router = renderAt("/");
    const row = await screen.findByTestId("workflow-row-demo");
    expect(row.textContent).toContain("Hỏi AI rồi lưu");
    fireEvent.click(within(row).getByText("Hỏi AI rồi lưu"));
    await screen.findByTestId("node-card-save", {}, { timeout: 5000 });
    expect(router.state.location.pathname).toBe("/workflows/demo");
    const card = screen.getByTestId("node-card-ask");
    expect(card.getAttribute("aria-label")).toBe("2. Hỏi AI, Not run");
    expect(screen.getByTestId("palette").textContent).toContain("Ask AI");
    expect(localStorage.getItem("agentloom.lastWorkflow")).toBe("demo");
  });

  it("waits for the current draft before showing the same workflow again", async () => {
    useGraphStore.getState().load({ ...demoWorkflow, name: "Old draft" });
    const queryClient = createQueryClient();
    let finishDraft!: () => void;
    const draftReady = new Promise<void>((resolve) => {
      finishDraft = resolve;
    });
    renderAt("/workflows/demo", queryClient);
    server.use(
      http.get("/api/studio/workflows/demo", async () => {
        await draftReady;
        return HttpResponse.json({ id: "demo", draft: demoWorkflow, versions: [] });
      }),
    );
    try {
      await waitFor(() => expect(queryClient.getQueryData(keys.nodeTypes())).toBeDefined());
      expect(screen.queryByTestId("palette")).toBeNull();
    } finally {
      finishDraft();
    }
    await screen.findByTestId("node-card-save");
    expect(useGraphStore.getState().doc?.name).toBe(demoWorkflow.name);
  });

  it("adds a step from the palette, undoes it and autosaves the draft", async () => {
    renderAt("/workflows/demo");
    await screen.findByTestId("node-card-save", {}, { timeout: 5000 });
    act(() => useGraphStore.getState().select({ nodes: ["save"], edges: [] }));
    fireEvent.click(screen.getByTestId("palette-item-ai-summarize"));
    await screen.findByTestId("node-card-summarize");
    const added = useGraphStore.getState().doc?.nodes.find((n) => n.id === "summarize");
    expect(added?.position).toEqual({ x: 992, y: 0 });
    expect(screen.getByTestId("inspector").textContent).toContain("Summarize");
    await waitFor(() => expect(mock.workflows.get("demo")?.draft.nodes).toHaveLength(4), {
      timeout: 3000,
    });
    expect(screen.getByTestId("topbar-save-status").textContent).toContain("Saved");
    fireEvent.click(screen.getByTestId("topbar-undo"));
    await waitFor(() => expect(screen.queryByTestId("node-card-summarize")).toBeNull());
    fireEvent.keyDown(window, { key: "y", ctrlKey: true });
    await screen.findByTestId("node-card-summarize");
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    await waitFor(() => expect(mock.workflows.get("demo")?.draft.nodes).toHaveLength(3), {
      timeout: 3000,
    });
  });

  it("renames the workflow, switches mode, deletes a connection from the inspector", async () => {
    renderAt("/workflows/demo");
    await screen.findByTestId("node-card-save", {}, { timeout: 5000 });
    fireEvent.click(screen.getByTestId("topbar-name"));
    const input = screen.getByTestId("topbar-name-input");
    fireEvent.change(input, { target: { value: "Bài viết" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(useGraphStore.getState().doc?.name).toBe("Bài viết");
    fireEvent.keyDown(window, { key: "M", ctrlKey: true, shiftKey: true });
    expect(useUiStore.getState().mode).toBe("advanced");
    expect(screen.getByTestId("node-card-ask").textContent).toContain("ai.prompt@1");
    act(() => useGraphStore.getState().select({ nodes: [], edges: ["e1"] }));
    fireEvent.click(await screen.findByTestId("inspector-delete-edge"));
    expect(useGraphStore.getState().doc?.edges.map((e) => e.id)).toEqual(["e2"]);
    act(() => useGraphStore.getState().select({ nodes: ["ask"], edges: [] }));
    fireEvent.keyDown(window, { key: "ArrowRight", shiftKey: true });
    expect(useGraphStore.getState().doc?.nodes[1]?.position).toEqual({ x: 400, y: 0 });
  });

  it("creates a workflow from the list and shows errors for an unknown one", async () => {
    const router = renderAt("/workflows");
    fireEvent.click(await screen.findByTestId("workflows-new"));
    await waitFor(() => expect(router.state.location.pathname).toBe("/workflows/new-workflow"));
    await screen.findByText("This workflow has no steps yet", {}, { timeout: 5000 });
    await act(() => router.navigate("/workflows/ghost"));
    expect(await screen.findByRole("alert")).toBeTruthy();
  });
});
