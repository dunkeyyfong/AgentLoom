import { expect, test } from "@playwright/test";

test("advanced inspector edits a step and undoes the change", async ({ page }) => {
  await page.goto("/workflows/demo");
  const card = page.getByTestId("node-card-ask");
  await expect(card).toBeVisible();

  await page.keyboard.press("/");
  const search = page.getByTestId("palette-search");
  await expect(search).toBeFocused();
  await search.fill("translate");
  await expect(page.getByTestId("palette-item-ai-translate")).toBeVisible();
  await search.clear();

  await card.click();
  await expect(page.getByTestId("inspector-field-temperature")).toBeHidden();
  await page.getByTestId("topbar-mode-advanced").click();
  await expect(page.getByTestId("inspector-field-temperature")).toBeVisible();
  const prompt = page.getByTestId("inspector-field-prompt").getByRole("textbox");
  await prompt.fill("Write a short outline");
  await expect(card).toContainText("Write a short outline");
  await page.getByTestId("topbar-undo").click();
  await expect(prompt).toHaveValue("");
  await expect(card).not.toContainText("Write a short outline");
});
