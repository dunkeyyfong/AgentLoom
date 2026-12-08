import {
  type Capabilities,
  ModelRef,
  type NodeDefinitionMeta,
  type NodeInstance,
  parseModelRef,
} from "@agentloom/schema";
import { Popover } from "radix-ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useModels, useProviderHealth, useProviders, useSettings } from "../../../api/queries.js";
import type { StudioProvider } from "../../../api/types.js";
import { updateNodeSettings } from "../../../stores/commands.js";
import { useGraphStore } from "../../../stores/graph-store.js";
import { Button } from "../../ui/button.js";
import { fieldClass } from "./schema-form/field.js";

type RequiredCapability = "text" | "vision" | "jsonSchema";
type Ref = ModelRef | "default";

function ProviderGroup({
  provider,
  query,
  capabilities,
  advanced,
  select,
}: {
  provider: StudioProvider;
  query: string;
  capabilities: RequiredCapability[];
  advanced: boolean;
  select(value: ModelRef): void;
}) {
  const { t } = useTranslation("editor");
  const models = useModels(provider.id);
  const health = useProviderHealth(provider.id);
  const state =
    health.isError || health.data?.ok === false ? "failed" : health.data?.ok ? "ok" : "unknown";
  return (
    <section className="grid gap-1">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h4 className="flex items-center gap-1 font-semibold">
          <span
            className={`size-2 rounded-full ${state === "ok" ? "bg-state-succeeded" : state === "failed" ? "bg-state-failed" : "bg-fg-subtle"}`}
            role="img"
            aria-label={t(`model.health.${state}`)}
          />
          {provider.displayName}
        </h4>
        <Button
          size="sm"
          variant="ghost"
          disabled={models.refresh.isPending}
          onClick={() => {
            models.refresh.mutate();
            health.mutate();
          }}
        >
          {t("model.refresh")}
        </Button>
      </div>
      {(models.query.isError || models.refresh.isError) && (
        <p role="status">{t("model.loadFailed")}</p>
      )}
      {models.query.isPending && <p role="status">{t("model.loading")}</p>}
      {models.query.data?.map((model) => {
        const ref = ModelRef.safeParse(`${provider.id}:${model.id}`);
        const incompatible = capabilities.some((capability) => !model.caps[capability]);
        if (
          !ref.success ||
          (incompatible && !advanced) ||
          !`${provider.displayName} ${model.name} ${model.id}`.toLowerCase().includes(query)
        )
          return null;
        const badges = (["vision", "tools", "jsonSchema"] as const).filter(
          (key: keyof Capabilities) => model.caps[key],
        );
        return (
          <Button
            key={model.id}
            size="sm"
            variant="ghost"
            className="h-auto justify-start whitespace-normal text-left"
            disabled={incompatible}
            onClick={() => select(ref.data)}
          >
            <span>{model.name}</span>
            <span className="text-meta text-fg-muted">
              {t(`model.billing.${provider.billing}`)}
              {badges.map((key) => ` · ${t(`model.capability.${key}`)}`)}
            </span>
            {incompatible && <span>{t("model.incompatible")}</span>}
            {advanced && model.caps.contextTokens && (
              <span>{t("model.context", { count: model.caps.contextTokens })}</span>
            )}
            {advanced &&
              model.pricing?.inPerMTok !== undefined &&
              model.pricing?.outPerMTok !== undefined && (
                <span>
                  {t("model.price", {
                    input: model.pricing.inPerMTok,
                    output: model.pricing.outPerMTok,
                  })}
                </span>
              )}
          </Button>
        );
      })}
    </section>
  );
}

export function ModelPicker({
  value,
  onChange,
  advanced,
  capabilities = [],
  allowDefault = true,
  cardId,
  defaultRef,
}: {
  value: Ref;
  onChange(value: Ref): void;
  advanced: boolean;
  capabilities?: RequiredCapability[];
  allowDefault?: boolean;
  cardId?: string | undefined;
  defaultRef?: ModelRef | undefined;
}) {
  const { t } = useTranslation("editor");
  const [open, setOpen] = useState(false);

  const select = (ref: Ref) => {
    onChange(ref);
    setOpen(false);
  };
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button
          size="sm"
          variant={cardId ? "ghost" : "secondary"}
          className={cardId ? "nodrag nopan nowheel min-w-0 max-w-full" : undefined}
          data-testid={cardId ? `node-model-${cardId}` : "inspector-model"}
          onClick={(event) => {
            if (cardId) event.stopPropagation();
          }}
        >
          {value === "default" ? (
            t(allowDefault ? "node.defaultModel" : "model.chooseFallback")
          ) : cardId ? (
            <span className="truncate">
              {parseModelRef(value).model} · {parseModelRef(value).providerId}
            </span>
          ) : (
            value
          )}
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="left"
          align="start"
          sideOffset={8}
          className="z-50 grid max-h-[70vh] w-80 gap-2 overflow-auto rounded-card border border-border bg-bg-elevated p-3 shadow-card"
        >
          <PickerContent
            capabilities={capabilities}
            advanced={advanced}
            allowDefault={allowDefault}
            select={select}
            defaultRef={defaultRef}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function PickerContent({
  capabilities,
  advanced,
  allowDefault,
  select,
  defaultRef,
}: {
  capabilities: RequiredCapability[];
  advanced: boolean;
  allowDefault: boolean;
  select(value: Ref): void;
  defaultRef: ModelRef | undefined;
}) {
  const { t } = useTranslation("editor");
  const [query, setQuery] = useState("");
  const providers = useProviders();
  const settings = useSettings();
  const effectiveDefault = defaultRef ?? settings.data?.defaultModel;
  return (
    <>
      <input
        type="search"
        aria-label={t("model.search")}
        placeholder={t("model.search")}
        className={fieldClass}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {allowDefault && (
        <Button size="sm" variant="ghost" onClick={() => select("default")}>
          {t("node.defaultModel")}
          {effectiveDefault ? ` · ${effectiveDefault}` : ""}
        </Button>
      )}
      {providers.isError && <p role="status">{t("model.loadFailed")}</p>}
      {providers.data
        ?.filter((provider) => provider.enabled)
        .map((provider) => (
          <ProviderGroup
            key={provider.id}
            provider={provider}
            query={query.trim().toLowerCase()}
            capabilities={capabilities}
            advanced={advanced}
            select={select}
          />
        ))}
      <Link className="text-accent" to="/providers">
        {t("model.addProvider")}
      </Link>
    </>
  );
}

export function NodeModelPicker({
  node,
  meta,
  advanced,
  inCard,
  defaultRef,
}: {
  node: NodeInstance;
  meta: NodeDefinitionMeta | undefined;
  advanced: boolean;
  inCard?: boolean;
  defaultRef?: ModelRef | undefined;
}) {
  if (meta?.category !== "ai" && !node.provider) return null;
  const capabilities: RequiredCapability[] = ["text"];
  if (
    Object.values(meta?.inputs ?? {}).some(({ type }) => type === "image" || type === "list<image>")
  ) {
    capabilities.push("vision");
  }
  if (node.type === "ai.extract@1") capabilities.push("jsonSchema");
  return (
    <ModelPicker
      value={node.provider?.ref ?? "default"}
      advanced={advanced}
      capabilities={capabilities}
      cardId={inCard ? node.id : undefined}
      defaultRef={defaultRef}
      onChange={(ref) => {
        const graph = useGraphStore.getState();
        const current = graph.doc?.nodes.find((entry) => entry.id === node.id);
        if (current)
          graph.run(updateNodeSettings(node.id, { provider: { ...current.provider, ref } }));
      }}
    />
  );
}
