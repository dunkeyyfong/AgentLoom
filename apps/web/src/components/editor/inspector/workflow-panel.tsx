import {
  IoKey,
  isListPortType,
  type JsonValue,
  ModelRef,
  PortType,
  portItemType,
  RetryPolicy,
  type Workflow,
} from "@agentloom/schema";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMetaIndex } from "../../../api/use-meta-index.js";
import { resolveText } from "../../../lib/i18n-text.js";
import { updateWorkflowMeta, updateWorkflowSettings } from "../../../stores/commands.js";
import { useGraphStore } from "../../../stores/graph-store.js";
import { Button } from "../../ui/button.js";
import { PromptEditor } from "../prompt/prompt-editor.js";
import { promptScope } from "../prompt/scope.js";
import { ModelPicker } from "./model-picker.js";
import { fieldClass, JsonInput } from "./schema-form/field.js";

const simpleTypes: PortType[] = ["text", "file", "image", "list<text>"];

function TypeSelect({
  value,
  advanced,
  onChange,
}: {
  value: PortType;
  advanced: boolean;
  onChange(value: PortType): void;
}) {
  const { t } = useTranslation(["editor", "common"]);
  const options = advanced ? PortType.options : [...new Set([value, ...simpleTypes])];
  return (
    <select
      aria-label={t("workflowForm.type")}
      className={fieldClass}
      value={value}
      onChange={(event) => onChange(PortType.parse(event.target.value))}
    >
      {options.map((type) => {
        const name = t(`common:portType.${portItemType(type)}`);
        return (
          <option key={type} value={type}>
            {isListPortType(type) ? t("common:portType.listOf", { type: name }) : name}
          </option>
        );
      })}
    </select>
  );
}

