import { expect, test, type Page } from "@playwright/test";

const quote = (id: string, price: number, currency = "USD") => ({
  id, name: id, assetClass: "stock", price, change: 0, changePct: 0, changeBasis: "previousClose", previousClose: price, open: price, high: price, low: price, volume: null,
  currency, unit: "share", marketState: "regular", asOf: new Date().toISOString(),
});
const PRICES: Record<string, number> = { AAPL: 200, "CZK=": 23, SPX: 6000 };

test.beforeEach(async ({ context }) => {
  await context.route("**/api/market/quotes?*", (route) => {
    const symbols = new URL(route.request().url()).searchParams.get("symbols")?.split(",") ?? [];
    route.fulfill({ json: { quotes: symbols.filter((s) => PRICES[s]).map((s) => quote(s, PRICES[s])), errors: [] } });
  });
  await context.route("**/api/market/history?*", (route) => {
    const symbol = new URL(route.request().url()).searchParams.get("symbol") ?? "";
    const now = Math.floor(Date.now() / 86_400_000) * 86_400;
    const candles = Array.from({ length: 30 }, (_, i) => ({ time: now - (29 - i) * 86_400, open: 1, high: 1, low: 1, close: (PRICES[symbol] ?? 1), volume: 0 }));
    route.fulfill({ json: { symbol, range: "1Y", interval: "1d", candles } });
  });
  await context.route("**/api/market/macro*", (route) => route.fulfill({ json: { series: [] } }));
});

async function openFinance(page: Page) {
  await page.goto("/finance?tab=portfolio");
  await page.getByRole("button", { name: "Start empty" }).click();
  await expect(page.getByRole("radio", { name: "Portfolio" })).toBeChecked();
}

async function record(page: Page, kind: "Buy" | "Dividend", fields: Record<string, string>) {
  await page.getByRole("button", { name: "Record a trade" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: kind }).click();
  await dialog.getByLabel("Instrument").selectOption("AAPL");
  for (const [label, value] of Object.entries(fields)) await dialog.getByLabel(label, { exact: true }).fill(value);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toHaveCount(0);
}

test("targets, drift, cash helper and dividend tracker render and persist", async ({ page }) => {
  await openFinance(page);
  await record(page, "Buy", { Quantity: "10", "Price per unit": "150", Fee: "0", "CZK per 1 USD": "22" });
  await record(page, "Dividend", { "Gross dividend": "5", "Tax withheld": "0.75", "CZK per 1 USD": "23" });

  await page.getByRole("radio", { name: "Rebalance" }).click();
  const panel = page.getByTestId("finance-rebalance");
  await expect(panel).toBeVisible();

  // A 60 % target on AAPL vs its 100 % weight → drift shows, deltas suggest selling.
  await panel.getByLabel("Symbol or asset class").fill("AAPL");
  await panel.getByLabel("Target %").fill("60");
  await panel.getByRole("button", { name: "Add", exact: true }).click();
  await expect(panel.getByText("100.00% / 60.00%").first()).toBeVisible();
  await expect(panel.getByText("Other").first()).toBeVisible();

  // The cash helper assigns new money to the underweight bucket.
  await panel.getByLabel("Cash to invest (CZK)").fill("23000");
  await expect(panel.getByText("Kč", { exact: false }).nth(0)).toBeVisible();
  await expect(panel.getByText("AAPL").first()).toBeVisible();

  // Dividend tracker: net 4.25 × 23 = 97.75 CZK, 15 % tax estimate shown.
  await expect(panel.getByText("Dividend income")).toBeVisible();
  await expect(panel.getByText("Kč 97.75")).toBeVisible();
  await expect(panel.getByText("Est. Czech tax · 15 %")).toBeVisible();

  // Targets survive a reload via localStorage.
  await page.reload();
  await page.getByRole("radio", { name: "Rebalance" }).click();
  await expect(page.getByTestId("finance-rebalance").getByText("100.00% / 60.00%").first()).toBeVisible();
});

test("rebalance panel has no overflow at 320px in every look", async ({ page }) => {
  await openFinance(page);
  await record(page, "Buy", { Quantity: "10", "Price per unit": "150", Fee: "0", "CZK per 1 USD": "22" });
  for (const look of ["Ink & Paper", "Glass", "Skeuo"]) {
    await page.goto("/settings");
    await page.getByRole("radio", { name: look, exact: true }).click();
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto("/finance?tab=rebalance");
    const panel = page.getByTestId("finance-rebalance");
    await expect(panel).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `horizontal overflow in ${look}`).toBe(0);
    const slug = { "Ink & Paper": "ink", Glass: "glass", Skeuo: "skeuo" }[look];
    await page.screenshot({ path: `test-results/rebalance-${slug}-320.png` });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/finance?tab=rebalance");
  await expect(page.getByTestId("finance-rebalance")).toBeVisible();
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  await page.screenshot({ path: "test-results/rebalance-desktop-dark.png" });
});
