import { DropdownMenu as D } from "radix-ui";
import type { ReactNode } from "react";

export function Menu({ trigger, children }: { trigger: ReactNode; children: ReactNode }) {
  return (
    <D.Root>
      <D.Trigger asChild>{trigger}</D.Trigger>
      <D.Portal>
        <D.Content
          align="start"
          sideOffset={4}
          className="z-50 min-w-52 rounded-card border border-border bg-bg-elevated p-1 shadow-popover"
        >
          {children}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

export function MenuItem({
  children,
  onSelect,
  disabled,
  testId,
}: {
  children: ReactNode;
  onSelect(): void;
  disabled?: boolean;
  testId?: string;
}) {
  return (
    <D.Item
      onSelect={onSelect}
      disabled={disabled ?? false}
      data-testid={testId}
      className="flex cursor-default items-center gap-2 rounded-input px-2 py-1.5 text-body text-fg outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-bg-subtle [&_svg]:size-4 [&_svg]:text-fg-muted"
    >
      {children}
    </D.Item>
  );
}

export const MenuSeparator = () => <D.Separator className="my-1 h-px bg-border" />;
