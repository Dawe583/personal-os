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

async function syntheticReceipt(page: Page, label: string): Promise<Buffer> {
  const dataUrl = await page.evaluate((label) => {
    const canvas = document.createElement("canvas");
    canvas.width = 480;
    canvas.height = 320;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "black";
    context.font = "bold 30px sans-serif";
    context.fillText("SYNTHETIC RECEIPT", 24, 64);
    context.font = "24px sans-serif";
    context.fillText(label, 24, 124);
    context.fillText("TOTAL 12.50 CZK", 24, 184);
    return canvas.toDataURL("image/png");
  }, label);
  return Buffer.from(dataUrl.split(",")[1], "base64");
}

async function storedAttachmentKeys(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("personal-os-attachments");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const request = database.transaction("attachments", "readonly").objectStore("attachments").getAllKeys();
    return await new Promise<string[]>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result.map(String));
      request.onerror = () => reject(request.error);
    });
  });
}

async function storedDomain<T>(page: Page, key: string): Promise<T> {
  return page.evaluate((key) => new Promise<T>((resolve, reject) => {
    const request = indexedDB.open("keyval-store");
    request.onsuccess = () => {
      const database = request.result;
      const get = database.transaction("keyval", "readonly").objectStore("keyval").get(key);
      get.onsuccess = () => { database.close(); resolve(get.result); };
      get.onerror = () => { database.close(); reject(get.error); };
    };
    request.onerror = () => reject(request.error);
  }), key);
}

async function setStoredDomain(page: Page, key: string, value: unknown): Promise<void> {
  await page.evaluate(({ key, value }) => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open("keyval-store");
    request.onsuccess = () => {
      const database = request.result;
      const transaction = database.transaction("keyval", "readwrite");
      transaction.objectStore("keyval").put(value, key);
      transaction.oncomplete = () => { database.close(); resolve(); };
      transaction.onerror = () => { database.close(); reject(transaction.error); };
      transaction.onabort = () => { database.close(); reject(transaction.error); };
    };
    request.onerror = () => reject(request.error);
  }), { key, value });
}

async function createExpenseWithReceipt(page: Page, vendor: string, label: string) {
  await page.getByRole("button", { name: "New expense" }).click();
  const dialog = page.getByTestId("expense-dialog");
  await dialog.getByRole("textbox", { name: "Vendor" }).fill(vendor);
  await dialog.getByRole("textbox", { name: /Total/ }).fill("12.50");
  await dialog.getByRole("button", { name: "Paid by" }).click();
  await page.getByRole("option", { name: "Card" }).click();
  await dialog.locator('input[type="file"]').setInputFiles({ name: `${label}.png`, mimeType: "image/png", buffer: await syntheticReceipt(page, label) });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(vendor, { exact: true })).toBeVisible();
  await expect.poll(() => storedDomain<unknown[]>(page, "personal-os:expenses:v1")).toHaveLength(1);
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

test("replacing an existing receipt cleans up the previous local attachment after save", async ({ page }) => {
  await openEmpty(page, "/expenses");
  await page.getByRole("button", { name: "New expense" }).click();
  let dialog = page.getByTestId("expense-dialog");
  await dialog.getByRole("textbox", { name: "Vendor" }).fill("Synthetic shop");
  await dialog.getByRole("textbox", { name: /Total/ }).fill("12.50");
  await dialog.getByRole("button", { name: "Paid by" }).click();
  await page.getByRole("option", { name: "Card" }).click();
  await dialog.locator('input[type="file"]').setInputFiles({ name: "first.png", mimeType: "image/png", buffer: await syntheticReceipt(page, "First receipt") });
  await expect(dialog.getByRole("button", { name: "first.webp" })).toBeVisible();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Synthetic shop", { exact: true })).toBeVisible();
  await expect.poll(() => storedAttachmentKeys(page)).toHaveLength(1);

  await page.getByTestId("expense-row").getByRole("button", { name: "Edit expense" }).click();
  dialog = page.getByTestId("expense-dialog");
  await dialog.locator('input[type="file"]').setInputFiles({ name: "temporary.png", mimeType: "image/png", buffer: await syntheticReceipt(page, "Temporary receipt") });
  await expect(dialog.getByRole("button", { name: "temporary.webp" })).toBeVisible();
  await dialog.locator('input[type="file"]').setInputFiles({ name: "replacement.png", mimeType: "image/png", buffer: await syntheticReceipt(page, "Replacement receipt") });
  await expect(dialog.getByRole("button", { name: "replacement.webp" })).toBeVisible();
  await expect.poll(() => storedAttachmentKeys(page)).toHaveLength(2);
  await dialog.getByRole("button", { name: "Save" }).click();

  await expect.poll(() => storedAttachmentKeys(page)).toHaveLength(1);
});

