import { type Expression, parseTemplate } from "@agentloom/expr";
import { type Extension, RangeSet, StateEffect, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, WidgetType } from "@codemirror/view";
import { portColor } from "../../../lib/port-colors.js";
import type { PromptReference } from "./scope.js";

export const CHIP_DRAG_TYPE = "application/x-agentloom-prompt-chip";
export const draggedChips = new WeakMap<EditorView, { from: number; source: string }>();

export interface ChipOptions {
  raw: boolean;
  advanced: boolean;
  references: PromptReference[];
  messages: {
    syntax: string;
    unknown: string;
    literal: string;
    filter(name: string): string;
  };
}

class ExpressionChip extends WidgetType {
  constructor(
    readonly label: string,
    readonly source: string,
    readonly color: string,
    readonly advanced: boolean,
    readonly invalid: boolean,
    readonly from: number,
  ) {
    super();
  }

  override eq(other: ExpressionChip) {
    return (
      other.label === this.label &&
      other.source === this.source &&
      other.color === this.color &&
      other.advanced === this.advanced &&
      other.invalid === this.invalid &&
      other.from === this.from
    );
  }

  toDOM(view: EditorView) {
    const element = document.createElement("span");
    element.className =
      "mx-0.5 inline-block rounded-input bg-bg-subtle px-1.5 text-meta font-medium";
    element.classList.toggle("text-danger", this.invalid);
    element.textContent = this.label;
    element.setAttribute("aria-label", this.label);
    element.style.borderInlineStart = `2px solid ${this.color}`;
    if (this.advanced) element.title = this.source;
    if (!this.invalid) {
      element.draggable = true;
      element.classList.add("cursor-grab");
      element.addEventListener("dragstart", (event) => {
        draggedChips.set(view, { from: this.from, source: this.source });
        event.dataTransfer?.setData(CHIP_DRAG_TYPE, "chip");
        if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
      });
      element.addEventListener("dragend", () => {
        draggedChips.delete(view);
      });
    }
    return element;
  }
}

function findReference(expression: Expression, choices: PromptReference[]) {
  const { head } = expression;
  if (head.kind === "literal") return undefined;
  return choices.find(({ path }) => {
    const parsed = parseTemplate(`{{ ${path} }}`);
    if (!parsed.ok) return false;
    const segment = parsed.template.segments[0];
    if (segment?.kind !== "expr" || segment.expr.head.kind !== "path") return false;
    const ref = segment.expr.head;
    return (
      ref.root === head.root && ref.segments.every((item, index) => head.segments[index] === item)
    );
  });
}

export function chipDecorations(text: string, options: ChipOptions): DecorationSet {
  const parsed = parseTemplate(text);
  if (!parsed.ok) {
    const offset = parsed.error.details?.offset;
    const from = typeof offset === "number" ? Math.min(offset, text.length) : 0;
    const start = Math.max(0, text.lastIndexOf("{{", from));
    const end = text.indexOf("}}", from);
    const to = end < 0 ? text.length : end + 2;
    const invalidText = text.slice(start, to);
    if (!invalidText || (end < 0 && /^\{\{\s*[^{}\n]*$/.test(invalidText))) return Decoration.none;
    const message =
      parsed.error.code === "EXPR_UNKNOWN_REF" ? options.messages.unknown : options.messages.syntax;
    if (options.raw)
      return Decoration.set([
        Decoration.mark({
          class: "underline decoration-wavy text-danger",
          attributes: { title: message },
        }).range(start, to),
      ]);
    return Decoration.set([
      Decoration.replace({
        widget: new ExpressionChip(
          message,
          invalidText,
          "var(--color-danger)",
          options.advanced,
          true,
          start,
        ),
      }).range(start, to),
    ]);
  }
  return Decoration.set(
    parsed.template.segments.flatMap((segment) => {
      if (segment.kind !== "expr") return [];
      const { start, end } = segment.span;
      const { head, filters } = segment.expr;
      const reference = findReference(segment.expr, options.references);
      const unknown = head.kind === "path" && head.root !== "env" && !reference;
      if (options.raw)
        return unknown
          ? [
              Decoration.mark({
                class: "underline decoration-wavy text-danger",
                attributes: { title: options.messages.unknown },
              }).range(start, end),
            ]
          : [];
      const label =
        reference?.label ?? (unknown ? options.messages.unknown : options.messages.literal);
      const suffix = filters.length
        ? ` · ${filters.map(({ name }) => options.messages.filter(name)).join(", ")}`
        : "";
      const color = reference?.path.startsWith("nodes.")
        ? portColor(reference.type)
        : reference?.path.startsWith("inputs.")
          ? "var(--color-accent)"
          : "var(--color-fg-muted)";
      return [
        Decoration.replace({
          widget: new ExpressionChip(
            label + suffix,
            text.slice(start, end),
            color,
            options.advanced,
            unknown,
            start,
          ),
        }).range(start, end),
      ];
    }),
  );
}

export const setChipOptions = StateEffect.define<ChipOptions>();

export function templateChips(initial: ChipOptions): Extension {
  const field = StateField.define<{ options: ChipOptions; decorations: DecorationSet }>({
    create(state) {
      return { options: initial, decorations: chipDecorations(state.doc.toString(), initial) };
    },
    update(value, transaction) {
      const option = transaction.effects.find((effect) => effect.is(setChipOptions));
      if (!transaction.docChanged && !option) return value;
      const options = option?.value ?? value.options;
      return { options, decorations: chipDecorations(transaction.newDoc.toString(), options) };
    },
    provide: (field) => [
      EditorView.decorations.from(field, (state) => state.decorations),
      EditorView.atomicRanges.of((view) =>
        view.state.field(field).options.raw ? RangeSet.empty : view.state.field(field).decorations,
      ),
    ],
  });
  return field;
}
