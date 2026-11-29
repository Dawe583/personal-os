import { expect, test } from "@playwright/test";

test("taxes module: compare regimes, obligations persist and legacy writes cannot erase them", async ({ page }) => {
  await page.goto("/taxes");
  await page.getByRole("button", { name: "Start empty" }).click();
  await expect(page.getByRole("heading", { name: "Taxes and contributions", exact: true })).toBeVisible();
  await expect(page.getByTestId("tax-metrics")).toBeVisible();
  await expect(page.getByTestId("tax-regime-flat_expenses")).toBeVisible();

  await page.getByRole("radiogroup", { name: "Regime" }).getByText("Flat-rate tax", { exact: true }).click();
  await expect.poll(() => page.evaluate(() => new Promise<boolean>((resolve) => {
    const request = indexedDB.open("keyval-store");
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("keyval", "readonly");
      const read = tx.objectStore("keyval").get("personal-os:taxYears:v1");
      read.onsuccess = () => resolve(read.result?.[0]?.regime === "flat_tax");
      tx.oncomplete = () => db.close();
    };
  }))).toBe(true);

  await page.getByRole("radiogroup", { name: "Taxes and contributions" }).getByText("Obligations", { exact: true }).click();
  await expect(page.getByTestId("tax-obligations").locator("li").first()).toBeVisible();
  await page.getByRole("button", { name: "Mark as filed" }).first().click();
  await expect(page.getByRole("button", { name: "Unmark" }).first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => new Promise<boolean>((resolve) => {
    const request = indexedDB.open("keyval-store");
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("keyval", "readonly");
      const read = tx.objectStore("keyval").get("personal-os:taxYears:v1");
      read.onsuccess = () => resolve(read.result?.[0]?.filedOn?.length > 0);
      tx.oncomplete = () => db.close();
    };
  }))).toBe(true);

  await page.getByRole("radiogroup", { name: "Taxes and contributions" }).getByText("Filing guide", { exact: true }).click();
  await page.getByRole("radiogroup", { name: "Taxes and contributions" }).getByText("Tax reserve", { exact: true }).click();
  await expect(page.getByText("Add paid invoices to estimate the reserve.")).toBeVisible();

  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open("keyval-store");
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("keyval", "readwrite");
      const store = tx.objectStore("keyval");
      const read = store.get("personal-os:v1");
      read.onsuccess = () => {
        const workspace = read.result;
        delete workspace.taxYears;
        workspace.stamp = "legacy-tax-write";
        store.put(workspace, "personal-os:v1");
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  }));
  await page.reload();
  await page.getByRole("radiogroup", { name: "Taxes and contributions" }).getByText("Obligations", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Unmark" }).first()).toBeVisible();
});

test("taxes module: 2027 rules appear in the year selector at the new amounts", async ({ page }) => {
  await page.goto("/taxes");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.getByRole("button", { name: "Tax year" }).click();
  await page.getByRole("option", { name: "2027" }).click();
  const flatTax = page.getByTestId("tax-regime-flat_tax");
  await expect(flatTax).toBeVisible();
  // Band 1 at the 2027 amount: 9 661 Kč × 12 months.
  await expect(flatTax).toContainText(/9.?661/);
});
