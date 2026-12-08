import { deleteCharBackward } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PromptEditor } from "../../../src/components/editor/prompt/prompt-editor.js";
import type { PromptScope } from "../../../src/components/editor/prompt/scope.js";

describe("prompt chips (§11)", () => {
  const scope: PromptScope = {
    inputs: [{ path: "inputs.topic", label: "Topic", type: "text" }],
    outputs: [],
    variables: [],
    inContainer: false,
  };

  it("displays a localized chip and deletes the complete source span", () => {
    const template = "Explain {{ inputs.topic | upper }}";
    const onChange = vi.fn();
    render(
      <PromptEditor
        value={template}
        onChange={onChange}
        scope={scope}
        advanced={false}
        label="Prompt"
      />,
    );
    const textbox = screen.getByRole("textbox", { name: "Prompt" });
    expect(textbox.textContent).toContain("Input: Topic · uppercase");
    expect(textbox.textContent).not.toContain("{{");
    const view = EditorView.findFromDOM(textbox);
    if (!view) throw new Error("Editor view was not mounted");
    act(() => {
      view.dispatch({ selection: { anchor: template.length } });
      deleteCharBackward(view);
    });
    expect(onChange).toHaveBeenLastCalledWith("Explain ");
  });
});
