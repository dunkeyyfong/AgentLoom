import { parseTemplate } from "@agentloom/expr";
import { autocompletion, completionKeymap, startCompletion } from "@codemirror/autocomplete";
import { defaultKeymap } from "@codemirror/commands";
import { EditorSelection, EditorState, Transaction } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../ui/button.js";
import { OUTPUT_DRAG_TYPE, type PromptReference, type PromptScope } from "./scope.js";
import {
  CHIP_DRAG_TYPE,
  type ChipOptions,
  draggedChips,
  setChipOptions,
  templateChips,
} from "./template-chips.js";

function insertReference(view: EditorView, path: string, from: number, to = from) {
  const insert = `{{ ${path} }}`;
  view.dispatch({
    changes: { from, to, insert },
    selection: EditorSelection.cursor(from + insert.length),
    userEvent: "input.complete",
  });
  view.focus();
}

export function PromptEditor({
  value,
  onChange,
  scope,
  advanced,
  label,
  ai = false,
}: {
  value: string;
  onChange(value: string): void;
  scope: PromptScope;
  advanced: boolean;
  label: string;
  ai?: boolean;
}) {
  const { t } = useTranslation(["editor", "common", "errors"]);
  const container = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView>(null);
  const [raw, setRaw] = useState(false);
  const references = useMemo<PromptReference[]>(
    () => [
      ...scope.inputs.map((ref) => ({ ...ref, label: t("prompt.input", { label: ref.label }) })),
      ...scope.outputs,
      ...scope.variables.map((ref) => ({
        ...ref,
        label: t("prompt.variable", { label: ref.label }),
      })),
      ...(scope.inContainer
        ? [
            { path: "item", label: t("prompt.item"), type: "any" as const },
            { path: "index", label: t("prompt.index"), type: "json" as const },
          ]
        : []),
      { path: "run.id", label: t("prompt.runId"), type: "text" },
    ],
    [scope, t],
  );
  const options = useMemo<ChipOptions>(
    () => ({
      raw: advanced && raw,
      advanced,
      references,
      messages: {
        syntax: t("errors:EXPR_SYNTAX.title"),
        unknown: t("errors:EXPR_UNKNOWN_REF.title"),
        literal: t("prompt.expression"),
        filter: (name) => t(`prompt.filter.${name}`),
      },
    }),
    [advanced, raw, references, t],
  );
  const latest = useRef({ value, label, onChange, options, t });
  latest.current = { value, label, onChange, options, t };

  useEffect(() => {
    const parent = container.current;
    if (!parent) return;
    const current = latest.current;
    const view = new EditorView({
      parent,
      state: EditorState.create({
        doc: current.value,
        extensions: [
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({
            "aria-label": current.label,
            role: "textbox",
            "aria-multiline": "true",
          }),
          EditorView.theme({
            "&": { minHeight: "5rem" },
            "&.cm-focused": { outline: "none" },
            ".cm-scroller": { maxHeight: "18rem", overflow: "auto", fontFamily: "inherit" },
            ".cm-content": { padding: "0.4rem" },
            ".cm-tooltip": {
              backgroundColor: "var(--color-bg-elevated)",
              color: "var(--color-fg)",
              borderColor: "var(--color-border)",
            },
            ".cm-tooltip-autocomplete ul li[aria-selected]": {
              backgroundColor: "var(--color-accent)",
              color: "var(--color-accent-fg)",
            },
          }),
          templateChips(current.options),
          autocompletion({
            override: [
              (context) => {
                const match = context.matchBefore(/\{\{[^{}\n]*/);
                if (!match && !context.explicit) return null;
                const from = match?.from ?? context.pos;
                const keyword = match?.text.slice(2).trim().toLocaleLowerCase() ?? "";
                return {
                  from,
                  filter: false,
                  options: latest.current.options.references
                    .filter(
                      ({ label, path }) =>
                        !keyword || `${label} ${path}`.toLocaleLowerCase().includes(keyword),
                    )
                    .map(({ label, path, type }) => ({
                      label,
                      detail: latest.current.t(
                        `common:portType.${type.startsWith("list<") ? type.slice(5, -1) : type}`,
                      ),
                      apply(target, _completion, start, end) {
                        insertReference(target, path, start, end);
                      },
                    })),
                };
              },
            ],
          }),
          keymap.of([...completionKeymap, ...defaultKeymap]),
          EditorView.domEventHandlers({
            dragover(event) {
              if (
                event.dataTransfer?.types.some(
                  (type) => type === OUTPUT_DRAG_TYPE || type === CHIP_DRAG_TYPE,
                )
              ) {
                event.preventDefault();
                return true;
              }
              return false;
            },
            drop(event, target) {
              if (event.dataTransfer?.types.includes(CHIP_DRAG_TYPE)) {
                event.preventDefault();
                const chip = draggedChips.get(target);
                draggedChips.delete(target);
                const destination = target.posAtCoords({ x: event.clientX, y: event.clientY });
                if (!chip || destination === null) return true;
                const to = chip.from + chip.source.length;
                if (destination >= chip.from && destination <= to) return true;
                if (target.state.sliceDoc(chip.from, to) !== chip.source) return true;
                target.dispatch({
                  changes: [
                    { from: chip.from, to },
                    { from: destination, insert: chip.source },
                  ],
                  userEvent: "move.drop",
                });
                return true;
              }
              const path = event.dataTransfer?.getData(OUTPUT_DRAG_TYPE);
              if (!event.dataTransfer?.types.includes(OUTPUT_DRAG_TYPE)) return false;
              event.preventDefault();
              if (!path || !latest.current.options.references.some((ref) => ref.path === path))
                return true;
              const position = target.posAtCoords({ x: event.clientX, y: event.clientY });
              insertReference(target, path, position ?? target.state.selection.main.head);
              return true;
            },
          }),
          EditorView.updateListener.of((update) => {
            if (
              update.docChanged &&
              !update.transactions.some((tx) => tx.annotation(Transaction.remote))
            ) {
              latest.current.onChange(update.state.doc.toString());
            }
          }),
        ],
      }),
    });
    editor.current = view;
    return () => {
      editor.current = null;
      view.destroy();
    };
  }, []);

  useEffect(() => {
    const view = editor.current;
    if (!view || view.state.doc.toString() === value) return;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: value },
      annotations: Transaction.remote.of(true),
    });
  }, [value]);
  useEffect(() => {
    editor.current?.dispatch({ effects: setChipOptions.of(options) });
  }, [options]);

  const parsed = parseTemplate(value);
  return (
    <div className="grid min-w-0 gap-1">
      <div className="flex flex-wrap gap-1">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            if (!editor.current) return;
            editor.current.focus();
            startCompletion(editor.current);
          }}
        >
          {t("prompt.insertVariable")}
        </Button>
        {advanced && (
          <Button
            size="sm"
            variant="ghost"
            data-testid="prompt-raw"
            aria-pressed={raw}
            onClick={() => setRaw(!raw)}
          >
            {t("prompt.raw")}
          </Button>
        )}
      </div>
      <div
        ref={container}
        className="min-w-0 rounded-input border border-border bg-bg-elevated focus-within:border-accent"
      />
      {!parsed.ok && (
        <p role="alert" className="text-meta text-danger">
          {parsed.error.code === "EXPR_UNKNOWN_REF"
            ? options.messages.unknown
            : options.messages.syntax}
        </p>
      )}
      <div className="flex items-center justify-between gap-1 text-meta text-fg-muted">
        <span>{t("prompt.characterCount", { count: [...value].length })}</span>
        {ai && (
          <Button size="sm" variant="ghost" disabled>
            {t("prompt.suggest")}
          </Button>
        )}
      </div>
    </div>
  );
}
