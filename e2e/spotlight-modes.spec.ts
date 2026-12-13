import { expect, test } from "@playwright/test";

test.beforeEach(async ({ baseURL, context, page }) => {
  const origin = new URL(baseURL!).origin;
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith("/api/")) return route.fulfill({ json: { quotes: [], errors: [] } });
    return route.continue();
  });
  await page.goto("/inbox");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await expect(page.getByTestId("inbox-capture")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+k");
  await expect(page.getByRole("dialog", { name: "Search" }).getByRole("combobox")).toBeFocused();
});

test("Enter on a quick mode does not execute the selected task action", async ({ page }) => {
  const palette = page.getByRole("dialog", { name: "Search" });
  const input = palette.getByRole("combobox");
  const task = palette.getByRole("button", { name: "Add a task", exact: true });
  await input.fill("+ Unsubmitted groceries");
  await expect(palette.getByRole("option", { name: /Unsubmitted groceries/ })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Tab");
  await expect(task).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(input).toHaveValue("");
  await expect(input).toBeFocused();
  await expect(task).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.type("Unsubmitted groceries");
  await expect(palette.getByRole("option", { name: /Unsubmitted groceries/ })).toHaveCount(0);
});

test("Space on a quick mode returns typing to the search field", async ({ page }) => {
  const palette = page.getByRole("dialog", { name: "Search" });
  const input = palette.getByRole("combobox");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(palette.getByRole("button", { name: "Jump to a market" })).toBeFocused();
  await page.keyboard.press("Space");
  await expect(input).toHaveValue("$ ");
  await expect(input).toBeFocused();
  await page.keyboard.type("zlato");
  await expect(palette.getByRole("option", { name: /Gold/ })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Escape");
  await expect(palette).toBeHidden();
});

test.describe("phone", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("tapping Search notes accepts typing immediately and Enter opens the result", async ({ page }) => {
    const palette = page.getByRole("dialog", { name: "Search" });
    const input = palette.getByRole("combobox");
    await palette.getByRole("button", { name: "Search notes" }).tap();
    await expect(input).toHaveValue("/ ");
    await expect(input).toBeFocused();
    await page.keyboard.type("Weekly review");
    await expect(palette.getByRole("option", { name: /^Weekly review/ })).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("textbox", { name: "Note title" })).toHaveValue("Weekly review");
  });
});

test("clicking a quick-mode row also keeps typing in Spotlight", async ({ page }) => {
  const palette = page.getByRole("dialog", { name: "Search" });
  const input = palette.getByRole("combobox");
  await palette.getByRole("option", { name: /^Run a command/ }).click();
  await expect(input).toHaveValue("> ");
  await expect(input).toBeFocused();
  await page.keyboard.type("Customize navigation");
  await expect(palette.getByRole("option", { name: "Customize navigation" })).toHaveAttribute("aria-selected", "true");
});
