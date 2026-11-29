import {
  Check,
  CircleAlert,
  FileDown,
  FilePlus,
  FolderOpen,
  Loader,
  Menu as MenuIcon,
  Play,
  Redo2,
  Undo2,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useCreateWorkflow } from "../../api/queries.js";
import { downloadJson } from "../../lib/download.js";
import { updateWorkflowMeta } from "../../stores/commands.js";
import { useGraphStore } from "../../stores/graph-store.js";
import { useSaveStore } from "../../stores/save-store.js";
import { useUiStore } from "../../stores/ui-store.js";
import { toast } from "../common/toaster.js";
import { Button } from "../ui/button.js";
import { Menu, MenuItem, MenuSeparator } from "../ui/dropdown-menu.js";
import { Segmented } from "../ui/segmented.js";
import { Tooltip } from "../ui/tooltip.js";

function WorkflowName() {
  const { t } = useTranslation("editor");
  const name = useGraphStore((s) => s.doc?.name ?? "");
  const [editing, setEditing] = useState<string | undefined>();
  if (editing !== undefined) {
    const commit = () => {
      if (editing.trim() && editing.trim() !== name)
        useGraphStore.getState().run(updateWorkflowMeta({ name: editing }));
      setEditing(undefined);
    };
    return (
      <input
        // biome-ignore lint/a11y/noAutofocus: the user just asked to rename.
        autoFocus
        aria-label={t("topBar.rename")}
        data-testid="topbar-name-input"
        value={editing}
        maxLength={80}
        onChange={(e) => setEditing(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") setEditing(undefined);
        }}
        className="h-8 w-72 rounded-input border border-border-strong bg-bg-elevated px-2 font-semibold"
      />
    );
  }
  return (
    <Tooltip content={t("topBar.rename")}>
      <button
        type="button"
        data-testid="topbar-name"
        onClick={() => setEditing(name)}
        className="max-w-80 truncate rounded-input px-2 py-1 font-semibold hover:bg-bg-subtle"
      >
        {name}
      </button>
    </Tooltip>
  );
}

function SaveStatus({ onRetry }: { onRetry(): void }) {
  const { t } = useTranslation("editor");
  const status = useSaveStore((s) => s.status);
  if (status === "failed") {
    return (
      <Button
        variant="ghost"
        size="sm"
        className="text-danger"
        onClick={onRetry}
        data-testid="topbar-save-status"
      >
        <CircleAlert /> {t("topBar.saveFailed")}
      </Button>
    );
  }
  return (
    <span
      className="flex items-center gap-1 text-meta text-fg-muted"
      data-testid="topbar-save-status"
      aria-live="polite"
    >
      {status === "saved" ? <Check className="size-3.5" /> : <Loader className="size-3.5" />}
      {status === "saved" ? t("topBar.saved") : t("topBar.saving")}
    </span>
  );
}

function UndoRedo() {
  const { t } = useTranslation("editor");
  const past = useGraphStore((s) => s.past.at(-1)?.label);
  const future = useGraphStore((s) => s.future.at(-1)?.label);
  const label = (l: { key: string; count?: number }) =>
    t(l.key, l.count === undefined ? {} : { count: l.count });
  return (
    <div className="flex">
      <Tooltip
        content={past ? t("topBar.undoWith", { label: label(past) }) : t("topBar.nothingToUndo")}
      >
        <span>
          <Button
            variant="ghost"
            size="icon"
            disabled={!past}
            aria-label={t("common:action.undo")}
            data-testid="topbar-undo"
            onClick={() => useGraphStore.getState().undo()}
          >
            <Undo2 />
          </Button>
        </span>
      </Tooltip>
      <Tooltip
        content={
          future ? t("topBar.redoWith", { label: label(future) }) : t("topBar.nothingToRedo")
        }
      >
        <span>
          <Button
            variant="ghost"
            size="icon"
            disabled={!future}
            aria-label={t("common:action.redo")}
            data-testid="topbar-redo"
            onClick={() => useGraphStore.getState().redo()}
          >
            <Redo2 />
          </Button>
        </span>
      </Tooltip>
    </div>
  );
}

/** Editor top bar (§6). Run arrives with M1-14; Publish / Versions with M2. */
export function TopBar({ onRetrySave }: { onRetrySave(): void }) {
  const { t } = useTranslation(["editor", "common"]);
  const mode = useUiStore((s) => s.mode);
  const navigate = useNavigate();
  const create = useCreateWorkflow();
  const newWorkflow = async () => {
    const { id } = await create.mutateAsync({ name: t("workflows.defaultName") });
    void navigate(`/workflows/${id}`);
  };
  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border bg-bg-elevated px-2">
      <Menu
        trigger={
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("topBar.menu")}
            data-testid="topbar-menu"
          >
            <MenuIcon />
          </Button>
        }
      >
        <MenuItem onSelect={() => void newWorkflow()}>
          <FilePlus /> {t("topBar.newWorkflow")}
        </MenuItem>
        <MenuItem onSelect={() => void navigate("/workflows")}>
          <FolderOpen /> {t("topBar.openWorkflow")}
        </MenuItem>
        {mode === "advanced" && (
          <>
            <MenuSeparator />
            <MenuItem
              onSelect={() => {
                const doc = useGraphStore.getState().doc;
                if (!doc) return;
                downloadJson(`${doc.id}.json`, doc);
                toast("success", t("workflows.exported"));
              }}
            >
              <FileDown /> {t("common:action.exportJson")}
            </MenuItem>
          </>
        )}
      </Menu>
      <WorkflowName />
      <SaveStatus onRetry={onRetrySave} />
      <div className="ml-auto flex items-center gap-2">
        <UndoRedo />
        <Segmented
          label={t("common:mode.label")}
          testId="topbar-mode"
          value={mode}
          onChange={(m) => useUiStore.getState().setMode(m)}
          options={[
            { value: "simple", label: t("common:mode.simple") },
            { value: "advanced", label: t("common:mode.advanced") },
          ]}
        />
        <Tooltip content={t("topBar.runSoon")}>
          <span>
            <Button variant="primary" disabled data-testid="topbar-run">
              <Play /> {t("topBar.run")}
            </Button>
          </span>
        </Tooltip>
      </div>
    </header>
  );
}
