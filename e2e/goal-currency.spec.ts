import { expect, test } from "@playwright/test";
import { createBackup } from "../src/lib/backup";
import { DEFAULT_SETTINGS, emptyData } from "../src/lib/seed";
import type { AppData } from "../src/lib/types";

const quote = (id: string, price: number) => ({
  id, name: id, assetClass: "fx", price, change: 0, changePct: 0, changeBasis: "previousClose", previousClose: price, open: price, high: price, low: price, volume: null,
  currency: "CZK", unit: "pts", marketState: "regular", asOf: new Date().toISOString(),
});

test.beforeEach(async ({ context }) => {
  await context.route("**/api/market/quotes?*", (route) => {
    const prices: Record<string, number> = { "CZK=": 20, "EURCZK=": 25 };
    const symbols = new URL(route.request().url()).searchParams.get("symbols")?.split(",") ?? [];
    route.fulfill({ json: { quotes: symbols.filter((s) => prices[s]).map((s) => quote(s, prices[s])), errors: [] } });
  });
});

test("shows an account-linked goal in the budget currency", async ({ page }) => {
  const at = new Date().toISOString();
  const data: AppData = emptyData({ ...DEFAULT_SETTINGS, locale: "en" });
  data.budget = {
    ...data.budget,
    currency: "EUR",
    accounts: [{ id: "usd", name: "USD account", provider: "manual", currency: "USD", balance: 100, balanceOn: "2026-12-01", createdAt: at }],
    transactions: [],
  };
  data.goals = [
    { id: "g", title: "Reserve", target: 90, current: 0, unit: "EUR", due: "2026-12-10", color: "#000", milestones: [], source: { kind: "account", refId: "usd" }, createdAt: at },
    { id: "missing", title: "Missing reserve", target: 90, current: 90, unit: "EUR", due: "2026-12-10", color: "#000", milestones: [], source: { kind: "account", refId: "missing" }, createdAt: at },
  ];

  await page.goto("/settings");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.locator('input[type="file"]').setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(createBackup(data))) });
  await page.getByRole("dialog", { name: "Restore from backup?" }).getByRole("button", { name: "Replace data" }).click();
  await expect(page.getByText("Data imported", { exact: true })).toBeVisible();

  await page.goto("/habits");
  await expect(page.getByText("€80/€90")).toBeVisible();

  await page.goto("/");
  await expect(page.getByText("€80/€90")).toBeVisible();
  await expect(page.getByText("—/€90")).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Missing reserve" })).not.toHaveAttribute("aria-valuenow");
});
