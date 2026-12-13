import { expect, test, type Page } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";

async function attachReceipt(page: Page) {
  await page.goto("/expenses");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.getByRole("button", { name: "New expense" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Vendor" }).fill("Fixture Stationery");
  await dialog.getByRole("textbox", { name: /Total/ }).fill("72");
  await dialog.getByRole("button", { name: "Paid by" }).click();
  await page.getByRole("option", { name: "Card" }).click();
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "paper.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n% synthetic receipt\n%%EOF"),
  });
  await expect(dialog.getByRole("button", { name: "paper.pdf" })).toBeVisible();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Fixture Stationery")).toBeVisible();
}

async function accountant(page: Page) {
  await page.goto("/records");
  await page.getByRole("radiogroup", { name: "Official records" }).getByText("For accountant", { exact: true }).click();
  return page.getByTestId("records-accountant");
}

async function download(page: Page, name: string) {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name, exact: true }).click();
  const file = await pending;
  return Buffer.concat(await (await file.createReadStream()).toArray());
}

async function receiptFiles(page: Page) {
  const zip = unzipSync(await download(page, "Download packet (ZIP)"));
  const csv = Object.keys(zip).find((name) => name.startsWith("csv/expenses-"))!;
  expect(strFromU8(zip[csv])).toContain("Fixture Stationery");
  return Object.keys(zip).filter((name) => name.startsWith("receipts/"));
}

test("a restored receipt reference cannot silently lock an incomplete accountant packet", async ({ page, browser }) => {
  await attachReceipt(page);
  await page.goto("/settings");
  const backup = await download(page, "Export JSON");
  const source = await accountant(page);
  expect(await receiptFiles(page)).toEqual([expect.stringMatching(/-paper\.pdf$/)]);
  await expect(source.getByTestId("acct-locked")).toBeVisible();

  const fresh = await browser.newContext({ locale: "en-US", viewport: { width: 390, height: 844 } });
  try {
    const restored = await fresh.newPage();
    await restored.goto("/settings");
    await restored.getByRole("button", { name: "Start empty" }).click();
    await restored.locator('input[type="file"]').setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: backup });
    await restored.getByRole("dialog", { name: "Restore from backup?" }).getByRole("button", { name: "Replace data" }).click();
    await expect(restored.locator("#workspace-data").getByRole("status").filter({ hasText: "Workspace saved" })).toBeVisible();
    const section = await accountant(restored);
    await expect(section.getByText("pohoda-", { exact: false })).toBeVisible();
    await expect.soft(section.getByText("Attached receipts unavailable on this device: 1.", { exact: false })).toBeVisible();
    await expect.soft(section.getByText(/receipts\//)).toHaveCount(0);
    expect(await receiptFiles(restored)).toEqual([]);
    await expect(section.getByTestId("acct-locked")).toHaveCount(0);
    await expect(section.getByRole("checkbox", { name: "Lock this period after download" })).toBeDisabled();
    await expect(section.getByRole("button", { name: /^Lock Q/ })).toBeEnabled();
  } finally {
    await fresh.close();
  }
});

test("rechecks the actual receipt bytes at export and preserves an existing manual lock", async ({ page }) => {
  await attachReceipt(page);
  const section = await accountant(page);
  await section.getByRole("button", { name: /^Lock Q/ }).click();
  await expect(section.getByTestId("acct-locked")).toBeVisible();
  await expect(section.getByText(/receipts\//)).toBeVisible();
  // Only the isolated test profile is touched: simulate storage cleared after the preview loaded.
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open("personal-os-attachments");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("attachments", "readwrite");
      tx.objectStore("attachments").clear();
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  }));
  expect(await receiptFiles(page)).toEqual([]);
  await expect(section.getByTestId("acct-locked")).toBeVisible();
  await expect(section.getByText(/Sent to accountant/)).toHaveCount(0);
  await expect(section.getByText("Attached receipts unavailable on this device: 1.", { exact: false })).toBeVisible();
  await expect(section.getByText(/receipts\//)).toHaveCount(0);
});
