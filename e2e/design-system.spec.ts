import { expect, test } from "@playwright/test";

test("saves a named habit icon and retains it through reload and daily completion", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty", exact: true }).click();
  await page.goto("/habits");
  await page.getByRole("button", { name: "New habit", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "New habit" });
  await dialog.getByLabel("Name", { exact: true }).fill("Daily water");
  await dialog.getByRole("radio", { name: "Water", exact: true }).click();
  await expect(dialog.getByRole("radio", { name: "Water", exact: true })).toBeChecked();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.getByText("Daily water", { exact: true }).first()).toBeVisible();
  await page.goto("/");
  const habit = page.getByRole("checkbox", { name: "Daily water", exact: true });
  await expect(habit).not.toBeChecked();
  await habit.click();
  await expect(habit).toBeChecked();
  await page.reload();
  await expect(habit).toBeChecked();
});

test("keeps collapsed navigation discoverable with keyboard focus", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.getByRole("button", { name: "Collapse sidebar", exact: true }).click();
  const nav = page.getByRole("navigation", { name: "Main navigation" }).first();
  // Collapsing removes visible labels, not the links' accessible names.
  const notes = nav.getByRole("link", { name: "Notes", exact: true });
  await notes.focus();
  await notes.press("Enter");
  await expect(page.getByRole("heading", { name: "Notes", exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Expand sidebar", exact: true }).click();
  await expect(nav.getByRole("link", { name: "Notes", exact: true })).toHaveAttribute("aria-current", "page");
});
