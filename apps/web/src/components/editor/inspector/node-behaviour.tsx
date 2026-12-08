import {
  ErrorClass,
  type NodeDefinitionMeta,
  type NodeInstance,
  RetryPolicy,
  type Workflow,
} from "@agentloom/schema";
import { useTranslation } from "react-i18next";
import { updateNodeSettings } from "../../../stores/commands.js";
import { useGraphStore } from "../../../stores/graph-store.js";
import { Button } from "../../ui/button.js";
import { ModelPicker } from "./model-picker.js";
import { fieldClass } from "./schema-form/field.js";

export function NodeBehaviour({
  node,
  meta,
  defaults,
}: {
  node: NodeInstance;
  meta: NodeDefinitionMeta;
  defaults: Workflow["defaults"];
}) {
  const { t } = useTranslation("editor");
  const set = (patch: Parameters<typeof updateNodeSettings>[1]) =>
    useGraphStore.getState().run(updateNodeSettings(node.id, patch));
  const retry = node.retry ?? defaults?.retry ?? RetryPolicy.parse({});
  const setRetry = (patch: Partial<RetryPolicy>) => {
    const result = RetryPolicy.safeParse({ ...retry, ...patch });
    if (result.success) set({ retry: result.data });
  };
  const fallback = node.provider?.fallback ?? [];
  const setFallback = (next: typeof fallback) =>
    set({ provider: { ref: node.provider?.ref ?? "default", fallback: next } });
  const cacheLocked = meta.sideEffects || !meta.cacheable;
  return (
    <details className="rounded-input border border-border p-2">
      <summary className="cursor-pointer font-semibold">{t("behaviour.title")}</summary>
      <div className="grid gap-2 pt-2">
        <label>
          {t("behaviour.retries")}
          <input
            type="number"
            className={fieldClass}
            min={0}
            max={10}
            value={node.retry?.max ?? ""}
            placeholder={String(retry.max)}
            onChange={(e) => {
              if (e.target.value === "") set({ retry: undefined });
              else setRetry({ max: e.target.valueAsNumber });
            }}
          />
        </label>
        <label>
          {t("behaviour.backoff")}
          <select
            className={fieldClass}
            value={retry.backoff}
            onChange={(e) =>
              setRetry({ backoff: e.target.value === "fixed" ? "fixed" : "exponential" })
            }
          >
            <option value="exponential">{t("behaviour.exponential")}</option>
            <option value="fixed">{t("behaviour.fixed")}</option>
          </select>
        </label>
        <label>
          {t("behaviour.delay")}
          <input
            type="number"
            min={1}
            className={fieldClass}
            value={retry.baseMs ?? ""}
            placeholder="1000"
            onChange={(e) => {
              if (!e.target.value) {
                const { baseMs, ...remaining } = retry;
                if (baseMs !== undefined) set({ retry: remaining });
              } else setRetry({ baseMs: e.target.valueAsNumber });
            }}
          />
        </label>
        <fieldset className="grid gap-1">
          <legend>{t("behaviour.retryOn")}</legend>
          {ErrorClass.options.map((key) => (
            <label key={key} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={retry.on.includes(key)}
                onChange={(e) =>
                  setRetry({
                    on: e.target.checked
                      ? [...retry.on, key]
                      : retry.on.filter((event) => event !== key),
                  })
                }
              />{" "}
              {t(`behaviour.error.${key}`)}
            </label>
          ))}
        </fieldset>
        <fieldset className="grid grid-cols-2 gap-2">
          <legend>{t("behaviour.timeout")}</legend>
          {[60_000, 1_000].map((unit) => {
            const minutes = unit === 60_000;
            const part = (ms: number) => Math.floor(minutes ? ms / unit : (ms % 60_000) / unit);
            return (
              <label key={unit}>
                {t(minutes ? "behaviour.minutes" : "behaviour.seconds")}
                <input
                  type="number"
                  min={0}
                  className={fieldClass}
                  value={node.timeoutMs === undefined ? "" : part(node.timeoutMs)}
                  placeholder={String(part(defaults?.timeoutMs ?? 600_000))}
                  onChange={(e) => {
                    const current = node.timeoutMs ?? 0;
                    const incoming = e.target.value === "" ? 0 : e.target.valueAsNumber;
                    if (!Number.isInteger(incoming) || incoming < 0) return;
                    const next = current + (incoming - part(current)) * unit;
                    set({ timeoutMs: next || undefined });
                  }}
                />
              </label>
            );
          })}
        </fieldset>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            disabled={cacheLocked}
            checked={!cacheLocked && (node.cache ?? true)}
            onChange={(event) => set({ cache: event.target.checked })}
          />{" "}
          {t("behaviour.cache")}
        </label>
        {cacheLocked && <p className="text-meta text-fg-muted">{t("behaviour.cacheLocked")}</p>}
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={node.disabled === true}
            onChange={(event) => set({ disabled: event.target.checked })}
          />{" "}
          {t("behaviour.disabled")}
        </label>
        {(meta.category === "ai" || node.provider) && (
          <fieldset className="grid gap-1">
            <legend>{t("behaviour.fallback")}</legend>
            {fallback.map((ref, index) => (
              <div
                key={`${ref}-${fallback.slice(0, index).filter((previous) => previous === ref).length}`}
                className="flex flex-wrap items-center gap-1"
              >
                <ModelPicker
                  value={ref}
                  advanced
                  allowDefault={false}
                  onChange={(value) => {
                    if (value !== "default")
                      setFallback(fallback.map((old, i) => (i === index ? value : old)));
                  }}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={!index}
                  onClick={() => {
                    const updated = fallback.slice();
                    updated.splice(index - 1, 2, ref, fallback[index - 1] ?? ref);
                    setFallback(updated);
                  }}
                >
                  {t("form.moveUp")}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setFallback(fallback.filter((_, i) => i !== index))}
                >
                  {t("form.remove")}
                </Button>
              </div>
            ))}
            <ModelPicker
              value="default"
              advanced
              allowDefault={false}
              onChange={(value) => {
                if (value !== "default") setFallback([...fallback, value]);
              }}
            />
          </fieldset>
        )}
      </div>
    </details>
  );
}
