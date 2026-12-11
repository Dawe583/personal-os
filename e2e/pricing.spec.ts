import { expect, test } from "@playwright/test";

// /pricing had no Playwright coverage even though its view already exposes
// stable testids. The page is static and local-only (billing is unconfigured
// in e2e), so it must render and survive an offline reload like every other
// workspace screen.

async function expectTiers(page) {
  await expect(page.getByTestId("pricing-hero")).toBeVisible();
  await expect(page.getByTestId("pricing-free")).toBeVisible();
  await expect(page.getByTestId("pricing-expert")).toBeVisible();
  await expect(page.getByTestId("pricing-pro")).toBeVisible();
  await expect(page.getByTestId("pricing-expert")).toContainText("15 \u20ac");
}

test("shows the three pricing tiers and keeps them through an offline reload", async ({ page, context }) => {
  await page.goto("/pricing");
  await page.getByRole("button", { name: "Start empty" }).click();

  await expectTiers(page);

  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await expectTiers(page);
});

test.describe("pricing on phones", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("shows the three pricing tiers", async ({ page }) => {
    await page.goto("/pricing");
    await page.getByRole("button", { name: "Start empty" }).click();
    await expectTiers(page);
  });
});
