import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SchemaField } from "../../../src/components/editor/inspector/schema-form/field.js";
import {
  type FieldSchema,
  widgetFor,
} from "../../../src/components/editor/inspector/schema-form/schema.js";

const variants: FieldSchema = {
  oneOf: [
    { properties: { kind: { const: "first" }, first: { type: "string" } } },
    { properties: { kind: { const: "second" }, second: { type: "number" } } },
  ],
};

describe("schema form widget mapping (§10.3)", () => {
  it.each<{ schema: FieldSchema; widget: string; key?: string }>([
    { schema: { type: "string" }, widget: "text" },
    { schema: { type: "string" }, widget: "prompt", key: "prompt" },
    { schema: { type: "string", maxLength: 250 }, widget: "textarea" },
    { schema: { type: "string", enum: ["a", "b"] }, widget: "segment" },
    { schema: { type: "string", enum: ["a", "b", "c", "d", "e", "f", "g"] }, widget: "select" },
    { schema: { type: "string", format: "uri" }, widget: "uri" },
    { schema: { type: "string", "x-widget": "secret" }, widget: "secret" },
    { schema: { type: "string", "x-widget": "file" }, widget: "file" },
    { schema: { type: "integer", minimum: 0, maximum: 10 }, widget: "slider" },
    { schema: { type: "number" }, widget: "number" },
    { schema: { type: "boolean" }, widget: "switch" },
    { schema: { type: "array", items: { type: "string" } }, widget: "tags" },
    { schema: { type: "array", items: { type: "object", properties: {} } }, widget: "rows" },
    { schema: { type: "object", properties: {} }, widget: "object" },
    { schema: variants, widget: "union" },
    { schema: { type: "object" }, widget: "json" },
  ])("maps $widget", ({ schema, widget, key }) => {
    expect(widgetFor(schema, key ?? "field")).toBe(widget);
  });

  it("updates the discriminator and renders the corresponding fields", () => {
    const onChange = vi.fn();
    render(
      <SchemaField
        name="variant"
        path="variant"
        schema={variants}
        advanced
        value={{ kind: "first" }}
        onChange={onChange}
      />,
    );
    expect(screen.getByTestId("inspector-field-variant-first")).toBeTruthy();
    fireEvent.click(screen.getByText("second"));
    expect(onChange).toHaveBeenCalledWith({ kind: "second" });
  });

  it("shows localized validation and resets a field to its default", () => {
    const onChange = vi.fn();
    render(
      <SchemaField
        name="url"
        path="url"
        schema={{ type: "string", format: "uri", default: "https://example.com" }}
        advanced
        value="broken"
        onChange={onChange}
      />,
    );
    const field = within(screen.getByTestId("inspector-field-url"));
    expect(field.getByRole("alert").textContent).toBe("Enter a valid URL");
    fireEvent.click(field.getByRole("button", { name: "Reset Url" }));
    expect(onChange).toHaveBeenCalledWith(undefined);
  });
});
