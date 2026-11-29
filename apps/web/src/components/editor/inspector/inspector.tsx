import { Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useMetaIndex } from "../../../api/use-meta-index.js";
import { resolveText } from "../../../lib/i18n-text.js";
import { disconnect, removeNodes } from "../../../stores/commands.js";
import { useGraphStore } from "../../../stores/graph-store.js";
import { useUiStore } from "../../../stores/ui-store.js";
import { NodeIcon } from "../../common/node-icon.js";
import { Button } from "../../ui/button.js";

/** Right panel (§10). M1-10: what is selected; the generated forms arrive with M1-11. */
export function Inspector() {
  const { t, i18n } = useTranslation("editor");
  const metas = useMetaIndex();
  const doc = useGraphStore((s) => s.doc);
  const selection = useGraphStore((s) => s.selection);
  const advanced = useUiStore((s) => s.mode === "advanced");
  const width = useUiStore((s) => s.inspectorWidth);
  if (!doc) return null;
  const node =
    selection.nodes.length === 1 ? doc.nodes.find((n) => n.id === selection.nodes[0]) : undefined;
  const edge =
    !node && selection.edges.length === 1
      ? doc.edges.find((e) => e.id === selection.edges[0])
      : undefined;
  const titleOf = (id: string) => {
    const n = doc.nodes.find((x) => x.id === id);
    return n?.label ?? resolveText(n ? metas.get(n.type)?.title : undefined, i18n.language) ?? id;
  };

  let body: ReactNode;
  if (node) {
    const meta = metas.get(node.type);
    body = (
      <>
        <div className="flex items-start gap-2">
          <span className="flex size-8 items-center justify-center rounded-input bg-accent/10 text-accent">
            <NodeIcon name={meta?.icon} className="size-5" />
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-panel font-semibold">{titleOf(node.id)}</h3>
            <p className="text-meta text-fg-muted">
              {resolveText(meta?.description, i18n.language)}
            </p>
            {advanced && (
              <p className="font-mono text-meta text-fg-subtle">
                {t("inspector.typeId")}: {node.type} · {node.id}
              </p>
            )}
          </div>
        </div>
        <p className="rounded-card bg-bg-subtle p-3 text-fg-muted">{t("inspector.formsSoon")}</p>
        <Button
          variant="dangerOutline"
          size="sm"
          className="self-start"
          onClick={() => useGraphStore.getState().run(removeNodes([node.id]))}
        >
          <Trash2 /> {t("inspector.deleteStep")}
        </Button>
      </>
    );
  } else if (edge) {
    body = (
      <>
        <h3 className="text-panel font-semibold">{t("inspector.edge")}</h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          <dt className="text-fg-muted">{t("inspector.edgeFrom")}</dt>
          <dd>{titleOf(edge.source)}</dd>
          <dt className="text-fg-muted">{t("inspector.edgeTo")}</dt>
          <dd>{titleOf(edge.target)}</dd>
        </dl>
        <Button
          variant="dangerOutline"
          size="sm"
          className="self-start"
          data-testid="inspector-delete-edge"
          onClick={() => useGraphStore.getState().run(disconnect([edge.id]))}
        >
          <Trash2 /> {t("inspector.deleteEdge")}
        </Button>
      </>
    );
  } else {
    body = (
      <>
        <h3 className="text-panel font-semibold">{doc.name}</h3>
        {doc.description && <p className="text-fg-muted">{doc.description}</p>}
        <p className="text-meta text-fg-subtle">
          {t("inspector.stepCount", { count: doc.nodes.length })}
        </p>
      </>
    );
  }
  return (
    <aside
      style={{ width }}
      className="flex shrink-0 flex-col border-l border-border bg-bg-elevated"
      data-testid="inspector"
    >
      <div className="flex h-10 items-center border-b border-border px-4">
        <h2 className="font-semibold">
          {node || edge ? t("inspector.title") : t("inspector.workflow")}
        </h2>
      </div>
      <div className="flex flex-col gap-3 overflow-y-auto p-4">{body}</div>
    </aside>
  );
}
