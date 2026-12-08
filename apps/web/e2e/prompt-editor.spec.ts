import { expect, test } from "@playwright/test";

test("prompt chips suggest ancestor outputs and delete as one item", async ({ page }) => {
  await page.goto("/workflows/demo");
  await page.getByTestId("node-card-ask").click();
  const field = page.getByTestId("inspector-field-prompt");
  const editor = field.getByRole("textbox");
  await editor.pressSequentially("{{");
  const menu = page.getByRole("listbox");
  await expect(menu.getByRole("option", { name: /Nhập chữ/ })).toBeVisible();
  await expect(menu.getByRole("option", { name: /Lưu tệp/ })).toHaveCount(0);
  await menu.getByRole("option", { name: /Nhập chữ/ }).click();
  await expect(editor).toContainText("Nhập chữ");
  await expect(editor).not.toContainText("{{");
  await editor.press("Backspace");
  await expect(editor).not.toContainText("Nhập chữ");

  await page.getByTestId("topbar-mode-advanced").click();
  await editor.fill("{{ inputs.topic }}");
  await expect(editor).toContainText("Input:");
  await field.getByTestId("prompt-raw").click();
  await expect(editor).toContainText("{{ inputs.topic }}");
});
