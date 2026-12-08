import type { NodeDefinitionMeta } from "@agentloom/schema";
import { ChevronDown, ChevronRight, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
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

function normalize(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/đ/g, "d");
}

function score(text: string, query: string): number {
  const index = text.indexOf(query);
  if (index >= 0) return index;
  let end = -1;
  for (const char of query) {
    end = text.indexOf(char, end + 1);
    if (end < 0) return Infinity;
  }
  return 100 + end;
}

function searchMetas(
  metas: NodeDefinitionMeta[],
  query: string,
  language: string,
  advanced: boolean,
) {
  return metas
    .map((meta) => {
      const texts = [meta.title, meta.description].flatMap((label) =>
        [language, "en"].map((locale) => resolveText(label, locale) ?? ""),
      );
      if (advanced) texts.push(typeRefOf(meta));
      return { meta, rank: Math.min(...texts.map((text) => score(normalize(text), query))) };
    })
    .filter(({ rank }) => Number.isFinite(rank))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, 30);
}

/** The node palette (§7): groups by job, Simple-mode filtering, click or drag to add. */
export function Palette() {
  const { t, i18n } = useTranslation("editor");
  const metas = useMetaIndex();
  const mode = useUiStore((s) => s.mode);
  const collapsed = useUiStore((s) => s.paletteCollapsed);
  const closed = useUiStore((s) => s.closedGroups);
  const recent = useUiStore((s) => s.recent);
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const focusAfterExpand = useRef(false);
  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (
        event.key !== "/" ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.defaultPrevented
      )
        return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || target.closest("input, textarea, select"))
      )
        return;
      event.preventDefault();
      if (collapsed) {
        focusAfterExpand.current = true;
        useUiStore.getState().setPaletteCollapsed(false);
      } else search.current?.focus();
    };
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, [collapsed]);
  useEffect(() => {
    if (!collapsed && focusAfterExpand.current) {
      focusAfterExpand.current = false;
      search.current?.focus();
    }
  }, [collapsed]);
  const groups = useMemo(() => groupMetas(metas.latest, mode), [metas, mode]);
  const recentMetas = recent
    .map((r) => metas.get(r))
    .filter((m): m is NodeDefinitionMeta => m !== undefined && visibleIn(mode, m));
  const all = recentMetas.length > 0 ? [{ key: "recent", items: recentMetas }, ...groups] : groups;

  const term = normalize(query.trim());
  const results = term
    ? searchMetas(
        groups.flatMap((g) => g.items),
        term,
        i18n.language,
        mode === "advanced",
      )
    : [];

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
      <input
        ref={search}
        type="search"
        aria-label={t("palette.search")}
        placeholder={t("palette.search")}
        data-testid="palette-search"
        className="mx-3 mt-2 rounded-input border border-border bg-bg-elevated px-2 py-1"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <p className="px-3 pt-2 text-meta text-fg-subtle">{t("palette.addHint")}</p>
      <div className="flex-1 overflow-y-auto p-2">
        {term && results.map(({ meta }) => <PaletteItem key={typeRefOf(meta)} meta={meta} />)}
        {term && results.length === 0 && (
          <div className="px-2 text-fg-muted">
            <p role="status">{t("palette.noResults")}</p>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setQuery("");
                search.current?.focus();
              }}
            >
              {t("palette.clearSearch")}
            </Button>
          </div>
        )}
        {!term &&
          all.map((g) => {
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