test("keeps a receipt attachment while another expense still references it", async ({ page }) => {
  await openEmpty(page, "/expenses");
  await createExpenseWithReceipt(page, "Synthetic first expense", "Shared receipt");
  const saved = await storedDomain<Array<{ id: string; date: string; createdAt: string; updatedAt: string; receipt?: { blobKey: string } }>>(page, "personal-os:expenses:v1");
  const originalKey = saved[0].receipt!.blobKey;
  const shared = { ...saved[0], id: "synthetic-shared-reference", vendor: "Synthetic second expense" };
  await setStoredDomain(page, "personal-os:expenses:v1", [...saved, shared]);
  await page.reload();
  await expect(page.getByText("Synthetic second expense", { exact: true })).toBeVisible();

  const first = page.getByTestId("expense-row").filter({ hasText: "Synthetic first expense" });
  await first.getByRole("button", { name: "Edit expense" }).click();
  const dialog = page.getByTestId("expense-dialog");
  await dialog.locator('input[type="file"]').setInputFiles({ name: "replacement.png", mimeType: "image/png", buffer: await syntheticReceipt(page, "Replacement receipt") });
  await dialog.getByRole("button", { name: "Save" }).click();

  await expect.poll(() => storedAttachmentKeys(page)).toContain(originalKey);
  await expect(page.getByTestId("expense-row").filter({ hasText: "Synthetic second expense" }).getByRole("button", { name: /Shared receipt\.webp/ })).toBeVisible();
});

test("preserves the original receipt when a replacement is canceled or cannot be saved", async ({ page }) => {
  await openEmpty(page, "/expenses");
  await createExpenseWithReceipt(page, "Synthetic locked expense", "Original receipt");
  const saved = await storedDomain<Array<{ date: string; receipt?: { blobKey: string } }>>(page, "personal-os:expenses:v1");
  const originalKey = saved[0].receipt!.blobKey;

  const edit = page.getByTestId("expense-row").getByRole("button", { name: "Edit expense" });
  await edit.click();
  let dialog = page.getByTestId("expense-dialog");
  await dialog.locator('input[type="file"]').setInputFiles({ name: "canceled.png", mimeType: "image/png", buffer: await syntheticReceipt(page, "Canceled replacement") });
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect.poll(() => storedAttachmentKeys(page)).toEqual([originalKey]);

  const stamp = new Date().toISOString();
  await setStoredDomain(page, "personal-os:paperwork:v1", [{ kind: "lock", id: "synthetic-lock", from: saved[0].date, to: saved[0].date, label: "Synthetic lock", lockedAt: stamp, updatedAt: stamp }]);
  await page.reload();
  await page.getByTestId("expense-row").getByRole("button", { name: "Edit expense" }).click();
  dialog = page.getByTestId("expense-dialog");
  await dialog.locator('input[type="file"]').setInputFiles({ name: "blocked.png", mimeType: "image/png", buffer: await syntheticReceipt(page, "Blocked replacement") });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeVisible();
  await expect.poll(() => storedAttachmentKeys(page)).toHaveLength(2);
  await dialog.getByRole("button", { name: "Cancel" }).click();

  await expect.poll(() => storedAttachmentKeys(page)).toEqual([originalKey]);
});

