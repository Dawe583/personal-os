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

test("logs a manual entry, runs the timer and keeps both across an offline reload", async ({ page, context }) => {
  await openEmpty(page, "/time");
  await page.getByRole("button", { name: "Log time", exact: true }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Minutes" }).fill("45");
  await dialog.getByRole("textbox", { name: "Note" }).fill("Manual entry");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/Manual entry/)).toBeVisible();

  await page.getByRole("textbox", { name: "Note", exact: true }).fill("Timer note");
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.getByText("Running", { exact: true })).toBeVisible();
  await expect(page.getByText(/^\d{2}:\d{2}:\d{2}$/)).toBeVisible();
  await page.getByRole("button", { name: "Stop & save" }).click();
  await expect(page.getByText(/Timer note/)).toBeVisible();

  await waitForServiceWorker(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText(/Manual entry/)).toBeVisible();
  await expect(page.getByText(/Timer note/)).toBeVisible();
});

test("builds a timesheet from unbilled time and turns it into an invoice", async ({ page }) => {
  await openSample(page, "/time?tab=timesheets");
  await page.getByRole("combobox", { name: "Client" }).fill("Studio Nova s.r.o.");
  await page.getByRole("option", { name: "Studio Nova s.r.o.", exact: true }).click();
  await page.getByRole("button", { name: "Month" }).click();
  await page.getByRole("option").first().click();
  await page.keyboard.press("Escape");
  for (const box of await page.getByRole("checkbox").all()) {
    await box.click({ force: true });
  }
  await page.getByRole("button", { name: "Create timesheet" }).click();
  await expect(page.getByText("Timesheet created")).toBeVisible();
  const period = page.locator("section").filter({ hasText: "Draft" }).first();
  await period.getByRole("button", { name: "Create invoice" }).click();
  await expect(page).toHaveURL(/\/invoices/);
  await page.getByLabel("Search invoices").fill("Studio Nova website");
  const row = page.locator("[data-invoice-id]").first();
  await expect(row.getByText(/Studio Nova s\.r\.o\./)).toBeVisible();
  await expect(row.getByText(/CZK|Kč/)).toBeVisible();
  await page.goto("/time?tab=invoice");
  // Demo entries can span two months at a month boundary; invoice what is left.
  const again = page.getByRole("button", { name: "Invoice", exact: true });
  const empty = page.getByText("Nothing to invoice.");
  await expect(again.first().or(empty)).toBeVisible();
  if (await again.count()) {
    await again.first().click();
    await expect(page).toHaveURL(/\/invoices/);
    await page.goto("/time?tab=invoice");
  }
  await expect(page.getByText("Nothing to invoice.")).toBeVisible();
});

test("round-trips time entries through a backup export and restore", async ({ page, browser }) => {
  await openSample(page, "/time");
  await expect(page.getByText(/Copy tweaks/)).toBeVisible();
  await page.goto("/settings");
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON" }).click();
  const file = await pending;
  const text = await (await file.createReadStream()).toArray().then((chunks) => Buffer.concat(chunks).toString());
  const backup = JSON.parse(text);
  expect(backup.data.timeEntries).toHaveLength(6);
  expect(backup.data.timesheets).toHaveLength(1);

  const fresh = await (await browser.newContext()).newPage();
  await openEmpty(fresh, "/settings");
  await fresh.locator('input[type="file"]').setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: Buffer.from(text) });
  const dialog = fresh.getByRole("dialog", { name: "Restore from backup?" });
  await dialog.getByRole("button", { name: "Replace data" }).click();
  await expect(fresh.getByText("Workspace saved", { exact: true })).toBeVisible();
  await fresh.waitForLoadState("load");
  await fresh.waitForTimeout(500);
  await fresh.goto("/time");
  await expect(fresh.getByText(/Copy tweaks/)).toBeVisible();
  await fresh.goto("/time?tab=timesheets");
  await expect(fresh.getByText(/Studio Nova s\.r\.o\./).first()).toBeVisible();
});
