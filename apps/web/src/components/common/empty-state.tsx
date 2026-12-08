import type { ReactNode } from "react";

export function EmptyState({
  icon,
  title,
  body,
  actions,
}: {
  icon?: ReactNode;
  title: string;
  body?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 p-8 text-center">
      {icon && <div className="text-fg-subtle [&_svg]:size-8">{icon}</div>}
      <h2 className="text-panel font-semibold text-fg">{title}</h2>
      {body && <p className="max-w-md text-fg-muted">{body}</p>}
      {actions && <div className="flex gap-2">{actions}</div>}
    </div>
  );
}
