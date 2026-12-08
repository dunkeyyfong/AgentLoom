import {
  checkPortCompatibility,
  type NodeDefinitionMeta,
  type PortSpec,
  type PortType,
} from "@agentloom/schema";
import { Handle, type NodeProps, Position, useConnection } from "@xyflow/react";
import {
  CircleAlert,
  CircleCheck,
  Loader,
  Monitor,
  PauseCircle,
  Pin,
  Recycle,
  Sparkles,
} from "lucide-react";
import { memo } from "react";
import { useTranslation } from "react-i18next";
import { useMetaIndex } from "../../../api/use-meta-index.js";
import { cn } from "../../../lib/cn.js";
import { humanize, resolveText } from "../../../lib/i18n-text.js";
import { isListPort, portColor, portTypeKey } from "../../../lib/port-colors.js";
import { orderOf, useGraphStore } from "../../../stores/graph-store.js";
import { type NodeRunState, useRunStore } from "../../../stores/run-store.js";
import { useUiStore } from "../../../stores/ui-store.js";
import { NodeIcon } from "../../common/node-icon.js";
import { Tooltip } from "../../ui/tooltip.js";
import { NodeModelPicker } from "../inspector/model-picker.js";
import { OUTPUT_DRAG_TYPE } from "../prompt/scope.js";

const STATE_BAR: Record<NodeRunState, string> = {
  idle: "",
  pending: "border-l-4 border-l-state-pending",
  running: "border-l-4 border-l-state-running",
  succeeded: "border-l-4 border-l-state-succeeded",
  failed: "border-2 border-state-failed",
  cached: "border-l-4 border-l-state-cached",
  skipped: "border-dashed opacity-60",
  waiting: "border-l-4 border-l-state-waiting",
};

function StateIcon({ state }: { state: NodeRunState }) {
  const { t } = useTranslation();
  const label = t(`state.${state}`);
  const cls = "size-4 shrink-0";
  switch (state) {
    case "running":
      return <Loader className={cn(cls, "state-pulse text-state-running")} aria-label={label} />;
    case "succeeded":
      return <CircleCheck className={cn(cls, "text-state-succeeded")} aria-label={label} />;
    case "failed":
      return <CircleAlert className={cn(cls, "text-state-failed")} aria-label={label} />;
    case "cached":
      return <Recycle className={cn(cls, "text-state-cached")} aria-label={label} />;
    default:
      return null;
  }
}

/** Live connection drag: which side and type it started from (to dim incompatible handles, §8.5). */
function useDragFrom(metaOf: (ref: string) => NodeDefinitionMeta | undefined) {
  return useConnection((c) => {
    if (!c.inProgress || !c.fromHandle?.id) return undefined;
    const fromNode = useGraphStore.getState().doc?.nodes.find((n) => n.id === c.fromNode.id);
    const meta = fromNode ? metaOf(fromNode.type) : undefined;
    const side = c.fromHandle.type === "source" ? "outputs" : "inputs";
    const type = meta?.[side][c.fromHandle.id]?.type;
    return type ? `${c.fromNode.id}|${c.fromHandle.type}|${type}` : undefined;
  });
}

