import type { NodeDefinitionMeta, NodeInstance, Workflow } from "@agentloom/schema";
import { useTranslation } from "react-i18next";
import { useMetaIndex } from "../../../../api/use-meta-index.js";
import { humanize, resolveText } from "../../../../lib/i18n-text.js";
import { updateNodeConfig } from "../../../../stores/commands.js";
import { useGraphStore } from "../../../../stores/graph-store.js";
import { promptScope } from "../../prompt/scope.js";
import { SchemaField } from "./field.js";
import type { FieldSchema } from "./schema.js";

export function SchemaForm({
  meta,
  node,
  doc,
  advanced,
  titleOf,
}: {
  meta: NodeDefinitionMeta;
  node: NodeInstance;
  doc: Workflow;
  advanced: boolean;
  titleOf(id: string): string;
}) {
  const { t, i18n } = useTranslation("editor");
  const metas = useMetaIndex();
  const scope = promptScope(doc, node.id, metas.get, i18n.language);
  const schema = meta.configSchema as FieldSchema;
  const fields = schema.properties ?? {};
  const main = meta.configUi?.simple ?? schema.required?.slice(0, 4) ?? [];
  const rest = Object.keys(fields).filter((name) => !main.includes(name));
  const portFields = Object.keys(meta.inputs).filter((name) => Object.hasOwn(fields, name));
  const renderFields = (names: string[]) =>
    names.map((name) => {
      const field = Object.hasOwn(fields, name) ? fields[name] : undefined;
      if (!field) return null;
      const links = doc.edges.filter((edge) => edge.target === node.id && edge.targetPort === name);
      if (links.length && portFields.includes(name)) {
        return (
          <p
            key={name}
            className="rounded-input bg-bg-subtle px-2 py-1"
            data-testid={`inspector-field-${name}`}
          >
            {t("form.linked", {
              label: resolveText(meta.inputs[name]?.label, i18n.language) ?? humanize(name),
              source: links.map((link) => titleOf(link.source)).join(", "),
            })}
          </p>
        );
      }
      if (!advanced && (meta.configUi?.fields?.[name]?.widget ?? field["x-widget"]) === "file")
        return null;
      return (
        <SchemaField
          key={name}
          schema={field}
          name={name}
          path={name}
          meta={meta}
          advanced={advanced}
          scope={scope}
          value={node.config[name]}
          required={schema.required?.includes(name)}
          onChange={(value) => useGraphStore.getState().run(updateNodeConfig(node.id, name, value))}
        />
      );
    });
  const otherFields = rest.filter((name) => !portFields.includes(name));
  return (
    <div className="grid min-w-0 gap-3">
      {renderFields(
        (advanced ? [...main, ...rest] : main).filter((name) => !portFields.includes(name)),
      )}
      {portFields.length > 0 && (
        <fieldset className="grid min-w-0 gap-2">
          <legend className="font-semibold">{t("form.inputValues")}</legend>
          <p className="text-meta text-fg-muted">{t("form.inputHint")}</p>
          {renderFields(portFields)}
        </fieldset>
      )}
      {!advanced && otherFields.length > 0 && (
        <details>
          <summary className="cursor-pointer font-medium">{t("form.more")}</summary>
          <div className="grid gap-3 pt-2">{renderFields(otherFields)}</div>
        </details>
      )}
    </div>
  );
}
