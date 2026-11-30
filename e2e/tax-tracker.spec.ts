import { expect, test, type Page } from "@playwright/test";

const quote = (id: string, price: number, currency = "USD") => ({
  id, name: id, assetClass: "stock", price, change: 0, changePct: 0, changeBasis: "previousClose", previousClose: price, open: price, high: price, low: price, volume: null,
  currency, unit: "share", marketState: "regular", asOf: new Date().toISOString(),
});

const TRADES = [
  // A lot that already passed the 3-year test.
  { id: "old", kind: "buy", symbol: "AAPL", date: "2020-01-10", quantity: 2, price: 3000, amount: 0, fee: 0, currency: "CZK", fxCzk: 1, createdAt: 1 },
  // A recent lot still inside the test, at a loss vs. the seeded quote.
  { id: "new", kind: "buy", symbol: "AAPL", date: "2025-06-01", quantity: 10, price: 5000, amount: 0, fee: 0, currency: "CZK", fxCzk: 1, createdAt: 2 },
  // A sell this year, small enough to stay under the 100,000 Kč limit.
  { id: "sell", kind: "sell", symbol: "AAPL", date: "2026-03-01", quantity: 4, price: 40000, amount: 0, fee: 0, currency: "CZK", fxCzk: 1, createdAt: 3 },
];

async function openWithTrades(page: Page) {
  await page.goto("/finance?tab=portfolio");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.evaluate((trades) => {
    localStorage.setItem("personal-os:finance:portfolio:v1", JSON.stringify({ state: { trades, positions: [], alerts: [], fxRates: {} }, version: 0 }));
  }, TRADES);
  await page.reload();
  await expect(page.getByTestId("tax-panel")).toBeVisible();
}

test.beforeEach(async ({ context }) => {
  await context.route("**/api/market/quotes?*", (route) => {
    const symbols = new URL(route.request().url()).searchParams.get("symbols")?.split(",") ?? [];
    route.fulfill({ json: { quotes: symbols.filter((s) => s === "AAPL").map((s) => quote(s, 4000, "CZK")), errors: [] } });
  });
  await context.route("**/api/market/history?*", (route) => route.fulfill({ json: { candles: [] } }));
  await context.route("**/api/market/macro*", (route) => route.fulfill({ json: { series: [] } }));
});

test("shows the time test, the 100k limit and closed lots for the tax year", async ({ page }) => {
  await openWithTrades(page);
  const panel = page.getByTestId("tax-panel");

  // What is left of the recent lot still counts down to the time test.
  const open = panel.getByTestId("tax-open-lots");
  await expect(open.getByRole("listitem")).toHaveCount(1);

  // 80,000 CZK of proceeds stays under the exemption limit.
  await expect(panel.getByRole("progressbar")).toBeVisible();
  await expect(panel.getByText("Under the 100,000 CZK annual exemption limit.")).toBeVisible();

  // The year closes the exempt lot first, then a taxable part of the new one.
  const closed = panel.getByTestId("tax-closed-lots");
  await expect(closed.getByRole("listitem")).toHaveCount(2);
  await expect(closed).toContainText("Tax-free");
  await expect(closed).toContainText("Taxable");
});

test("has no horizontal overflow at 320px and 1024px in every look", async ({ page }) => {
  await openWithTrades(page);
  for (const look of ["ink", "glass", "skeuo"]) {
    for (const width of [320, 1024]) {
      await page.evaluate((look) => localStorage.setItem("personal-os:theme", JSON.stringify({ theme: "light", look, accent: "blue", locale: "en" })), look);
      await page.setViewportSize({ width, height: 900 });
      await page.reload();
      await expect(page.getByTestId("tax-panel")).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${look} at ${width}px`).toBeLessThanOrEqual(0);
    }
  }
});
