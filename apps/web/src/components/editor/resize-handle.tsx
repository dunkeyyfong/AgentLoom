import type { PointerEvent } from "react";
import { cn } from "../../lib/cn.js";

/**
 * A drag handle that reports the pointer delta from where the drag started. Keyboard: arrows move
 * by 16 px (ARIA separator).
 */
export function ResizeHandle({
  axis,
  label,
  onResize,
  start,
}: {
  axis: "x" | "y";
  label: string;
  /** Called with the new size. */
  onResize(size: number): void;
  /** Current size when the drag starts. */
  start: number;
}) {
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const origin = axis === "x" ? e.clientX : e.clientY;
    const move = (ev: globalThis.PointerEvent) => {
      const now = axis === "x" ? ev.clientX : ev.clientY;
      // Inspector grows to the left, the console grows upwards.
      onResize(start + (origin - now));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  return (
    // biome-ignore lint/a11y/useSemanticElements: an interactive splitter, not a static <hr>.
    <div
      role="separator"
      aria-orientation={axis === "x" ? "vertical" : "horizontal"}
      aria-label={label}
      aria-valuenow={start}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onKeyDown={(e) => {
        const grow = axis === "x" ? "ArrowLeft" : "ArrowUp";
        const shrink = axis === "x" ? "ArrowRight" : "ArrowDown";
        if (e.key === grow) onResize(start + 16);
        if (e.key === shrink) onResize(start - 16);
      }}
      className={cn(
        "shrink-0 bg-transparent hover:bg-accent/40 focus-visible:bg-accent/40",
        axis === "x" ? "w-1 cursor-col-resize" : "h-1 cursor-row-resize",
      )}
    />
  );
}
