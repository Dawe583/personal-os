import { expect, test } from "@playwright/test";

for (const scenario of [
  { locale: "en-US", viewport: { width: 1440, height: 900 }, empty: "Start empty", open: "Quick capture", task: "What needs to be done?", repeat: "Repeat", weekly: "Weekly" },
  { locale: "cs-CZ", viewport: { width: 390, height: 844 }, empty: "Začít s prázdným prostorem", open: "Rychlý zápis", task: "Co je potřeba udělat?", repeat: "Opakování", weekly: "Týdně" },
]) {
  test(`keeps an unsaved Quick Capture draft after Escape (${scenario.locale}, ${scenario.viewport.width}px)`, async ({ browser }) => {
    const context = await browser.newContext({ locale: scenario.locale, viewport: scenario.viewport });
    const page = await context.newPage();
    await page.goto("/");
    await page.getByRole("button", { name: scenario.empty, exact: true }).click();
    await page.getByRole("button", { name: scenario.open, exact: true }).first().click();
    const dialog = page.getByRole("dialog", { name: scenario.open, exact: true });
    const draft = dialog.getByRole("textbox", { name: scenario.task });
    await draft.fill("Synthetic task with an unsaved recurrence");
    await dialog.getByLabel(scenario.repeat).selectOption("weekly");
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();

    await page.getByRole("button", { name: scenario.open, exact: true }).first().click();
    const reopened = page.getByRole("dialog", { name: scenario.open, exact: true });
    const resumed = reopened.getByRole("textbox", { name: scenario.task });
    await expect(resumed).toHaveValue("Synthetic task with an unsaved recurrence");
    await expect(reopened.getByLabel(scenario.repeat)).toHaveValue("weekly");
    await resumed.press("Enter");
    await expect(reopened).not.toBeVisible();

    await page.getByRole("button", { name: scenario.open, exact: true }).first().click();
    const nextDraft = page.getByRole("dialog", { name: scenario.open, exact: true });
    await expect(nextDraft.getByRole("textbox", { name: scenario.task })).toHaveValue("");
    await expect(nextDraft.getByLabel(scenario.repeat)).toHaveValue("none");
    await page.keyboard.press("Escape");

    await page.goto("/tasks");
    const saved = page.getByRole("button", { name: /Synthetic task with an unsaved recurrence/ });
    await expect(saved).toBeVisible();
    await expect(saved).toContainText(scenario.weekly);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await context.close();
  });
}
