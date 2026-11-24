import { expect, test, type Page } from "@playwright/test";
import { createBackup, type FinanceBackup } from "../src/lib/backup";
import { DEFAULT_SETTINGS, emptyData } from "../src/lib/seed";

const quote = (id: string, price: number, currency = "USD") => ({
  id, name: id, assetClass: "stock", price, change: 0, changePct: 0, changeBasis: "previousClose", previousClose: price, open: price, high: price, low: price, volume: null,
  currency, unit: "share", marketState: "regular", asOf: new Date().toISOString(),
});
const PRICES: Record<string, number> = { AAPL: 200, "CZK=": 23, "EURCZK=": 25, SPX: 6000 };

// Market data is stubbed: AAPL trades at $200 and a dollar costs 23 CZK.
test.beforeEach(async ({ context }) => {
  await context.route("**/api/market/quotes?*", (route) => {
    const symbols = new URL(route.request().url()).searchParams.get("symbols")?.split(",") ?? [];
    route.fulfill({ json: { quotes: symbols.filter((s) => PRICES[s]).map((s) => quote(s, PRICES[s])), errors: [] } });
  });
  await context.route("**/api/market/history?*", (route) => {
    const symbol = new URL(route.request().url()).searchParams.get("symbol") ?? "";
    const now = Math.floor(Date.now() / 86_400_000) * 86_400;
    const candles = Array.from({ length: 30 }, (_, i) => ({ time: now - (29 - i) * 86_400, open: 1, high: 1, low: 1, close: (PRICES[symbol] ?? 1) * (0.9 + i / 290), volume: 0 }));
    route.fulfill({ json: { symbol, range: "1Y", interval: "1d", candles } });
  });
  await context.route("**/api/market/macro*", (route) => route.fulfill({ json: { series: [] } }));
});

async function openPortfolio(page: Page) {
  await page.goto("/finance?tab=portfolio");
  await page.getByRole("button", { name: "Start empty" }).click();
  await expect(page.getByRole("radio", { name: "Portfolio" })).toBeChecked();
}

async function record(page: Page, kind: "Buy" | "Sell" | "Dividend", fields: Record<string, string>) {
  await page.getByRole("button", { name: "Record a trade" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: kind }).click();
  await dialog.getByLabel("Instrument").selectOption("AAPL");
  for (const [label, value] of Object.entries(fields)) await dialog.getByLabel(label, { exact: true }).fill(value);
  await dialog.getByRole("button", { name: "Save" }).click();
  return dialog;
}

test("records buys, a sale and a dividend and shows the CZK return", async ({ page, context }) => {
  await openPortfolio(page);
  await expect(page.getByText("No trades yet")).toBeVisible();

  await record(page, "Buy", { Quantity: "10", "Price per unit": "150", Fee: "0", "CZK per 1 USD": "22" });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const ledger = page.getByRole("list", { name: "Trade ledger" });
  await expect(ledger.getByRole("listitem")).toHaveCount(1);

  // Selling more than is held is refused with the held amount.
  const dialog = await record(page, "Sell", { Quantity: "11", "Price per unit": "200", Fee: "0", "CZK per 1 USD": "23" });
  await expect(dialog.getByText("You held only 10 units on that day, so you can't sell that many.")).toBeVisible();
  await dialog.getByLabel("Quantity", { exact: true }).fill("4");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await record(page, "Dividend", { "Gross dividend": "5", "Tax withheld": "0.75", "CZK per 1 USD": "23" });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(ledger.getByRole("listitem")).toHaveCount(3);

  // 6 × 200 × 23 = 27 600 CZK held; invested 33 000, realized (200×23 − 150×22) × 4 = 5 200; dividend 4.25 × 23 = 97.75.
  await expect(page.getByTestId("portfolio-value")).toContainText("27,600");
  const holdings = page.getByRole("list", { name: "Holdings" });
  await expect(holdings).toContainText("Apple");
  await expect(holdings).toContainText("6 × 150");
  await expect(page.getByText("Realized gain", { exact: true }).locator("..")).toContainText("+Kč 5,200");
  await expect(page.getByText("Dividends", { exact: true }).first().locator("..")).toContainText("Kč 97.75");

  // Filters narrow the ledger.
  await page.getByRole("radiogroup", { name: "Filter entries" }).first().getByRole("radio", { name: "Dividend" }).click();
  await expect(ledger.getByRole("listitem")).toHaveCount(1);

  // Deleting the buy would leave the sale selling units never bought.
  await page.getByRole("radiogroup", { name: "Filter entries" }).first().getByRole("radio", { name: "Buy" }).click();
  await ledger.getByRole("button", { name: "Delete Apple entry" }).click();
  await expect(page.getByText("Can't delete: a later sale would sell units never bought.")).toBeVisible();

  // The ledger, its rates and the price history survive an offline reload.
  await page.waitForFunction(async () => {
    await navigator.serviceWorker.ready;
    return !!navigator.serviceWorker.controller;
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("list", { name: "Trade ledger" }).getByRole("listitem")).toHaveCount(3);
  await expect(page.getByTestId("portfolio-value")).toContainText("27,600");
});

test("exports the ledger in a backup and restores it on a fresh device", async ({ page }) => {
  await openPortfolio(page);
  await record(page, "Buy", { Quantity: "3", "Price per unit": "100", Fee: "1", "CZK per 1 USD": "24" });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto("/settings");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON" }).click();
  const file = await (await download).path();
  const json = JSON.parse(await (await import("node:fs/promises")).readFile(file, "utf8"));
  expect(json.version).toBe(27);
  expect(json.finance.trades).toHaveLength(1);
  expect(json.finance.trades[0]).toMatchObject({ kind: "buy", symbol: "AAPL", quantity: 3, price: 100, fee: 1, currency: "USD", fxCzk: 24 });

  // Remove the entry, then bring it back from the file.
  await page.goto("/finance?tab=portfolio");
  await page.getByRole("list", { name: "Trade ledger" }).getByRole("button", { name: "Delete Apple entry" }).click();
  await expect(page.getByText("No trades yet")).toBeVisible();
  await page.goto("/settings");
  await page.locator('input[type="file"]').setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(json)) });
  const restore = page.getByRole("dialog", { name: "Restore from backup?" });
  await expect(restore.getByRole("row", { name: /Finance: trades/ })).toContainText("1");
  await restore.getByRole("button", { name: "Replace data" }).click();
  await expect(page.getByText("Workspace saved", { exact: true })).toBeVisible();
  await page.goto("/finance?tab=portfolio");
  await expect(page.getByRole("list", { name: "Trade ledger" }).getByRole("listitem")).toHaveCount(1, { timeout: 15_000 });
});

test("turns positions from an older backup into opening buys", async ({ page }) => {
  const finance: FinanceBackup = { positions: [{ id: "p1", symbol: "AAPL", quantity: 2, avgCost: 120 }], alerts: [], customTickers: [] };
  const backup = { ...createBackup({ ...emptyData({ ...DEFAULT_SETTINGS, locale: "en" }), notes: [] }, new Date(), finance), version: 26 };
  await page.goto("/settings");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.locator('input[type="file"]').setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) });
  await page.getByRole("dialog", { name: "Restore from backup?" }).getByRole("button", { name: "Replace data" }).click();
  await expect(page.getByText("Workspace saved", { exact: true })).toBeVisible();
  await page.goto("/finance?tab=portfolio");
  const ledger = page.getByRole("list", { name: "Trade ledger" });
  await expect(ledger.getByRole("listitem")).toHaveCount(1, { timeout: 15_000 });
  await expect(ledger).toContainText("2 × 120.00 USD");
});