function KeyInput({
  value,
  taken,
  onChange,
}: {
  value: string;
  taken: string[];
  onChange(value: string): void;
}) {
  const { t } = useTranslation("editor");
  const [draft, setDraft] = useState<string>();
  const shown = draft ?? value;
  const valid = IoKey.safeParse(shown).success && (shown === value || !taken.includes(shown));
  return (
    <label>
      {t("workflowForm.key")}
      <input
        value={shown}
        className={fieldClass}
        aria-invalid={!valid}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          if (valid) {
            onChange(shown);
            setDraft(undefined);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
      />
      {!valid && (
        <span role="alert" className="text-danger">
          {t("validation.key")}
        </span>
      )}
    </label>
  );
}

function missingKey(prefix: string, taken: string[]): string {
  for (let index = 1; ; index++) {
    const key = `${prefix}_${index}`;
    if (!taken.includes(key)) return key;
  }
}

export function WorkflowPanel({ doc, advanced }: { doc: Workflow; advanced: boolean }) {
  const { t, i18n } = useTranslation(["editor", "common"]);
  const id = useId();
  const [newOutput, setNewOutput] = useState<string>();
  const run = useGraphStore.getState().run;
  const edit = (patch: Parameters<typeof updateWorkflowSettings>[0]) =>
    run(updateWorkflowSettings(patch));
  const inputs = doc.inputs;
  const outputs = doc.outputs ?? [];
  const metas = useMetaIndex();
  const scope = advanced ? promptScope(doc, undefined, metas.get, i18n.language) : undefined;
  const inputKeys = inputs.map((input) => input.key);
  const outputKeys = outputs.map((output) => output.key);
  const defaultModel = ModelRef.safeParse(doc.defaults?.model);
  return (
    <>
      <label>
        {t("inspector.workflowName")}
        <input
          className={fieldClass}
          defaultValue={doc.name}
          key={doc.name}
          data-testid="inspector-workflow-name"
          onBlur={(event) => run(updateWorkflowMeta({ name: event.target.value }))}
        />
      </label>
      <label>
        {t("inspector.workflowDescription")}
        <textarea
          className={fieldClass}
          value={doc.description ?? ""}
          onChange={(event) => run(updateWorkflowMeta({ description: event.target.value }))}
        />
      </label>
      <fieldset className="grid min-w-0 gap-2">
        <legend className="font-semibold">{t("workflowForm.inputs")}</legend>
        {inputs.map((input, index) => {
          const update = (patch: Partial<typeof input>) =>
            edit({
              inputs: inputs.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)),
            });
          return (
            <fieldset
              key={input.key}
              className="grid min-w-0 gap-2 rounded-input border border-border p-2"
            >
              <legend>{input.key}</legend>
              <KeyInput value={input.key} taken={inputKeys} onChange={(key) => update({ key })} />
              <div>
                {t("workflowForm.type")}
                <TypeSelect
                  value={input.type}
                  advanced={advanced}
                  onChange={(type) => update({ type })}
                />
              </div>
              <label>
                {t("workflowForm.label")}
                <input
                  className={fieldClass}
                  value={resolveText(input.label, i18n.language) ?? ""}
                  onChange={(event) => update({ label: event.target.value })}
                />
              </label>
              <label>
                {t("workflowForm.required")}
                <input
                  type="checkbox"
                  checked={input.required !== false}
                  onChange={(event) => update({ required: event.target.checked })}
                />
              </label>
              <label htmlFor={`${id}-default-${input.key}`}>{t("workflowForm.default")}</label>
              {advanced ? (
                <JsonInput
                  id={`${id}-default-${input.key}`}
                  value={input.default}
                  onChange={(value) => update({ default: value })}
                />
              ) : input.type === "text" ? (
                <input
                  className={fieldClass}
                  id={`${id}-default-${input.key}`}
                  value={typeof input.default === "string" ? input.default : ""}
                  onChange={(event) => update({ default: event.target.value || undefined })}
                />
              ) : input.type === "list<text>" ? (
                <textarea
                  className={fieldClass}
                  id={`${id}-default-${input.key}`}
                  value={Array.isArray(input.default) ? input.default.join("\n") : ""}
                  onChange={(event) =>
                    update({
                      default: event.target.value ? event.target.value.split("\n") : undefined,
                    })
                  }
                />
              ) : null}
              {advanced && (
                <>
                  <label htmlFor={`${id}-enum-${input.key}`}>{t("workflowForm.enum")}</label>
                  <JsonInput
                    id={`${id}-enum-${input.key}`}
                    value={input.enum}
                    onChange={(value) => {
                      if (value === undefined || (Array.isArray(value) && value.length))
                        update({ enum: value });
                    }}
                  />
                </>
              )}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => edit({ inputs: inputs.filter((_, i) => i !== index) })}
              >
                {t("form.remove")}
              </Button>
            </fieldset>
          );
        })}
        <Button
          size="sm"
          onClick={() =>
            edit({ inputs: [...inputs, { key: missingKey("input", inputKeys), type: "text" }] })
          }
        >
          {t("form.add")}
        </Button>
      </fieldset>
      {advanced && (
        <>
          <label>
            {t("workflowForm.tags")}
            <input
              className={fieldClass}
              defaultValue={doc.meta?.tags?.join(", ")}
              key={doc.meta?.tags?.join(", ")}
              onBlur={(event) =>
                edit({
                  meta: {
                    ...doc.meta,
                    tags: event.target.value
                      .split(",")
                      .map((tag) => tag.trim())
                      .filter(Boolean),
                  },
                })
              }
            />
          </label>
          <fieldset className="grid min-w-0 gap-2">
            <legend>{t("workflowForm.variables")}</legend>
            {Object.entries(doc.vars).map(([name, value]) => {
              const inputId = `${id}-var-${name}`;
              return (
                <fieldset
                  key={name}
                  className="grid min-w-0 gap-2 rounded-input border border-border p-2"
                >
                  <legend>{name}</legend>
                  <KeyInput
                    value={name}
                    taken={Object.keys(doc.vars)}
                    onChange={(key) => {
                      if (key !== name)
                        edit({
                          vars: Object.fromEntries(
                            Object.entries(doc.vars).map(([old, current]) => [
                              old === name ? key : old,
                              current,
                            ]),
                          ),
                        });
                    }}
                  />
                  <label htmlFor={inputId}>{t("workflowForm.value")}</label>
                  <JsonInput
                    id={inputId}
                    value={value}
                    onChange={(next) => {
                      if (next !== undefined) edit({ vars: { ...doc.vars, [name]: next } });
                    }}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      edit({
                        vars: Object.fromEntries(
                          Object.entries(doc.vars).filter(([key]) => key !== name),
                        ),
                      });
                    }}
                  >
                    {t("form.remove")}
                  </Button>
                </fieldset>
              );
            })}
            <Button
              size="sm"
              onClick={() => {
                const key = missingKey("var", Object.keys(doc.vars));
                edit({ vars: { ...doc.vars, [key]: "" } });
              }}
            >
              {t("form.add")}
            </Button>
          </fieldset>
          <fieldset className="grid gap-2">
            <legend>{t("workflowForm.defaults")}</legend>
            <ModelPicker
              value={defaultModel.data ?? "default"}
              advanced
              onChange={(value) => {
                edit({
                  defaults: { ...doc.defaults, model: value === "default" ? undefined : value },
                });
              }}
            />
            <label>
              {t("behaviour.timeout")} ({t("workflowForm.milliseconds")})
              <input
                className={fieldClass}
                type="number"
                min={1}
                value={doc.defaults?.timeoutMs ?? ""}
                onChange={(event) => {
                  const value = event.target.valueAsNumber;
                  if (!event.target.value || (Number.isInteger(value) && value > 0))
                    edit({ defaults: { ...doc.defaults, timeoutMs: value || undefined } });
                }}
              />
            </label>
            <label htmlFor={`${id}-retry`}>{t("behaviour.retries")}</label>
            <JsonInput
              id={`${id}-retry`}
              value={doc.defaults?.retry as JsonValue | undefined}
              onChange={(value) => {
                if (value === undefined) edit({ defaults: { ...doc.defaults, retry: undefined } });
                else {
                  const result = RetryPolicy.safeParse(value);
                  if (result.success) edit({ defaults: { ...doc.defaults, retry: result.data } });
                }
              }}
            />
          </fieldset>
          <fieldset className="grid gap-2">
            <legend>{t("workflowForm.outputs")}</legend>
            {outputs.map((output, index) => {
              const update = (patch: Partial<typeof output>) =>
                edit({
                  outputs: outputs.map((entry, i) =>
                    i === index ? { ...entry, ...patch } : entry,
                  ),
                });
              return (
                <fieldset
                  key={output.key}
                  className="grid gap-2 rounded-input border border-border p-2"
                >
                  <KeyInput
                    value={output.key}
                    taken={outputKeys}
                    onChange={(key) => update({ key })}
                  />
                  <div>
                    {t("workflowForm.type")}
                    <TypeSelect
                      value={output.type}
                      advanced
                      onChange={(type) => update({ type })}
                    />
                  </div>
                  {scope && (
                    <PromptEditor
                      value={output.from}
                      advanced
                      scope={scope}
                      label={t("workflowForm.from")}
                      onChange={(from) => {
                        if (from.trim()) update({ from });
                      }}
                    />
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => edit({ outputs: outputs.filter((_, i) => i !== index) })}
                  >
                    {t("form.remove")}
                  </Button>
                </fieldset>
              );
            })}
            {newOutput === undefined ? (
              <Button size="sm" onClick={() => setNewOutput("")}>
                {t("form.add")}
              </Button>
            ) : (
              <>
                {scope && (
                  <PromptEditor
                    value={newOutput}
                    advanced
                    scope={scope}
                    label={t("workflowForm.from")}
                    onChange={setNewOutput}
                  />
                )}
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    disabled={!newOutput.trim()}
                    onClick={() => {
                      edit({
                        outputs: [
                          ...outputs,
                          {
                            key: missingKey("output", outputKeys),
                            type: "text",
                            from: newOutput.trim(),
                          },
                        ],
                      });
                      setNewOutput(undefined);
                    }}
                  >
                    {t("form.add")}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setNewOutput(undefined)}>
                    {t("common:action.cancel")}
                  </Button>
                </div>
              </>
            )}
          </fieldset>
          <label>
            {t("workflowForm.mode")}
            <select className={fieldClass} value={doc.mode} disabled>
              <option value="sequential">{t("workflowForm.sequential")}</option>
              <option value="parallel">{t("workflowForm.parallel")}</option>
            </select>
          </label>
        </>
      )}
    </>
  );
}
