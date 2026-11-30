import { expect, test, type Page } from "@playwright/test";

test.beforeEach(async ({ context }) => {
  await context.route("**/api/market/**", (route) => route.fulfill({ json: { quotes: [], errors: [], candles: [], series: [] } }));
});

async function seed(page: Page) {
  await page.goto("/finance?tab=simulator");
  await page.getByRole("button", { name: "Try sample data" }).click();
  await page.goto("/finance?tab=simulator");
  await expect(page.getByRole("radio", { name: "Simulator" })).toBeChecked();
}

test("renders the simulator with fan chart and readouts", async ({ page }) => {
  await seed(page);
  await expect(page.getByTestId("simulator-metrics")).toBeVisible();
  await expect(page.getByTestId("simulator-chart")).toBeVisible();
  await expect(page.getByTestId("simulator-flows")).toContainText(/Kč|€|\$/);
});

test("stress presets change the projection", async ({ page }) => {
  await seed(page);
  const median = page.getByTestId("simulator-metrics").locator("div").first();
  const before = await median.textContent();
  await page.getByTestId("stress-expenseJump").click();
  await expect(median).not.toHaveText(before ?? "");
});

test("horizon slider moves the projection", async ({ page }) => {
  await seed(page);
  const slider = page.getByRole("slider", { name: /Horizon|Horizont/ });
  await expect(slider).toHaveValue("24");
  await slider.fill("48");
  const median = page.getByTestId("simulator-metrics").locator("div").first();
  await expect(median).toContainText(/Kč|€|\$/);
});

test("cashflow links to the simulator", async ({ page }) => {
  await page.goto("/cashflow");
  await page.getByRole("button", { name: "Try sample data" }).click();
  await page.goto("/cashflow");
  await page.getByTestId("cashflow-simulator-link").getByRole("link").click();
  await expect(page.getByRole("radio", { name: "Simulator" })).toBeChecked();
  await expect(page.getByTestId("simulator-chart")).toBeVisible();
});

test("fits a 320px viewport without overflow", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await seed(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBe(0);
  await expect(page.getByTestId("simulator-chart")).toBeVisible();
});
