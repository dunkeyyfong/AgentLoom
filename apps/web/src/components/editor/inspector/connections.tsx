import type { NodeDefinitionMeta, NodeInstance, Workflow } from "@agentloom/schema";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { checkConnection, edgeId, type MetaLookup } from "../../../lib/connect-rules.js";
import { humanize, resolveText } from "../../../lib/i18n-text.js";
import { connect } from "../../../stores/commands.js";
import { useGraphStore } from "../../../stores/graph-store.js";
import { Button } from "../../ui/button.js";
import { fieldClass } from "./schema-form/field.js";

export function Connections({
  doc,
  node,
  meta,
  lookup,
  titleOf,
}: {
  doc: Workflow;
  node: NodeInstance;
  meta: NodeDefinitionMeta;
  lookup: MetaLookup;
  titleOf(id: string): string;
}) {
  const { t, i18n } = useTranslation("editor");
  const [search, setSearch] = useState("");
  const [port, setPort] = useState<string>();
  function portTitle(id: string, side: "inputs" | "outputs", name: string) {
    const step = doc.nodes.find((candidate) => candidate.id === id);
    return (
      resolveText(step ? lookup(step.type)?.[side][name]?.label : undefined, i18n.language) ??
      humanize(name)
    );
  }
  const options =
    port === undefined
      ? []
      : doc.nodes.flatMap((other) => {
          if (other.parentId !== node.parentId) return [];
          return Object.keys(lookup(other.type)?.outputs ?? {}).flatMap((name) => {
            const edge = { source: other.id, sourcePort: name, target: node.id, targetPort: port };
            const check = checkConnection(doc, lookup, edge);
            const label = `${titleOf(other.id)} · ${portTitle(other.id, "outputs", name)}`;
            return check.ok &&
              !check.replaces &&
              label.toLowerCase().includes(search.trim().toLowerCase())
              ? [{ edge, label }]
              : [];
          });
        });
  if (!Object.keys(meta.inputs).length && !Object.keys(meta.outputs).length) return null;
  return (
    <details className="rounded-input border border-border p-2">
      <summary className="cursor-pointer font-semibold">{t("connections.title")}</summary>
      <ul className="grid gap-2 pt-2">
        {Object.entries(meta.inputs).map(([name, spec]) => {
          const links = doc.edges.filter(
            (edge) => edge.target === node.id && edge.targetPort === name,
          );
          const label = portTitle(node.id, "inputs", name);
          return (
            <li key={name} className="grid gap-1">
              <span>{label}</span>
              {links.map((link) => (
                <span key={link.id} className="text-meta text-fg-muted">
                  ← {titleOf(link.source)} · {portTitle(link.source, "outputs", link.sourcePort)}
                </span>
              ))}
              {(!links.length || spec.multiple) && (
                <Button
                  size="sm"
                  aria-expanded={port === name}
                  aria-label={t("connections.connectPort", { label })}
                  onClick={() => {
                    setPort(port === name ? undefined : name);
                    setSearch("");
                  }}
                >
                  {t("connections.connect")}
                </Button>
              )}
              {port === name && (
                <>
                  <input
                    type="search"
                    className={fieldClass}
                    aria-label={t("connections.search")}
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                  {!options.length && <p role="status">{t("connections.empty")}</p>}
                  {options.map(({ edge, label: sourceLabel }) => {
                    const id = edgeId(
                      edge,
                      doc.edges.map((item) => item.id),
                    );
                    return (
                      <Button
                        key={id}
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          useGraphStore.getState().run(connect({ id, ...edge }));
                          setPort(undefined);
                        }}
                      >
                        {sourceLabel}
                      </Button>
                    );
                  })}
                </>
              )}
            </li>
          );
        })}
        {Object.keys(meta.outputs).map((name) => (
          <li key={`out-${name}`} className="grid gap-1">
            <span>{portTitle(node.id, "outputs", name)}</span>
            {doc.edges
              .filter((edge) => edge.source === node.id && edge.sourcePort === name)
              .map((link) => (
                <span key={link.id} className="text-meta text-fg-muted">
                  → {titleOf(link.target)} · {portTitle(link.target, "inputs", link.targetPort)}
                </span>
              ))}
          </li>
        ))}
      </ul>
    </details>
  );
}
