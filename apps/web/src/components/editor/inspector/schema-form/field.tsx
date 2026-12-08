import { JsonValue, type NodeDefinitionMeta } from "@agentloom/schema";
import { useVirtualizer } from "@tanstack/react-virtual";
import { type ReactNode, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCredentials } from "../../../../api/queries.js";
import { humanize, resolveText } from "../../../../lib/i18n-text.js";
import { Button } from "../../../ui/button.js";
import { Segmented } from "../../../ui/segmented.js";
import { PromptEditor } from "../../prompt/prompt-editor.js";
import type { PromptScope } from "../../prompt/scope.js";
import {
  asObject,
  discriminator,
  type FieldSchema,
  fieldError,
  objectDefaults,
  widgetFor,
} from "./schema.js";

export const fieldClass =
  "min-w-0 w-full rounded-input border border-border bg-bg-elevated px-2 py-1";

interface FieldProps {
  schema: FieldSchema;
  name: string;
  scope?: PromptScope;
  path: string;
  meta?: NodeDefinitionMeta;
  advanced: boolean;
  value?: JsonValue | undefined;
  required?: boolean | undefined;
  onChange(value: JsonValue | undefined): void;
}

function CredentialInput({
  id,
  value,
  onChange,
}: Pick<FieldProps, "value" | "onChange"> & { id: string }) {
  const { t } = useTranslation("editor");
  const credentials = useCredentials();
  const ref = typeof value === "string" ? value : "";
  return (
    <select
      id={id}
      className={fieldClass}
      value={ref}
      onChange={(e) => onChange(e.target.value || undefined)}
    >
      <option value="">{t("form.chooseCredential")}</option>
      {ref && !credentials.data?.some(({ name }) => name === ref) && (
        <option value={ref}>{ref}</option>
      )}
      {credentials.data?.map(({ name }) => (
        <option key={name} value={name}>
          {name}
        </option>
      ))}
    </select>
  );
}

export function JsonInput({
  id,
  value,
  onChange,
}: Pick<FieldProps, "value" | "onChange"> & { id: string }) {
  const { t } = useTranslation("editor");
  const [draft, setDraft] = useState<string>();
  const [invalid, setInvalid] = useState(false);
  return (
    <>
      <textarea
        id={id}
        className={fieldClass}
        rows={3}
        aria-invalid={invalid}
        value={draft ?? (value === undefined ? "" : JSON.stringify(value, null, 2))}
        onBlur={() => {
          if (!invalid) setDraft(undefined);
        }}
        onChange={(event) => {
          const text = event.target.value;
          setDraft(text);
          try {
            const parsed = text.trim() ? JsonValue.parse(JSON.parse(text)) : undefined;
            setInvalid(false);
            onChange(parsed);
          } catch {
            setInvalid(true);
          }
        }}
      />
      {invalid && (
        <p role="alert" className="text-danger">
          {t("validation.json")}
        </p>
      )}
    </>
  );
}

function ChildrenFields({ schema, value, onChange, ...props }: FieldProps) {
  const object = asObject(value);
  return Object.entries(schema.properties ?? {})
    .filter(([, field]) => field.const === undefined)
    .map(([name, field]) => (
      <SchemaField
        key={name}
        {...props}
        name={name}
        schema={field}
        path={`${props.path}.${name}`}
        required={schema.required?.includes(name)}
        value={object[name]}
        onChange={(next) => {
          const updated = { ...object };
          if (next === undefined) delete updated[name];
          else updated[name] = next;
          onChange(updated);
        }}
      />
    ));
}

