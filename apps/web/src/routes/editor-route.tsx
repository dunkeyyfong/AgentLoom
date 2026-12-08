import { ReactFlowProvider } from "@xyflow/react";
import { Monitor } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { useNodeTypes, useWorkflow } from "../api/queries.js";
import { EmptyState } from "../components/common/empty-state.js";
import { ErrorCallout } from "../components/common/error-callout.js";
import { Canvas } from "../components/editor/canvas/canvas.js";
import { Console } from "../components/editor/console/console.js";
import { Inspector } from "../components/editor/inspector/inspector.js";
import { Palette } from "../components/editor/palette/palette.js";
import { ResizeHandle } from "../components/editor/resize-handle.js";
import { useAutosave } from "../components/editor/use-autosave.js";
import { useEditorShortcuts } from "../components/editor/use-editor-shortcuts.js";
import { TopBar } from "../components/shell/top-bar.js";
import { Button } from "../components/ui/button.js";
import { LAST_WORKFLOW_KEY } from "../lib/last-workflow.js";
import { useViewportWidth } from "../lib/use-viewport-width.js";
import { useGraphStore } from "../stores/graph-store.js";
import { useUiStore } from "../stores/ui-store.js";

function EditorLayout({ workflowId }: { workflowId: string }) {
  const { t } = useTranslation("editor");
  const { flush } = useAutosave(workflowId);
  useEditorShortcuts();
  const inspectorWidth = useUiStore((s) => s.inspectorWidth);
  const consoleOpen = useUiStore((s) => s.consoleOpen);
  const consoleHeight = useUiStore((s) => s.consoleHeight);
  return (
    <div className="flex h-full flex-col">
      <TopBar onRetrySave={() => void flush()} />
      <div className="flex min-h-0 flex-1">
        <Palette />
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1">
            <div className="min-w-0 flex-1">
              <Canvas />
            </div>
            <ResizeHandle
              axis="x"
              label={t("resize.inspector")}
              start={inspectorWidth}
              onResize={(px) => useUiStore.getState().setInspectorWidth(px)}
            />
            <Inspector />
          </div>
          {consoleOpen && (
            <ResizeHandle
              axis="y"
              label={t("resize.console")}
              start={consoleHeight}
              onResize={(px) => useUiStore.getState().setConsoleHeight(px, window.innerHeight)}
            />
          )}
          <Console />
        </div>
      </div>
    </div>
  );
}

/** `/workflows/:id`: loads the draft into the graph store once per id, then the editor (§5). */
export function EditorRoute() {
  const { id = "" } = useParams();
  const { t } = useTranslation(["editor", "common"]);
  const workflow = useWorkflow(id);
  const types = useNodeTypes();
  const width = useViewportWidth();
  const [loadedId, setLoadedId] = useState<string>();
  const ready = useGraphStore((s) => s.doc?.id === id);

  useEffect(() => {
    if (workflow.data && loadedId !== id) {
      useGraphStore.getState().load(workflow.data.draft);
      setLoadedId(id);
      localStorage.setItem(LAST_WORKFLOW_KEY, id);
    }
  }, [workflow.data, id, loadedId]);

  if (width < 1024) {
    return (
      <EmptyState
        icon={<Monitor />}
        title={t("screenTooSmall")}
        actions={
          <Button asChild>
            <Link to="/workflows">{t("common:action.backToList")}</Link>
          </Button>
        }
      />
    );
  }
  const error = workflow.error ?? types.error;
  if (error) {
    const code = (error as { code?: string }).code ?? "INTERNAL_ERROR";
    if (code === "NOT_FOUND") localStorage.removeItem(LAST_WORKFLOW_KEY);
    return (
      <div className="m-auto flex max-w-md flex-col gap-3">
        <ErrorCallout code={code} />
        <Button asChild className="self-start">
          <Link to="/workflows">{t("common:action.backToList")}</Link>
        </Button>
      </div>
    );
  }
  if (loadedId !== id || !ready || !types.data) {
    return <p className="m-auto text-fg-muted">{t("common:loading")}</p>;
  }
  return (
    <ReactFlowProvider>
      <EditorLayout workflowId={id} />
    </ReactFlowProvider>
  );
}
