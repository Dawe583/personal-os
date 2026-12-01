import { expect, test } from "@playwright/test";

test("fits Czech dock labels without reducing touch targets at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.goto("/settings");
  await page.getByRole("radio", { name: "Čeština", exact: true }).click();
  const dock = page.locator(".workspace-dock");
  for (const item of await dock.locator("a,button").all()) {
    const label = item.locator("span").last();
    expect(await label.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    expect((await item.boundingBox())!.width).toBeGreaterThanOrEqual(44);
  }
});

test("keeps daily planning ahead of expandable notices and navigates their links", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  const panel = page.locator(".attention-panel");
  const summary = panel.locator("summary");
  await expect(summary).toContainText("Needs attention");
  expect(await page.locator("#focus-timer").evaluate((el) => Boolean(el.compareDocumentPosition(document.querySelector(".attention-panel")!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
  await expect(panel).not.toHaveAttribute("open");
  const [overview, notices] = await Promise.all([
    page.locator(".daily-overview").boundingBox(), summary.boundingBox(),
  ]);
  expect(overview!.y + overview!.height).toBeLessThanOrEqual(notices!.y);
  await expect(panel.getByRole("link").first()).toBeHidden();
  await summary.focus();
  await page.keyboard.press("Enter");
  await expect(panel).toHaveAttribute("open", "");
  await expect(panel.getByRole("link", { name: /unbilled billable time/ })).toBeVisible();
  await panel.getByRole("link", { name: /unconfirmed booking/ }).click();
  await expect(page).toHaveURL(/\/meet$/);
});

for (const width of [320, 390, 768, 1024]) for (const theme of ["Light", "Dark"]) {
  test(`Skeuo stays usable at ${width}px in ${theme}`, async ({ page }) => {
    // Each case visits seven populated routes, including charts and fonts.
    test.setTimeout(60_000);
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await page.getByRole("button", { name: "Try sample data", exact: true }).click();
    await page.goto("/settings");
    await page.getByRole("radio", { name: "Skeuo", exact: true }).click();
      await page.goto("/settings");
      await page.getByRole("radio", { name: theme, exact: true }).click();
      for (const route of ["/", "/tasks", "/finance", "/settings", "/invoices", "/health", "/learning"]) {
        await page.goto(route);
        await expect(page.locator("html")).toHaveAttribute("data-look", "skeuo");
        await expect(page.locator("h1").first()).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth), { message: `${route}, ${theme}, ${width}px` }).toBeLessThanOrEqual(1);
      }
      if (width < 640) {
        await page.goto("/settings");
        const field = page.getByRole("textbox", { name: "Your name", exact: true });
        expect((await field.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        expect(await field.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
        for (const swatch of await page.locator(".appearance-swatches > button").all()) {
          const box = (await swatch.boundingBox())!;
          expect(box.width).toBeGreaterThanOrEqual(44);
          expect(box.height).toBeGreaterThanOrEqual(44);
        }
        const nav = page.locator(".workspace-dock");
        for (const item of await nav.locator("a,button").all()) {
          const box = (await item.boundingBox())!;
          expect(box.height).toBeGreaterThanOrEqual(44);
          expect(box.width).toBeGreaterThanOrEqual(44);
        }
      }
  });
}

test("keeps Focus task picking and capture actions reachable on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  const picker = page.locator('#focus-timer button[aria-haspopup="menu"]');
  expect((await picker.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.getByRole("button", { name: "Quick capture", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Quick capture" });
  const save = dialog.getByRole("button", { name: "Save", exact: true });
  expect((await save.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await dialog.getByRole("textbox", { name: "What needs to be done?" }).fill("Phone capture target check");
  await expect(save).toBeEnabled();
  expect((await save.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await save.click();
  await expect(dialog).toBeHidden();
});
