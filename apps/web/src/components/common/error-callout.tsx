import { ERROR_CODES, type ErrorCode } from "@agentloom/schema";
import { CircleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useUiStore } from "../../stores/ui-store.js";

/** Error code → title + fix (§15.2). Never the server message; Advanced adds the code. */
export function ErrorCallout({ code }: { code: string }) {
  const { t } = useTranslation("errors");
  const advanced = useUiStore((s) => s.mode === "advanced");
  const known: ErrorCode = (ERROR_CODES as readonly string[]).includes(code)
    ? (code as ErrorCode)
    : "INTERNAL_ERROR";
  return (
    <div
      role="alert"
      className="flex gap-2 rounded-card border border-danger bg-danger-subtle p-3 text-body"
    >
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-danger" />
      <div className="flex flex-col gap-1">
        <strong className="font-semibold">{t(`${known}.title`)}</strong>
        <span className="text-fg-muted">{t(`${known}.fix`)}</span>
        {advanced && <code className="font-mono text-meta text-fg-subtle">{known}</code>}
      </div>
    </div>
  );
}
