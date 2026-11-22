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
  await page.getByRole("button", { name: "More", exact: true }).first().click();
  await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit habit", exact: true });
  await expect(editor.getByRole("radio", { name: "Water", exact: true })).toBeChecked();
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor).toBeHidden();
  await page.goto("/");
  const habit = page.getByRole("checkbox", { name: "Daily water", exact: true });
  await expect(habit).not.toBeChecked();
  await habit.click();
  await expect(habit).toBeChecked();
  await page.reload();
  await expect(habit).toBeChecked();
});

test("keeps the compact countdown and timer actions separate near the desktop breakpoint", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  const focus = page.locator("#focus-timer");
  for (const width of [1024, 1100, 1280, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    const timer = focus.getByRole("timer");
    const start = focus.getByRole("button", { name: "Start", exact: true });
    await expect(start).toBeVisible();
    await expect(async () => {
      const dialBox = await timer.boundingBox();
      const actionBox = await start.boundingBox();
      expect(dialBox).not.toBeNull();
      expect(actionBox).not.toBeNull();
      if (!dialBox || !actionBox) throw new Error("Focus timer or action has no visible bounds");
      const overlaps = dialBox.x < actionBox.x + actionBox.width && actionBox.x < dialBox.x + dialBox.width
        && dialBox.y < actionBox.y + actionBox.height && actionBox.y < dialBox.y + dialBox.height;
      expect(overlaps, `Focus dial and Start at ${width}px`).toBe(false);
    }).toPass();
  }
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

test("scrolls keyboard-focused deck options completely into view on a narrow phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.goto("/learning");
  const cards = page.getByTestId("learning-cards");
  await cards.getByLabel("Deck", { exact: true }).fill("Vocabulary");
  await cards.getByLabel("Front", { exact: true }).fill("bonjour");
  await cards.getByLabel("Back", { exact: true }).fill("hello");
  await cards.getByRole("button", { name: "Add card", exact: true }).click();
  const decks = page.getByTestId("learning-review").getByRole("radiogroup", { name: "Deck", exact: true });
  const options = decks.getByRole("radio");
  await options.first().focus();
  expect(await decks.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
  for (let index = 1; index < await options.count(); index++) await page.keyboard.press("Tab");
  const last = options.last();
  await expect(last).toBeFocused();
  const bounds = await decks.boundingBox();
  const focused = await last.boundingBox();
  if (!bounds || !focused) throw new Error("Deck controls have no visible bounds");
  expect(focused.x).toBeGreaterThanOrEqual(bounds.x);
  expect(focused.x + focused.width).toBeLessThanOrEqual(bounds.x + bounds.width);
});

for (const width of [320, 390]) {
  test(`keeps populated editors and financial rows inside a ${width}px viewport`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await page.getByRole("button", { name: "Try sample data", exact: true }).click();
    for (const route of ["/", "/people", "/documents", "/budget", "/health", "/learning", "/notes", "/tasks"]) {
      await page.goto(route);
      await expect(page.locator("h1").first()).toBeVisible();
      await expect(page.locator(".page-icon svg")).toBeVisible();
      // Wait for card entrance and chart layout, then sample several frames:
      // a single passing frame during animation can hide a persistent overflow.
      await page.locator(".workspace-page").evaluate(async () => {
        await document.fonts.ready;
        await new Promise((resolve) => setTimeout(resolve, 750));
      });
      for (let frame = 0; frame < 3; frame++) {
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, `${route} at ${width}px, frame ${frame}`).toBeLessThanOrEqual(1);
        await page.evaluate(() => new Promise(requestAnimationFrame));
      }
    }
  });
}
