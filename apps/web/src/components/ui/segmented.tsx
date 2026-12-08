import { ToggleGroup } from "radix-ui";
import { cn } from "../../lib/cn.js";

/** Segmented control (single choice), e.g. the Simple | Advanced toggle. */
export function Segmented<V extends string>({
  value,
  options,
  onChange,
  label,
  testId,
}: {
  value: V;
  options: { value: V; label: string }[];
  onChange(value: V): void;
  label: string;
  testId?: string;
}) {
  return (
    <ToggleGroup.Root
      type="single"
      value={value}
      aria-label={label}
      data-testid={testId}
      onValueChange={(v) => {
        if (v) onChange(v as V);
      }}
      className="inline-flex h-8 rounded-input border border-border bg-bg-subtle p-0.5"
    >
      {options.map((o) => (
        <ToggleGroup.Item
          key={o.value}
          value={o.value}
          data-testid={testId ? `${testId}-${o.value}` : undefined}
          className={cn(
            "rounded-[4px] px-3 text-meta font-medium text-fg-muted transition-colors duration-[120ms]",
            "data-[state=on]:bg-bg-elevated data-[state=on]:text-fg data-[state=on]:shadow-card",
          )}
        >
          {o.label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}