function ArrayInput({ schema, value, onChange, ...props }: FieldProps) {
  const { t } = useTranslation("editor");
  const [tag, setTag] = useState("");
  const scroll = useRef<HTMLDivElement>(null);
  const items = Array.isArray(value) ? value : [];
  const rows = schema.items?.type !== "string";
  const virtual = items.length > 50;
  const list = useVirtualizer({
    count: items.length,
    getScrollElement: () => scroll.current,
    estimateSize: () => (rows ? 140 : 64),
    overscan: 3,
    enabled: virtual,
  });
  const move = (from: number, to: number) => {
    const next = [...items];
    const [item] = next.splice(from, 1);
    if (item !== undefined) next.splice(to, 0, item);
    onChange(next);
  };
  const addTag = () => {
    if (tag.trim()) {
      onChange([...items, tag.trim()]);
      setTag("");
    }
  };
  const itemAt = (index: number) => {
    const item = items[index];
    if (item === undefined) return null;
    return (
      <fieldset key={index} className="grid min-w-0 gap-2 rounded-input border border-border p-2">
        <legend>{rows ? t("form.row", { number: index + 1 }) : String(item)}</legend>
        {rows && schema.items && (
          <ChildrenFields
            {...props}
            schema={schema.items}
            value={item}
            onChange={(next) =>
              onChange(items.map((existing, i) => (i === index ? (next ?? {}) : existing)))
            }
          />
        )}
        <div className="flex flex-wrap gap-1">
          {rows && (
            <>
              <Button
                size="sm"
                variant="ghost"
                disabled={index === 0}
                onClick={() => move(index, index - 1)}
              >
                {t("form.moveUp")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={index === items.length - 1}
                onClick={() => move(index, index + 1)}
              >
                {t("form.moveDown")}
              </Button>
            </>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onChange(items.filter((_, i) => i !== index))}
          >
            {t("form.remove")}
          </Button>
        </div>
      </fieldset>
    );
  };
  return (
    <>
      {virtual ? (
        <div ref={scroll} className="max-h-96 overflow-auto">
          <div className="relative" style={{ height: list.getTotalSize() }}>
            {list.getVirtualItems().map(({ index, start, key }) => (
              <div
                key={key}
                data-index={index}
                ref={list.measureElement}
                className="absolute inset-x-0 top-0 pb-1"
                style={{ transform: `translateY(${start}px)` }}
              >
                {itemAt(index)}
              </div>
            ))}
          </div>
        </div>
      ) : (
        items.map((_, index) => itemAt(index))
      )}
      {!rows && (
        <input
          className={fieldClass}
          aria-label={t("form.addTag")}
          value={tag}
          onChange={(e) => setTag(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addTag();
            }
          }}
        />
      )}
      <Button
        size="sm"
        variant="secondary"
        onClick={() => {
          if (!rows) addTag();
          else if (schema.items) {
            onChange([...items, objectDefaults(schema.items)]);
          }
        }}
      >
        {t("form.add")}
      </Button>
    </>
  );
}

export function SchemaField(props: FieldProps) {
  const { name, path, schema, meta, advanced, required, onChange } = props;
  const { t, i18n } = useTranslation("editor");
  const id = useId();
  const [template, setTemplate] = useState<boolean>();
  const value = props.value === undefined ? schema.default : props.value;
  const ui = meta?.configUi?.fields?.[path];
  const fieldKey = `nodes:${meta?.type}.fields.${path}`;
  const local = (key: string) => (i18n.exists(key) ? String(i18n.t(key)) : undefined);
  const label =
    resolveText(ui?.label, i18n.language) ??
    local(`${fieldKey}.label`) ??
    schema.title ??
    humanize(name);
  const help =
    resolveText(ui?.help, i18n.language) ?? local(`${fieldKey}.help`) ?? schema.description;
  const placeholder =
    resolveText(ui?.placeholder, i18n.language) ?? local(`${fieldKey}.placeholder`);
  const widget = widgetFor(schema, name, ui?.widget);
  const allowsTemplate = widget === "prompt" || advanced;
  const error = fieldError(schema, value, required === true, allowsTemplate);
  const text = typeof value === "string" ? value : "";
  const attrs = {
    id,
    "aria-label": label,
    "aria-invalid": Boolean(error),
    "aria-describedby": help || error ? `${id}-description` : undefined,
  };
  const optionLabel = (option: string) =>
    resolveText(ui?.options?.[option], i18n.language) ??
    local(`${fieldKey}.options.${option}`) ??
    option;
  const options =
    schema.enum?.map((option) => ({ value: option, label: optionLabel(option) })) ?? [];
  const union = widget === "union" ? discriminator(schema) : undefined;
  const selected = union?.options.find(
    (branch) => branch.properties?.[union.key]?.const === asObject(value)[union.key],
  );
  const canTemplate = advanced && ["text", "textarea", "uri", "segment", "select"].includes(widget);
  const templateActive = canTemplate && (template ?? text.includes("{{"));
  const step =
    schema.multipleOf ?? (schema.type === "integer" ? 1 : widget === "slider" ? 0.1 : "any");
  let control: ReactNode;
  if ((templateActive || widget === "prompt") && props.scope) {
    control = (
      <PromptEditor
        value={text}
        onChange={onChange}
        scope={props.scope}
        advanced={advanced}
        label={label}
        ai={meta?.category === "ai"}
      />
    );
  } else if (templateActive || ["text", "uri", "prompt", "textarea"].includes(widget)) {
    const textProps = {
      ...attrs,
      className: fieldClass,
      value: text,
      placeholder,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        onChange(e.target.value),
    };
    control =
      ["prompt", "textarea"].includes(widget) && !templateActive ? (
        <textarea
          {...textProps}
          rows={widget === "prompt" ? 5 : 3}
          className={`${fieldClass} max-h-60 [field-sizing:content]`}
        />
      ) : (
        <input {...textProps} type={widget === "uri" && !templateActive ? "url" : "text"} />
      );
  } else if (widget === "segment") {
    control = <Segmented value={text} options={options} onChange={onChange} label={label} />;
  } else if (widget === "select") {
    control = (
      <select
        {...attrs}
        value={text}
        className={fieldClass}
        onChange={(e) => onChange(e.target.value || undefined)}
      >
        <option value="">{t("form.choose")}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    );
  } else if (widget === "number" || widget === "slider") {
    control = (
      <>
        {widget === "slider" && (
          <input
            type="range"
            aria-label={t("form.slider", { label })}
            min={schema.minimum}
            max={schema.maximum}
            step={step}
            value={typeof value === "number" ? value : schema.minimum}
            onChange={(e) => onChange(e.target.valueAsNumber)}
          />
        )}
        <input
          {...attrs}
          type="number"
          className={fieldClass}
          min={schema.minimum}
          max={schema.maximum}
          step={step}
          value={typeof value === "number" ? value : ""}
          onChange={(e) =>
            onChange(Number.isFinite(e.target.valueAsNumber) ? e.target.valueAsNumber : undefined)
          }
        />
      </>
    );
  } else if (widget === "switch") {
    control = (
      <input
        {...attrs}
        role="switch"
        aria-checked={value === true}
        type="checkbox"
        checked={value === true}
        onChange={(e) => onChange(e.target.checked)}
      />
    );
  } else if (widget === "secret") {
    control = <CredentialInput id={id} value={value} onChange={onChange} />;
  } else if (widget === "file" && advanced) {
    control = (
      <input
        {...attrs}
        className={fieldClass}
        value={schema.properties ? String(asObject(value).path ?? "") : text}
        onChange={(e) =>
          onChange(
            schema.properties ? { ...asObject(value), path: e.target.value } : e.target.value,
          )
        }
      />
    );
  } else if (widget === "tags" || widget === "rows") {
    control = <ArrayInput key={path} {...props} value={value} />;
  } else if (widget === "object") {
    const children = <ChildrenFields {...props} value={value} />;
    control =
      Object.keys(schema.properties ?? {}).length > 4 ? (
        <details>
          <summary>{label}</summary>
          <div className="grid gap-2">{children}</div>
        </details>
      ) : (
        <fieldset className="grid min-w-0 gap-2 rounded-input border border-border p-2">
          <legend>{label}</legend>
          {children}
        </fieldset>
      );
  } else if (union) {
    control = (
      <>
        <Segmented
          value={String(asObject(value)[union.key] ?? "")}
          label={label}
          options={union.options.map((branch) => {
            const option = String(branch.properties?.[union.key]?.const);
            return { value: option, label: branch.title ?? optionLabel(option) };
          })}
          onChange={(next) => {
            const branch = union.options.find(
              (candidate) => candidate.properties?.[union.key]?.const === next,
            );
            if (branch) onChange({ ...objectDefaults(branch), [union.key]: next });
          }}
        />
        {selected && <ChildrenFields {...props} schema={selected} value={value} />}
      </>
    );
  } else {
    control = advanced ? (
      <JsonInput id={id} value={value} onChange={onChange} />
    ) : (
      <p className="text-fg-muted">{t("form.advancedOnly")}</p>
    );
  }

  return (
    <div
      data-testid={`inspector-field-${path.replaceAll(".", "-")}`}
      data-widget={widget}
      className="grid min-w-0 gap-1"
    >
      <div className="flex flex-wrap items-center gap-1">
        {!["object", "switch"].includes(widget) && (
          <label htmlFor={id} className="font-medium">
            {label}
          </label>
        )}
        {widget === "switch" && (
          <>
            {control}
            <label htmlFor={id}>{label}</label>
          </>
        )}
        {advanced && props.value !== undefined && (
          <Button
            size="iconSm"
            variant="ghost"
            aria-label={t("form.reset", { label })}
            onClick={() => {
              setTemplate(false);
              onChange(undefined);
            }}
          >
            ↺
          </Button>
        )}
        {canTemplate && (
          <Button
            size="sm"
            variant="ghost"
            aria-pressed={templateActive}
            onClick={() => setTemplate(!templateActive)}
          >
            {t("form.useVariable")}
          </Button>
        )}
      </div>
      {widget !== "switch" && control}
      {(schema.maxLength ?? 0) >= 200 && (
        <span className="text-meta text-fg-muted">
          {text.length} / {schema.maxLength}
        </span>
      )}
      {(help || error) && (
        <div id={`${id}-description`}>
          {help && <p className="text-meta text-fg-muted">{help}</p>}
          {error && (
            <p className="text-meta text-danger" role="alert">
              {t(`validation.${error.key}`, { limit: error.limit })}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
