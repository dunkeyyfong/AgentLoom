import { Tooltip as T } from "radix-ui";
import type { ReactNode } from "react";

/** Text tooltip on any focusable child (shadcn-style wrapper over Radix). */
export function Tooltip({
  content,
  children,
  side = "bottom",
}: {
  content: ReactNode;
  children: ReactNode;
  side?: "top" | "right" | "bottom" | "left";
}) {
  return (
    <T.Root delayDuration={400}>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content
          side={side}
          sideOffset={6}
          className="z-50 max-w-xs rounded-input border border-border bg-bg-elevated px-2 py-1 text-meta text-fg shadow-popover"
        >
          {content}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}

export const TooltipProvider = T.Provider;
