import { expect, test } from "@playwright/test";

test.use({ locale: "cs-CZ", timezoneId: "Europe/Prague" });

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 920 }]) {
  test(`captures a long Czech task from Today and starts its focus session at ${viewport.width}px`, async ({ page, context }) => {
    await context.route("**/api/market/**", (route) => route.fulfill({ json: { quotes: [], errors: [] } }));
    await page.setViewportSize(viewport);
    await page.goto("/");
    await page.getByRole("button", { name: "Začít s prázdným prostorem" }).click();
    const priorities = page.getByTestId("today-priorities");
    const add = priorities.getByRole("button", { name: "Nový úkol", exact: true });
    const first = "Zkontrolovat seznam podkladů";
    const long = "Připravit podklady na důležitou schůzku s opravdu dlouhým názvem, aby úkol zůstal čitelný i na úzkém mobilním displeji";
    const slots = priorities.getByRole("button", { name: "Vybrat prioritu", exact: true });

    for (const [index, title] of [first, long].entries()) {
      await add.focus();
      await page.keyboard.press("Enter");
      const dialog = page.getByRole("dialog", { name: "Rychlý zápis" });
      const input = dialog.getByRole("textbox", { name: "Co je potřeba udělat?" });
      await expect(input).toBeFocused();
      await input.fill(title);
      await input.press("Enter");
      await expect(dialog).not.toBeVisible();
      await expect(slots).toHaveCount(3 - index);
      await slots.first().click();
      await page.getByRole("menuitem", { name: title, exact: true }).click();
    }

    const rows = priorities.locator(".priority-row");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText(first);
    await expect(rows.nth(1)).toContainText(long);
    await expect(priorities.locator(".today-priority-lead")).toContainText(first);
    await rows.nth(0).getByRole("checkbox", { name: "Označit jako hotové", exact: true }).click();
    await expect(priorities.locator(".today-priority-lead")).toHaveCount(1);
    await expect(priorities.locator(".today-priority-lead")).toContainText(long);
    await expect(rows.nth(1)).toHaveAttribute("aria-current", "true");
    const button = rows.nth(1).getByRole("button", { name: `Spustit Focus: ${long}`, exact: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await button.focus();
    await expect(button).toBeFocused();
    await button.press("Enter");
    const timer = page.locator("#focus-timer");
    await expect(timer).toBeFocused();
    await expect(timer).toBeInViewport();
    await expect(timer.getByRole("status")).toHaveText("Hluboká práce běží");
    await expect(timer.getByText(long, { exact: true })).toBeVisible();
    await expect(timer.getByRole("button", { name: "Pozastavit", exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}
