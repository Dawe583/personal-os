import { expect, test, type Page } from "@playwright/test";

async function openEmpty(page: Page, path: string) {
  await page.goto(path);
  await page.getByRole("button", { name: "Start empty" }).click();
}

async function openSample(page: Page, path: string) {
  await page.goto(path);
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
}

async function waitForServiceWorker(page: Page) {
  await page.waitForFunction(async () => {
    await navigator.serviceWorker.ready;
    return !!navigator.serviceWorker.controller;
  });
}

test("adds an expense, books it to budget and keeps it across an offline reload", async ({ page, context }) => {
  await openEmpty(page, "/expenses");
  await page.getByRole("button", { name: "New expense" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Vendor" }).fill("Test Vendor");
  await dialog.getByRole("textbox", { name: /Total/ }).fill("123,45");
  await dialog.getByRole("button", { name: "Paid by" }).click();
  await page.getByRole("option", { name: "Card" }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Test Vendor")).toBeVisible();

  await page.getByRole("button", { name: "Book to budget" }).click();
  await expect(page.getByText("In budget")).toBeVisible();
  await page.goto("/budget");
  await expect(page.getByText(/Test Vendor/)).toBeVisible();

  await page.goto("/expenses");
  await waitForServiceWorker(page);
  // Re-visit under the active service worker so the route is cached for offline.
  await page.goto("/expenses");
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText("Test Vendor")).toBeVisible();
});

test("shows sample expenses with totals and the quarter packet card", async ({ page }) => {
  await openSample(page, "/expenses");
  await expect(page.getByText("Adobe")).toBeVisible();
  await expect(page.getByText("Vodafone")).toBeVisible();
  await expect(page.getByTestId("quarter-card")).toBeVisible();
});

test("expenses survive a backup export and restore", async ({ page, browser }) => {
  await openSample(page, "/expenses");
  await expect(page.getByText("Adobe")).toBeVisible();

  await page.goto("/settings");
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON" }).click();
  const file = await pending;
  const text = await (await file.createReadStream()).toArray().then((chunks) => Buffer.concat(chunks).toString());
  expect(JSON.parse(text).data.expenses.length).toBeGreaterThan(0);

  const fresh = await (await browser.newContext()).newPage();
  await openEmpty(fresh, "/settings");
  await fresh.locator('input[type="file"]').setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: Buffer.from(text) });
  const dialog = fresh.getByRole("dialog", { name: "Restore from backup?" });
  await dialog.getByRole("button", { name: "Replace data" }).click();
  await expect(fresh.getByText("Workspace saved", { exact: true })).toBeVisible();
  await fresh.waitForTimeout(500);
  await fresh.goto("/expenses");
  await expect(fresh.getByText("Adobe")).toBeVisible();
});

test("spend breakdown chips filter the list by category", async ({ page }) => {
  await openSample(page, "/expenses");
  const breakdown = page.getByTestId("expense-breakdown");
  const equipment = breakdown.getByRole("button", { name: /Equipment/ });
  await equipment.click();
  await expect(equipment).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("expense-row")).toHaveCount(1);
  await expect(page.getByTestId("expense-row")).toContainText("IKEA");
  await equipment.click();
  await expect(equipment).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("expense-row")).not.toHaveCount(1);
});
