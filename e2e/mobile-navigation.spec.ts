import { expect, test } from "@playwright/test";

for (const width of [320, 390]) {
  test(`phone menu searches Czech names, filters spaces and keeps actions reachable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await page.getByRole("button", { name: "Try sample data", exact: true }).click();
    await page.goto("/settings");
    await page.getByRole("radio", { name: "Skeuo", exact: true }).click();
    await page.getByRole("radio", { name: width === 320 ? "Dark" : "Light", exact: true }).click();
    await page.getByRole("radio", { name: "Čeština", exact: true }).click();
    const trigger = page.locator(".workspace-dock").getByRole("button", { name: "Více", exact: true });
    await trigger.click();
    const menu = page.getByRole("dialog", { name: "Více", exact: true });
    const search = menu.getByRole("textbox", { name: "Najít modul…", exact: true });
    await expect(search).not.toBeFocused();
    await page.evaluate(() => document.fonts.ready);
    const notes = menu.getByText("Poznámky", { exact: true });
    expect(await notes.evaluate((el) => { const range = document.createRange(); range.selectNodeContents(el); return range.getClientRects().length; })).toBe(1);
    await search.focus();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await trigger.click();
    await search.fill("predplatne");
    await expect(menu.getByRole("link", { name: "Předplatné", exact: true })).toBeVisible();
    await menu.getByRole("link", { name: "Předplatné", exact: true }).click();
    await expect(page).toHaveURL(/\/subscriptions$/);
    await expect(menu).toBeHidden();
    await trigger.click();
    await expect(search).toHaveValue("");
    const spaces = menu.getByRole("group", { name: "Filtrovat navigaci podle prostoru" });
    await spaces.getByRole("button", { name: "Trhy", exact: true }).click();
    await expect(menu.getByRole("link", { name: "Tržní kalendář", exact: true })).toBeVisible();
    await expect(menu.getByRole("link", { name: "Deník", exact: true })).toHaveCount(0);
    await search.fill("no-such-module");
    await expect(menu.getByText("Žádný modul neodpovídá.", { exact: false })).toBeVisible();
    await menu.getByRole("button", { name: "Vymazat hledání modulů" }).click();
    await spaces.getByRole("button", { name: "Vše", exact: true }).click();
    const results = menu.getByTestId("mobile-nav-results");
    expect(await results.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    const footer = menu.getByRole("button", { name: "Upravit navigaci", exact: true });
    const before = (await footer.boundingBox())!;
    await results.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    expect((await footer.boundingBox())!.y).toBe(before.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await footer.click();
    const editor = page.getByRole("dialog", { name: "Upravit navigaci", exact: true });
    await expect(menu).toBeHidden();
    await expect(editor).toBeVisible();
    const row = editor.getByTestId("nav-row-/tasks").first();
    await row.scrollIntoViewIfNeeded();
    for (const control of await row.locator("button, select").all()) {
      const box = (await control.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  });
}