function PortRow({
  nodeId,
  name,
  spec,
  side,
  drag,
  missing,
}: {
  nodeId: string;
  name: string;
  spec: PortSpec;
  side: "in" | "out";
  drag: string | undefined;
  missing: boolean;
}) {
  const { t, i18n } = useTranslation(["editor", "common"]);
  const advanced = useUiStore((s) => s.mode === "advanced");
  const label = resolveText(spec.label, i18n.language) ?? humanize(name);
  const { base, list } = portTypeKey(spec.type);
  const typeName = t(`common:portType.${base}`);
  const plainType = list ? t("common:portType.listOf", { type: typeName }) : typeName;
  let dim = false;
  if (drag) {
    const [fromId, fromSide, fromType] = drag.split("|") as [string, string, PortType];
    const wantsSide = fromSide === "source" ? "in" : "out";
    if (side !== wantsSide || fromId === nodeId) dim = true;
    else {
      const [src, dst] = side === "in" ? [fromType, spec.type] : [spec.type, fromType];
      dim = !checkPortCompatibility(src, dst).ok;
    }
  }
  const tip = `${plainType}${spec.multiple && side === "in" ? ` · ${t("node.multiple")}` : ""}${advanced ? ` · ${spec.type}` : ""}`;
  return (
    <div
      className={cn(
        "relative flex h-6 items-center px-3 text-port",
        side === "out" && "justify-end",
      )}
    >
      <Tooltip
        content={missing ? t("node.requiredMissing") : tip}
        side={side === "in" ? "left" : "right"}
      >
        <Handle
          id={name}
          type={side === "in" ? "target" : "source"}
          position={side === "in" ? Position.Left : Position.Right}
          aria-label={`${label}, ${plainType}`}
          data-testid={`port-${nodeId}-${side}-${name}`}
          style={{ background: portColor(spec.type), opacity: dim ? 0.3 : 1 }}
          className={cn(
            "!size-3 !border-2 !border-bg-elevated",
            isListPort(spec.type) && "!outline-2 !outline-offset-1",
            spec.multiple && side === "in" && "!h-4 !w-2 !rounded-sm",
          )}
        />
      </Tooltip>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: keyboard users insert the same output through the prompt completion menu. */}
      <span
        className={cn(
          "flex items-center gap-1 truncate text-fg-muted",
          side === "out" && "nodrag cursor-grab",
        )}
        draggable={side === "out"}
        onDragStart={(event) => {
          if (side !== "out") return;
          event.dataTransfer.setData(OUTPUT_DRAG_TYPE, `nodes.${nodeId}.output.${name}`);
          event.dataTransfer.effectAllowed = "copy";
        }}
      >
        {missing && <span className="size-1.5 rounded-full bg-danger" aria-hidden />}
        {label}
        {side === "in" && !spec.required && (
          <span className="text-fg-subtle">{t("node.optional")}</span>
        )}
      </span>
    </div>
  );
}

/** Advanced summary: up to two `configUi.simple` values; `{{ x.y }}` shown as `[y]` (§9.2). */
function configSummary(meta: NodeDefinitionMeta, config: Record<string, unknown>): string[] {
  return (meta.configUi?.simple ?? [])
    .slice(0, 2)
    .map((k) => config[k])
    .filter(
      (v): v is string | number | boolean =>
        ["string", "number", "boolean"].includes(typeof v) && v !== "",
    )
    .map((v) =>
      String(v).replace(/\{\{\s*([^}]*?)\s*\}\}/g, (_m, e: string) => `[${e.split(".").at(-1)}]`),
    )
    .map((v) => (v.length > 40 ? `${v.slice(0, 40)}…` : v));
}

