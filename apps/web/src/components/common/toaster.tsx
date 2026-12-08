import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { create } from "zustand";
import { cn } from "../../lib/cn.js";

export type ToastKind = "info" | "success" | "error";
interface Toast {
  id: number;
  kind: ToastKind;
  text: string;
}

interface ToastState {
  toasts: Toast[];
  push(kind: ToastKind, text: string): void;
  dismiss(id: number): void;
}

let nextId = 1;
/** Toasts (§15.4): bottom-right, max 3, 5 s (errors 8 s). Text is already translated. */
export const useToasts = create<ToastState>()((set, get) => ({
  toasts: [],
  push(kind, text) {
    const id = nextId++;
    set({ toasts: [...get().toasts, { id, kind, text }].slice(-3) });
    setTimeout(() => get().dismiss(id), kind === "error" ? 8000 : 5000);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}));

export const toast = (kind: ToastKind, text: string) => useToasts.getState().push(kind, text);

const ICON = { info: Info, success: CircleCheck, error: CircleAlert } as const;

export function Toaster() {
  const { t } = useTranslation();
  const toasts = useToasts((s) => s.toasts);
  const dismiss = useToasts((s) => s.dismiss);
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-4 z-[60] flex w-80 flex-col gap-2"
    >
      {toasts.map((item) => {
        const Icon = ICON[item.kind];
        return (
          <div
            key={item.id}
            role={item.kind === "error" ? "alert" : "status"}
            data-testid="toast"
            className={cn(
              "pointer-events-auto flex items-start gap-2 rounded-card border bg-bg-elevated p-3 text-body shadow-popover",
              item.kind === "error" ? "border-danger" : "border-border",
            )}
          >
            <Icon
              className={cn(
                "mt-0.5 size-4 shrink-0",
                item.kind === "error"
                  ? "text-danger"
                  : item.kind === "success"
                    ? "text-success"
                    : "text-info",
              )}
            />
            <span className="flex-1">{item.text}</span>
            <button
              type="button"
              aria-label={t("action.close")}
              onClick={() => dismiss(item.id)}
              className="text-fg-subtle hover:text-fg"
            >
              <X className="size-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
