import { Workflow } from "@agentloom/schema";
import { Copy, FileDown, FileUp, Plus, Trash2 } from "lucide-react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";
import { api } from "../api/client.js";
import { useCreateWorkflow, useDeleteWorkflow, useWorkflows } from "../api/queries.js";
import type { WorkflowDetail } from "../api/types.js";
import { EmptyState } from "../components/common/empty-state.js";
import { ErrorCallout } from "../components/common/error-callout.js";
import { toast } from "../components/common/toaster.js";
import { Button } from "../components/ui/button.js";
import { Tooltip } from "../components/ui/tooltip.js";
import { downloadJson } from "../lib/download.js";
import { relativeTime } from "../lib/format.js";
import { useUiStore } from "../stores/ui-store.js";

/** `/workflows` (§4, minimal in M1-10): open, duplicate, export, delete; new; import (Advanced). */
export function WorkflowsRoute() {
  const { t, i18n } = useTranslation(["editor", "common"]);
  const list = useWorkflows();
  const create = useCreateWorkflow();
  const remove = useDeleteWorkflow();
  const navigate = useNavigate();
  const advanced = useUiStore((s) => s.mode === "advanced");
  const fileInput = useRef<HTMLInputElement>(null);

  const open = (id: string) => void navigate(`/workflows/${id}`);
  const fetchDoc = (id: string) =>
    api<WorkflowDetail>(`/workflows/${encodeURIComponent(id)}`).then((d) => d.draft);

  const onImport = async (file: File) => {
    let doc: unknown;
    try {
      doc = JSON.parse(await file.text());
    } catch {
      doc = undefined;
    }
    if (!Workflow.safeParse(doc).success) {
      toast("error", t("workflows.importFailed"));
      return;
    }
    const created = await create.mutateAsync({ doc });
    toast("success", t("workflows.imported"));
    open(created.id);
  };

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-6">
      <div className="flex items-center gap-2">
        <h1 className="text-page font-semibold">{t("workflows.title")}</h1>
        <div className="ml-auto flex gap-2">
          {advanced && (
            <>
              <input
                ref={fileInput}
                type="file"
                accept="application/json,.json"
                className="hidden"
                data-testid="workflows-import-input"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void onImport(f);
                  e.target.value = "";
                }}
              />
              <Button onClick={() => fileInput.current?.click()}>
                <FileUp /> {t("common:action.importJson")}
              </Button>
            </>
          )}
          <Button
            variant="primary"
            data-testid="workflows-new"
            disabled={create.isPending}
            onClick={async () =>
              open((await create.mutateAsync({ name: t("workflows.defaultName") })).id)
            }
          >
            <Plus /> {t("workflows.new")}
          </Button>
        </div>
      </div>
      {list.error && (
        <ErrorCallout code={(list.error as { code?: string }).code ?? "INTERNAL_ERROR"} />
      )}
      {list.isPending && <p className="text-fg-muted">{t("common:loading")}</p>}
      {list.data && list.data.items.length === 0 && <EmptyState title={t("workflows.empty")} />}
      <ul className="flex flex-col divide-y divide-border rounded-card border border-border bg-bg-elevated">
        {list.data?.items.map((w) => (
          <li
            key={w.id}
            className="flex items-center gap-3 px-4 py-3"
            data-testid={`workflow-row-${w.id}`}
          >
            <Link to={`/workflows/${w.id}`} className="min-w-0 flex-1">
              <span className="block truncate font-medium hover:underline">{w.name}</span>
              <span className="text-meta text-fg-muted">
                {t("workflows.updated", { time: relativeTime(w.updatedAt, i18n.language) })} ·{" "}
                {w.lastRun
                  ? t("workflows.lastRun", { state: t(`common:state.${w.lastRun.status}`) })
                  : t("workflows.neverRun")}
              </span>
            </Link>
            <Tooltip content={t("common:action.duplicate")}>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("common:action.duplicate")}
                onClick={async () => {
                  const doc = await fetchDoc(w.id);
                  const copy = await create.mutateAsync({
                    doc: { ...doc, name: t("workflows.copyName", { name: w.name }) },
                  });
                  open(copy.id);
                }}
              >
                <Copy />
              </Button>
            </Tooltip>
            {advanced && (
              <Tooltip content={t("common:action.exportJson")}>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t("common:action.exportJson")}
                  onClick={async () => {
                    downloadJson(`${w.id}.json`, await fetchDoc(w.id));
                    toast("success", t("workflows.exported"));
                  }}
                >
                  <FileDown />
                </Button>
              </Tooltip>
            )}
            <Tooltip content={t("common:action.delete")}>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("common:action.delete")}
                data-testid={`workflow-delete-${w.id}`}
                onClick={() => {
                  if (window.confirm(t("workflows.confirmDelete", { name: w.name })))
                    remove.mutate(w.id);
                }}
              >
                <Trash2 />
              </Button>
            </Tooltip>
          </li>
        ))}
      </ul>
    </div>
  );
}
