import type { NodeDefinitionMeta } from "@agentloom/schema";
import { ChevronDown, ChevronRight, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useMetaIndex } from "../../../api/use-meta-index.js";
import { cn } from "../../../lib/cn.js";
import { resolveText } from "../../../lib/i18n-text.js";
import { typeRefOf } from "../../../lib/meta-index.js";
import { groupMetas, visibleIn } from "../../../lib/palette-groups.js";
import { useUiStore } from "../../../stores/ui-store.js";
import { NodeIcon } from "../../common/node-icon.js";
import { Button } from "../../ui/button.js";
import { Tooltip } from "../../ui/tooltip.js";
import { NODE_DRAG_TYPE } from "../canvas/canvas.js";
import { useAddNode } from "../use-add-node.js";

function PaletteItem({ meta }: { meta: NodeDefinitionMeta }) {
  const { t, i18n } = useTranslation("editor");
  const advanced = useUiStore((s) => s.mode === "advanced");
  const addNode = useAddNode();
  const ref = typeRefOf(meta);
  const title = resolveText(meta.title, i18n.language) ?? meta.type;
  const description = resolveText(meta.description, i18n.language);
  const examples = meta.examples
    .slice(0, 2)
    .map((e) => resolveText(e.title, i18n.language))
    .filter(Boolean);
  return (
    <Tooltip
      side="right"
      content={
        <div className="flex flex-col gap-1">
          <span>{description}</span>
          {examples.map((e) => (
            <span key={e} className="text-fg-muted">
              • {e}
            </span>
          ))}
          {advanced && <span className="font-mono text-fg-subtle">{ref}</span>}
        </div>
      }
    >
      <button
        type="button"
        draggable
        data-testid={`palette-item-${meta.type.replace(/\./g, "-")}`}
        onClick={() => addNode(ref)}
        onDragStart={(e) => {
          e.dataTransfer.setData(NODE_DRAG_TYPE, ref);
          e.dataTransfer.effectAllowed = "copy";
        }}
        className="flex h-14 w-full items-center gap-3 rounded-input px-2 text-left hover:bg-bg-subtle"
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-input bg-accent/10 text-accent">
          <NodeIcon name={meta.icon} className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1">
            <span className="truncate font-medium">{title}</span>
            {advanced && meta.level === "advanced" && (
              <span className="rounded-input bg-warning-subtle px-1 text-meta text-warning-fg">
                {t("palette.advancedChip")}
              </span>
            )}
          </span>
          <span className="block truncate text-meta text-fg-muted">{description}</span>
        </span>
      </button>
    </Tooltip>
  );
}

/** The node palette (§7): groups by job, Simple-mode filtering, click or drag to add. Search: M1-11. */
export function Palette() {
  const { t } = useTranslation("editor");
  const metas = useMetaIndex();
  const mode = useUiStore((s) => s.mode);
  const collapsed = useUiStore((s) => s.paletteCollapsed);
  const closed = useUiStore((s) => s.closedGroups);
  const recent = useUiStore((s) => s.recent);
  const groups = useMemo(() => groupMetas(metas.latest, mode), [metas, mode]);
  const recentMetas = recent
    .map((r) => metas.get(r))
    .filter((m): m is NodeDefinitionMeta => m !== undefined && visibleIn(mode, m));
  const all = recentMetas.length > 0 ? [{ key: "recent", items: recentMetas }, ...groups] : groups;

  if (collapsed) {
    return (
      <aside className="flex w-10 flex-col items-center border-r border-border bg-bg-subtle py-2">
        <Tooltip content={t("palette.expand")} side="right">
          <Button
            variant="ghost"
            size="iconSm"
            aria-label={t("palette.expand")}
            onClick={() => useUiStore.getState().setPaletteCollapsed(false)}
          >
            <PanelLeftOpen />
          </Button>
        </Tooltip>
      </aside>
    );
  }
  return (
    <aside
      className="flex w-[280px] shrink-0 flex-col border-r border-border bg-bg-subtle"
      data-testid="palette"
    >
      <div className="flex h-10 items-center justify-between border-b border-border px-3">
        <h2 className="font-semibold">{t("palette.title")}</h2>
        <Tooltip content={t("palette.collapse")}>
          <Button
            variant="ghost"
            size="iconSm"
            aria-label={t("palette.collapse")}
            onClick={() => useUiStore.getState().setPaletteCollapsed(true)}
          >
            <PanelLeftClose />
          </Button>
        </Tooltip>
      </div>
      <p className="px-3 pt-2 text-meta text-fg-subtle">{t("palette.addHint")}</p>
      <div className="flex-1 overflow-y-auto p-2">
        {all.map((g) => {
          const open = !closed.includes(g.key);
          return (
            <section key={g.key} className="mb-1">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => useUiStore.getState().toggleGroup(g.key)}
                className="flex w-full items-center gap-1 px-1 py-1 text-meta font-semibold tracking-wide text-fg-muted uppercase"
              >
                {open ? (
                  <ChevronDown className="size-3.5" />
                ) : (
                  <ChevronRight className="size-3.5" />
                )}
                {t(`palette.group.${g.key}`)}
              </button>
              <div className={cn(!open && "hidden")}>
                {g.items.map((m) => (
                  <PaletteItem key={`${g.key}-${typeRefOf(m)}`} meta={m} />
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </aside>
  );
}
