import { type Capabilities, ModelRef } from "@agentloom/schema";
import { Popover } from "radix-ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useModels, useProviders, useSettings } from "../../../api/queries.js";
import type { StudioProvider } from "../../../api/types.js";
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
  return (
    <section className="grid gap-1">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h4 className="font-semibold">{provider.displayName}</h4>
        <Button
          size="sm"
          variant="ghost"
          disabled={models.refresh.isPending}
          onClick={() => models.refresh.mutate()}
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
}: {
  value: Ref;
  onChange(value: Ref): void;
  advanced: boolean;
  capabilities?: RequiredCapability[];
  allowDefault?: boolean;
}) {
  const { t } = useTranslation("editor");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const providers = useProviders(open);
  const settings = useSettings();
  const select = (ref: Ref) => {
    onChange(ref);
    setOpen(false);
    setQuery("");
  };
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button size="sm" data-testid="inspector-model">
          {value === "default"
            ? t(allowDefault ? "node.defaultModel" : "model.chooseFallback")
            : value}
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="left"
          align="start"
          sideOffset={8}
          className="z-50 grid max-h-[70vh] w-80 gap-2 overflow-auto rounded-card border border-border bg-bg-elevated p-3 shadow-card"
        >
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
              {settings.data?.defaultModel ? ` · ${settings.data.defaultModel}` : ""}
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
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