/** The step card (§9). Reads its own node, order and run state by id, so one change re-renders one card. */
export const NodeCard = memo(function NodeCard({ id, selected }: NodeProps) {
  const { t, i18n } = useTranslation(["editor", "common"]);
  const metas = useMetaIndex();
  const node = useGraphStore((s) => s.doc?.nodes.find((n) => n.id === id));
  const order = useGraphStore((s) => orderOf(s.doc)?.get(id));
  const connected = useGraphStore((s) =>
    (s.doc?.edges ?? [])
      .filter((e) => e.target === id)
      .map((e) => e.targetPort)
      .join("|"),
  );
  const state = useRunStore((s) => s.states[id] ?? "idle");
  const errorCode = useRunStore((s) => s.errors[id]);
  const advanced = useUiStore((s) => s.mode === "advanced");
  const drag = useDragFrom(metas.get);
  const defaultRef = useGraphStore((s) => s.doc?.defaults?.model);
  if (!node) return null;
  const meta = metas.get(node.type);
  const title = node.label ?? resolveText(meta?.title, i18n.language) ?? t("node.unknownType");
  const inputs = Object.entries(meta?.inputs ?? {});
  const outputs = Object.entries(meta?.outputs ?? {});
  const linked = new Set(connected.split("|"));
  const isAi = meta?.category === "ai" || node.provider !== undefined;
  const stateLabel = t(`common:state.${state}`);
  const showOrder = order !== undefined && !node.disabled;
  return (
    // biome-ignore lint/a11y/useSemanticElements: a card that groups its ports, not a form fieldset (§9.7).
    <div
      role="group"
      aria-label={
        showOrder
          ? t("node.aria", { order, title, state: stateLabel })
          : t("node.ariaNoOrder", { title, state: stateLabel })
      }
      data-testid={`node-card-${id}`}
      className={cn(
        "relative rounded-card border border-border bg-bg-elevated shadow-card transition-shadow duration-[120ms] hover:shadow-popover",
        advanced ? "w-60" : "w-[260px]",
        STATE_BAR[state],
        selected && "ring-2 ring-accent",
        node.disabled && "opacity-50",
      )}
    >
      {showOrder && (
        <span className="absolute -top-2.5 -left-2.5 flex size-6 items-center justify-center rounded-full border border-border bg-bg-elevated text-meta font-semibold text-fg-muted shadow-card">
          {order}
        </span>
      )}
      <div className="flex items-start gap-2 px-3 pt-3 pb-2">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-input bg-accent/10 text-accent">
          <NodeIcon name={meta?.icon} className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <Tooltip content={title}>
              <span className={cn("truncate font-semibold", node.disabled && "line-through")}>
                {title}
              </span>
            </Tooltip>
            <span className="ml-auto flex items-center gap-1 text-fg-subtle [&_svg]:size-3.5">
              <StateIcon state={state} />
              {node.pinnedOutput !== undefined && <Pin aria-label={t("node.pinned")} />}
              {node.disabled && <PauseCircle aria-label={t("node.disabled")} />}
              {advanced && meta?.localOnly && <Monitor aria-label={t("node.localOnly")} />}
            </span>
          </div>
          <p className="truncate text-meta text-fg-muted">
            {advanced && meta
              ? configSummary(meta, node.config).join(" · ") ||
                resolveText(meta.description, i18n.language)
              : resolveText(meta?.description, i18n.language)}
          </p>
          {advanced && <p className="truncate font-mono text-meta text-fg-subtle">{node.type}</p>}
        </div>
      </div>
      {(inputs.length > 0 || outputs.length > 0) && (
        <div className="border-t border-border py-1">
          {inputs.map(([name, spec]) => (
            <PortRow
              key={`in-${name}`}
              nodeId={id}
              name={name}
              spec={spec}
              side="in"
              drag={drag}
              missing={
                Boolean(spec.required) && !linked.has(name) && node.config[name] === undefined
              }
            />
          ))}
          {outputs.map(([name, spec]) => (
            <PortRow
              key={`out-${name}`}
              nodeId={id}
              name={name}
              spec={spec}
              side="out"
              drag={drag}
              missing={false}
            />
          ))}
        </div>
      )}
      {isAi && (
        <div className="flex items-center gap-1.5 border-t border-border px-3 py-1.5 text-meta text-fg-muted">
          <Sparkles className="size-3.5 text-accent" aria-hidden />
          <NodeModelPicker
            node={node}
            meta={meta}
            advanced={advanced}
            inCard
            defaultRef={defaultRef}
          />
        </div>
      )}
      {state === "skipped" && (
        <p className="px-3 pb-2 text-meta text-fg-subtle">{t("node.skippedNote")}</p>
      )}
      {state === "failed" && errorCode && (
        <p className="border-t border-state-failed bg-danger-subtle px-3 py-1.5 text-meta text-danger">
          {t(`errors:${errorCode}.title`)}
        </p>
      )}
    </div>
  );
});
