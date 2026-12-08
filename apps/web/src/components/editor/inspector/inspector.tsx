import { Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useMetaIndex } from "../../../api/use-meta-index.js";
import { resolveText } from "../../../lib/i18n-text.js";
import {
  disconnect,
  removeNodes,
  renameNode,
  updateNodeSettings,
} from "../../../stores/commands.js";
import { useGraphStore } from "../../../stores/graph-store.js";
import { useUiStore } from "../../../stores/ui-store.js";
import { NodeIcon } from "../../common/node-icon.js";
import { Button } from "../../ui/button.js";

import { Connections } from "./connections.js";
import { ModelPicker } from "./model-picker.js";
import { NodeBehaviour } from "./node-behaviour.js";
import { fieldClass, JsonInput } from "./schema-form/field.js";
import { SchemaForm } from "./schema-form/schema-form.js";
import { WorkflowPanel } from "./workflow-panel.js";

/** Settings for the selected step, connection, or workflow (§10). */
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
            <input
              aria-label={t("form.stepName")}
              className={fieldClass}
              key={`${node.id}-${node.label ?? ""}`}
              defaultValue={node.label ?? ""}
              placeholder={resolveText(meta?.title, i18n.language) ?? node.type}
              onBlur={(event) =>
                useGraphStore.getState().run(renameNode(node.id, event.target.value))
              }
            />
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
        {meta && (
          <SchemaForm
            key={`schema-${node.id}`}
            meta={meta}
            node={node}
            doc={doc}
            advanced={advanced}
            titleOf={titleOf}
          />
        )}
        {(meta?.category === "ai" || node.provider) && (
          <ModelPicker
            value={node.provider?.ref ?? "default"}
            advanced={advanced}
            capabilities={[
              "text",
              ...(Object.values(meta?.inputs ?? {}).some(
                (input) => input.type === "image" || input.type === "list<image>",
              )
                ? ["vision" as const]
                : []),
              ...(node.type === "ai.extract@1" ? ["jsonSchema" as const] : []),
            ]}
            onChange={(ref) =>
              useGraphStore
                .getState()
                .run(updateNodeSettings(node.id, { provider: { ...node.provider, ref } }))
            }
          />
        )}
        {meta && advanced && <NodeBehaviour node={node} meta={meta} defaults={doc.defaults} />}
        {node.pinnedOutput !== undefined && (
          <section className="grid gap-2 rounded-input border border-border p-2">
            <p>{t("form.pinHint")}</p>
            {advanced && (
              <JsonInput
                key={`pin-${node.id}`}
                id="inspector-pinned-output"
                value={node.pinnedOutput}
                onChange={(value) => {
                  if (value && typeof value === "object" && !Array.isArray(value))
                    useGraphStore
                      .getState()
                      .run(updateNodeSettings(node.id, { pinnedOutput: value }));
                }}
              />
            )}
            <Button
              size="sm"
              onClick={() =>
                useGraphStore
                  .getState()
                  .run(updateNodeSettings(node.id, { pinnedOutput: undefined }))
              }
            >
              {t("form.unpin")}
            </Button>
          </section>
        )}
        {meta && (
          <Connections
            key={`connections-${node.id}`}
            node={node}
            doc={doc}
            meta={meta}
            lookup={metas.get}
            titleOf={titleOf}
          />
        )}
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
    body = <WorkflowPanel key={doc.id} doc={doc} advanced={advanced} />;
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
