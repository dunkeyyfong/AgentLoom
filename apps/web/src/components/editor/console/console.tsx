import { ChevronDown, ChevronUp } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useUiStore } from "../../../stores/ui-store.js";
import { Button } from "../../ui/button.js";

/** Bottom panel (§13). M1-10: the frame (collapsed 36 px / open, resizable); content in M1-14. */
export function Console() {
  const { t } = useTranslation("editor");
  const open = useUiStore((s) => s.consoleOpen);
  const height = useUiStore((s) => s.consoleHeight);
  return (
    <section
      className="flex shrink-0 flex-col border-t border-border bg-bg-elevated"
      style={{ height: open ? height : 36 }}
      data-testid="console"
    >
      <div className="flex h-9 shrink-0 items-center gap-2 px-3">
        <h2 className="font-semibold">{t("console.title")}</h2>
        <Button
          variant="ghost"
          size="iconSm"
          className="ml-auto"
          aria-label={open ? t("console.close") : t("console.open")}
          aria-expanded={open}
          onClick={() => useUiStore.getState().setConsoleOpen(!open)}
        >
          {open ? <ChevronDown /> : <ChevronUp />}
        </Button>
      </div>
      {open && (
        <div className="flex flex-1 items-center justify-center text-fg-muted">
          {t("console.empty")}
        </div>
      )}
    </section>
  );
}