test("removing a newly attached receipt before save leaves no orphaned blob", async ({ page }) => {
  await openEmpty(page, "/expenses");
  await page.getByRole("button", { name: "New expense" }).click();
  const dialog = page.getByTestId("expense-dialog");
  await dialog.getByRole("textbox", { name: "Vendor" }).fill("Synthetic shop");
  await dialog.getByRole("textbox", { name: /Total/ }).fill("12.50");
  await dialog.getByRole("button", { name: "Paid by" }).click();
  await page.getByRole("option", { name: "Card" }).click();
  await dialog.locator('input[type="file"]').setInputFiles({ name: "removed.png", mimeType: "image/png", buffer: await syntheticReceipt(page, "Removed receipt") });
  await expect(dialog.getByRole("button", { name: "removed.webp" })).toBeVisible();
  await dialog.getByRole("button", { name: "Remove", exact: true }).click();
  await dialog.getByRole("button", { name: "Save" }).click();

  await expect(page.getByText("Synthetic shop", { exact: true })).toBeVisible();
  await expect.poll(() => storedAttachmentKeys(page)).toHaveLength(0);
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
  await expect(fresh.locator("#workspace-data").getByRole("status").filter({ hasText: "Workspace saved" })).toBeVisible();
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

test("reviews receipt text locally and saves only explicitly confirmed, edited fields", async ({ page, context }) => {
  let assistantRequests = 0;
  await context.route("**/api/assistant", async (route) => {
    assistantRequests++;
    await route.abort();
  });
  await openEmpty(page, "/expenses");
  await page.getByRole("button", { name: "New expense" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Review receipt text" }).click();
  const source = dialog.getByRole("textbox", { name: "Receipt text" });
  await source.fill("Fictional Vendor\nTOTAL 12.50 EUR\nVAT 2.50 EUR\nRaw scanned text marker");
  const total = dialog.getByRole("textbox", { name: /^Total/ });
  await expect(total).toHaveValue("");
  await expect(dialog.getByTestId("receipt-suggestions")).toContainText("12.50");
  await dialog.getByRole("button", { name: "Apply suggestions" }).click();
  await expect(total).toHaveValue("12.5");
  await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();

  await total.fill("13.20");
  await dialog.getByRole("button", { name: "Paid by" }).click();
  await page.getByRole("option", { name: "Card" }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Fictional Vendor")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Fictional Vendor")).toBeVisible();
  await expect(page.getByText(/€13\.20/).first()).toBeVisible();
  await expect(page.getByText("Raw scanned text marker")).toHaveCount(0);
  expect(assistantRequests).toBe(0);
});

function fixtureReceiptPdf() {
  const commands = "BT /F1 14 Tf 40 400 Td (Synthetic PDF Vendor) Tj 0 -18 Td (TOTAL 8.50 EUR) Tj ET\n";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 500] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(commands)} >>\nstream\n${commands}endstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, i) => {
    const offset = Buffer.byteLength(pdf);
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const start = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return Buffer.from(pdf);
}

test("shows text read from a synthetic receipt PDF in the editable local review", async ({ page }) => {
  await openEmpty(page, "/expenses");
  await page.getByTestId("receipt-capture").setInputFiles({
    name: "synthetic.pdf",
    mimeType: "application/pdf",
    buffer: fixtureReceiptPdf(),
  });
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("textbox", { name: "Vendor" })).toHaveValue("Synthetic PDF Vendor");
  await expect(dialog.getByRole("textbox", { name: /^Total/ })).toHaveValue("8.5");
  await dialog.getByRole("button", { name: "Review receipt text" }).click();
  await expect(dialog.getByRole("textbox", { name: "Receipt text" })).toHaveValue(/TOTAL 8\.50 EUR/);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByText("Synthetic PDF Vendor")).toHaveCount(0);
});
