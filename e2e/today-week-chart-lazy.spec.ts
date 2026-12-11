import { expect, test } from "@playwright/test";

test("keeps Today capture responsive and the weekly chart usable offline on mobile", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "cs-CZ" });
  const page = await context.newPage();

  await page.goto("/");
  await page.getByRole("button", { name: "Začít s prázdným prostorem", exact: true }).click();
  await page.keyboard.press("c");
  const capture = page.getByRole("dialog");
  await expect(capture).toBeVisible();
  await capture.getByRole("textbox").fill("Synthetic mobile task");
  await capture.getByRole("textbox").press("Enter");
  await expect(capture).not.toBeVisible();
  await expect(page.getByTestId("timeline-tray-task").filter({ hasText: "Synthetic mobile task" })).toBeVisible();

  const chart = page.getByTestId("today-week-chart");
  await expect(chart).toBeVisible();
  const chartTop = await chart.evaluate((node) => node.getBoundingClientRect().top);
  expect(chartTop).toBeGreaterThan(390);
  await expect(chart.locator(".recharts-surface")).toHaveCount(0);

  await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, { timeout: 120_000 });
  await context.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("timeline-tray-task").filter({ hasText: "Synthetic mobile task" })).toBeVisible();
  await expect(page.getByTestId("today-week-chart").locator(".recharts-surface")).toHaveCount(0);

  await page.getByTestId("today-week-chart").scrollIntoViewIfNeeded();
  await expect(page.getByTestId("today-week-chart").locator(".recharts-surface")).toBeVisible();
  await page.keyboard.press("c");
  await expect(page.getByRole("dialog")).toBeVisible();
  await context.close();
});
