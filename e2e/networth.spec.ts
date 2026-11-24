import { expect, test, type Page } from "@playwright/test";
import { createBackup, type FinanceBackup } from "../src/lib/backup";
import { DEFAULT_SETTINGS, emptyData } from "../src/lib/seed";
import type { AppData } from "../src/lib/types";

const quote = (id: string, price: number, currency = "USD") => ({
  id, name: id, assetClass: "stock", price, change: 0, changePct: 0, changeBasis: "previousClose", previousClose: price, open: price, high: price, low: price, volume: null,
  currency, unit: "share", marketState: "regular", asOf: new Date().toISOString(),
});
const PRICES: Record<string, number> = { AAPL: 200, "CZK=": 23, "EURCZK=": 25 };
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

// AAPL trades at $200, a dollar costs 23 CZK and a euro 25 CZK; history ends on today's price.
test.beforeEach(async ({ context }) => {
  await context.route("**/api/market/quotes?*", (route) => {
    const symbols = new URL(route.request().url()).searchParams.get("symbols")?.split(",") ?? [];
    route.fulfill({ json: { quotes: symbols.filter((s) => PRICES[s]).map((s) => quote(s, PRICES[s])), errors: [] } });
  });
  await context.route("**/api/market/history?*", (route) => {
    const symbol = new URL(route.request().url()).searchParams.get("symbol") ?? "";
    const now = Math.floor(Date.now() / 86_400_000) * 86_400;
    const candles = Array.from({ length: 40 }, (_, i) => ({ time: now - (39 - i) * 86_400, open: 1, high: 1, low: 1, close: (PRICES[symbol] ?? 1) * (0.9 + i / 390), volume: 0 }));
    route.fulfill({ json: { symbol, range: "1Y", interval: "1d", candles } });
  });
  await context.route("**/api/market/macro*", (route) => route.fulfill({ json: { series: [] } }));
});

function workspace() {
  const data: AppData = emptyData({ ...DEFAULT_SETTINGS, locale: "en" });
  const at = new Date().toISOString();
  data.budget = { ...data.budget, currency: "CZK", transactions: [
    { id: "t1", date: day(-30), amount: 50_000, description: "Salary", createdAt: at },
    { id: "t2", date: day(-10), amount: -5_000, description: "Rent", createdAt: at },
  ] };
  data.invoices = [{ id: "i1", number: "2025-001", client: "Studio", issued: day(-15), due: day(15), amount: 1_000, currency: "EUR", createdAt: at, updatedAt: at }];
  data.assets = [{
    id: "a1", name: "Camera", category: "camera", purchasedOn: day(-25), priceMinor: 6_000_000, currency: "CZK", docIds: [], jobShares: [], createdAt: at, updatedAt: at,
    financing: { type: "loan", instalmentMinor: 100_000, every: "monthly", firstOn: day(5), count: 12 },
  }] as AppData["assets"];
  const finance: FinanceBackup = {
    positions: [], alerts: [], customTickers: [],
    trades: [{ id: "b1", kind: "buy", symbol: "AAPL", date: day(-20), quantity: 10, price: 150, amount: 0, fee: 0, currency: "USD", fxCzk: 22, createdAt: 1 }],
  };
  return createBackup(data, new Date(), finance);
}

async function restore(page: Page, backup: unknown) {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.locator('input[type="file"]').setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) });
  await page.getByRole("dialog", { name: "Restore from backup?" }).getByRole("button", { name: "Replace data" }).click();
  await expect(page.getByText("Data imported", { exact: true })).toBeVisible();
}

test("shows an empty state until something has a value", async ({ page }) => {
  await page.goto("/finance?tab=networth");
  await page.getByRole("button", { name: "Start empty" }).click();
  await expect(page.getByRole("radio", { name: "Net worth" })).toBeChecked();
  await expect(page.getByText("Nothing to add up yet")).toBeVisible();
});

test("adds portfolio, Budget, assets and invoices into one chart that works offline", async ({ page, context }) => {
  await restore(page, workspace());
  await page.goto("/finance?tab=networth");
  // 10 × 200 × 23 + (50 000 − 5 000) + 60 000 + 1 000 × 25 − 12 × 1 000 = 164 000 CZK.
  await expect(page.getByTestId("net-worth-total")).toContainText("164,000");
  const parts = page.getByRole("list", { name: "What it is made of" });
  await expect(parts.getByRole("button", { name: /Portfolio/ })).toContainText("46,000");
  await expect(parts.getByRole("button", { name: /Budget balance/ })).toContainText("45,000");
  await expect(parts.getByRole("button", { name: /Assets/ })).toContainText("60,000");
  await expect(parts.getByRole("button", { name: /Unpaid invoices/ })).toContainText("25,000");
  await expect(parts.getByRole("button", { name: /Financing owed/ })).toContainText("12,000");
  await expect(page.getByTestId("net-worth-chart").locator(".recharts-area")).toHaveCount(5);

  // A part can be left out of the chart and brought back.
  const cash = parts.getByRole("button", { name: /Budget balance/ });
  await cash.click();
  await expect(cash).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("net-worth-chart").locator(".recharts-area")).toHaveCount(4);
  await cash.click();
  await expect(page.getByTestId("net-worth-chart").locator(".recharts-area")).toHaveCount(5);

  // Ranges switch without losing the total.
  await page.getByRole("radio", { name: "All" }).click();
  await expect(page.getByTestId("net-worth-total")).toContainText("164,000");

  // Sources link back to the modules the numbers come from.
  await expect(page.getByRole("link", { name: "Unpaid invoices" })).toHaveAttribute("href", "/invoices");

  await page.waitForFunction(async () => {
    await navigator.serviceWorker.ready;
    return !!navigator.serviceWorker.controller;
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId("net-worth-total")).toContainText("164,000");
  await expect(page.getByTestId("net-worth-chart").locator(".recharts-area")).toHaveCount(5);
});

test("fits a phone screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await restore(page, workspace());
  await page.goto("/finance?tab=networth");
  await expect(page.getByTestId("net-worth-total")).toContainText("164,000");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
