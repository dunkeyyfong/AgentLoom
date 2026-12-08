import type { PortType } from "@agentloom/schema";
import { BaseEdge, type EdgeProps, getBezierPath, getSmoothStepPath } from "@xyflow/react";
import { memo } from "react";
import { portColor } from "../../../lib/port-colors.js";
import { useUiStore } from "../../../stores/ui-store.js";

export type TypedEdgeData = { portType?: PortType };

/** Edge stroked with its source port's colour (§8.4): smooth-step in Simple, bezier in Advanced. */
export const TypedEdge = memo(function TypedEdge(props: EdgeProps) {
  const advanced = useUiStore((s) => s.mode === "advanced");
  const params = {
    sourceX: props.sourceX,
    sourceY: props.sourceY,
    sourcePosition: props.sourcePosition,
    targetX: props.targetX,
    targetY: props.targetY,
    targetPosition: props.targetPosition,
  };
  const [path] = advanced
    ? getBezierPath(params)
    : getSmoothStepPath({ ...params, borderRadius: 8 });
  const type = (props.data as TypedEdgeData | undefined)?.portType;
  return (
    <BaseEdge
      id={props.id}
      path={path}
      interactionWidth={16}
      style={{
        stroke: type ? portColor(type) : "var(--port-any)",
        strokeWidth: props.selected ? 3 : 2,
      }}
    />
  );
});
