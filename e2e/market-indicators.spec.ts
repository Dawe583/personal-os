import { expect, test } from "@playwright/test";

// Market data is stubbed: every symbol trades with a gently rising daily series.
test.beforeEach(async ({ context }) => {
  await context.route("**/api/market/quotes?*", (route) => {
    const url = new URL(route.request().url());
    const symbols = url.searchParams.get("symbols")?.split(",") ?? [];
    const spark = url.searchParams.get("spark") !== "0";
    const now = Math.floor(Date.now() / 86_400_000) * 86_400;
    route.fulfill({
      json: {
        quotes: symbols.map((id, i) => ({
          id, name: id, assetClass: "stock", price: 100 + i, change: 1, changePct: i % 3 === 0 ? -0.5 : 1.2,
          changeBasis: "previousClose", previousClose: 99 + i, open: 99 + i, high: 101 + i, low: 98 + i,
          volume: null, currency: "USD", unit: "share", marketState: "regular",
          asOf: new Date().toISOString(), stale: false, source: { provider: "stub", label: "Stub", venue: "Test" },
          spark: spark ? Array.from({ length: 20 }, (_, j) => 90 + j + i) : undefined,
        })),
        errors: [],
      },
    });
  });
  await context.route("**/api/market/history?*", (route) => {
    const url = new URL(route.request().url());
    const symbol = url.searchParams.get("symbol") ?? "";
    const range = url.searchParams.get("range") ?? "3M";
    const now = Math.floor(Date.now() / 86_400_000) * 86_400;
    const candles = Array.from({ length: 260 }, (_, i) => ({
      time: now - (259 - i) * 86_400, open: 90 + i, high: 92 + i, low: 89 + i, close: 91 + i, volume: 1_000,
    }));
    route.fulfill({ json: { id: symbol, range, interval: "1d", candles, visibleFrom: candles[0].time, hasVolume: true, truncated: false, currency: "USD", unit: "share", source: { provider: "stub", label: "Stub", venue: "Test" }, asOf: new Date().toISOString(), stale: false, ageSeconds: 0 } });
  });
  await context.route("**/api/market/macro*", (route) => route.fulfill({ json: { series: [] } }));
});

test("shows indicator readouts and the market overview panel", async ({ page }) => {
  await page.goto("/finance");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.getByRole("radio", { name: "Markets" }).click();

  // Indicator readouts list the expanded moving-average sets.
  await expect(page.getByText("EMA 12 / 26 / 20 / 50 / 200")).toBeVisible();
  await expect(page.getByText("SMA 20 / 50 / 200")).toBeVisible();

  const overview = page.getByRole("region", { name: "Market overview" }).or(page.locator("section", { has: page.getByText("Market overview") }));
  await expect(page.getByText("Market overview")).toBeVisible();
  await expect(overview.getByText(/Max drawdown|Volatility/).first()).toBeVisible();
});
