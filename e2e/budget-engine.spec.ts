import { expect, test, type Page } from "@playwright/test";
import recorded from "../src/lib/fixtures/fio-statement.json";

const TOKEN = "f".repeat(64);

async function connectFio(page: Page) {
  await page.clock.install({ time: new Date("2026-11-24T12:00:00") });
  await page.context().route("**/api/market/quotes?*", (route) => route.fulfill({ json: { quotes: [], errors: [] } }));
  const calls: unknown[] = [];
  await page.context().route("**/api/fio", async (route) => {
    calls.push(route.request().postDataJSON());
    await route.fulfill({ json: recorded });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.goto("/budget");
  for (const [name, limit] of [["Groceries", "3000"], ["Housing", "12000"]]) {
    await page.getByRole("button", { name: "New category" }).click();
    const dialog = page.getByRole("dialog", { name: "New category" });
    await dialog.getByLabel("Name").fill(name);
    await dialog.getByLabel("Monthly limit").fill(limit);
    await dialog.getByRole("button", { name: "Save" }).click();
  }
  const rules = page.getByTestId("budget-rules");
  await rules.getByLabel("Description contains…").fill("albert");
  await rules.getByLabel("Category").selectOption({ label: "Groceries" });
  await rules.getByRole("button", { name: "Add rule" }).click();

  await page.getByRole("button", { name: "Connect a bank account" }).click();
  const dialog = page.getByRole("dialog", { name: "Connect a bank account" });
  await dialog.getByLabel("Fio API token").fill(TOKEN);
  await dialog.getByRole("button", { name: "Save and download" }).click();
  await expect(page.getByText("12 new transactions from Fio")).toBeVisible();
  return calls;
}

test("downloads a recorded Fio statement into accounts, rules, envelopes, subscriptions and net worth", async ({ page }) => {
  const calls = await connectFio(page);
  expect(calls).toEqual([{ token: TOKEN, from: "2026-08-27", to: "2026-11-24" }]);
  await expect(page.getByTestId("bank-account")).toContainText("112,362.5");

  // The rule filed every Albert payment as it arrived.
  const rows = page.getByTestId("budget-transactions").getByRole("listitem");
  await expect(rows.filter({ hasText: "ALBERT" }).getByLabel("Category")).toHaveValue(/.+/);

  // Envelopes: 30 000 opening + 3 × 42 000 income, minus Albert, rent and Spotify not in an envelope.
  await page.getByRole("button", { name: "Fill to targets" }).click();
  const groceries = page.getByTestId("budget-categories").getByRole("listitem").filter({ hasText: "Groceries" });
  await expect(groceries.getByLabel("Assign to Groceries")).toHaveValue("3000");
  await expect(groceries.getByTestId("envelope-available")).toContainText("80");

  // Recurring payments are offered as subscriptions.
  const offers = page.getByTestId("recurring-offers");
  await expect(offers).toContainText("Spotify");
  await offers.getByRole("listitem").filter({ hasText: "Spotify" }).getByRole("button", { name: "Add" }).click();
  await expect(page.getByText("Spotify added to subscriptions")).toBeVisible();
  await expect(offers).not.toContainText("Spotify");
  await offers.getByRole("button", { name: /Not a subscription: Bytové/ }).click();
  await expect(offers).toHaveCount(0);

  // A second download right away respects Fio's 30-second limit and never duplicates.
  await page.getByRole("button", { name: "Download Fio from the bank" }).click();
  await expect(page.getByText(/one download every 30 seconds/)).toBeVisible();

  await page.waitForTimeout(400);
  await page.screenshot({ path: "screenshots-tmp/budget-engine-desktop.png", fullPage: true });

  // The token stays in this device's storage, outside the workspace that backups and sync carry.
  const stored = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("personal-os:fio-token")));
  expect(stored).toHaveLength(1);

  await page.reload();
  await expect(page.getByTestId("bank-account")).toContainText("112,362.5");
  await page.goto("/subscriptions");
  await expect(page.getByTestId("subs-list")).toContainText("Spotify");
  await page.goto("/finance?tab=networth");
  await expect(page.getByTestId("net-worth-total")).toContainText("112,363");
});

test("budget engine on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await connectFio(page);
  await expect(page.getByTestId("recurring-offers")).toBeVisible();
  await page.getByTestId("bank-accounts").evaluate((el) => el.scrollTo({ left: 0 }));
  await page.waitForTimeout(400);
  await page.screenshot({ path: "screenshots-tmp/budget-engine-mobile.png", fullPage: true });
});
