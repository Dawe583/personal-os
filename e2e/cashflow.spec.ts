import { expect, test, type Page } from "@playwright/test";

async function tab(page: Page, name: string) {
  await page.getByRole("radiogroup", { name: "Cashflow view" }).getByText(name, { exact: true }).click();
}

test("saves a currency plan, compares isolated scenarios, and survives legacy writes", async ({ page }) => {
  await page.goto("/cashflow");
  await page.getByRole("button", { name: "Start empty" }).click();
  await expect(page.getByRole("heading", { name: "Cashflow & forecast", exact: true })).toBeVisible();
  await page.getByLabel("Available balance (CZK)").fill("120000");
  await page.getByLabel("Minimum reserve (CZK)").fill("30000");
  await page.getByRole("button", { name: "Save plan", exact: true }).click();
  await expect(page.getByTestId("cashflow-metrics")).toContainText("120,000");
  await page.getByRole("radiogroup", { name: "Horizon" }).getByText("12 mo", { exact: true }).click();
  await expect(page.getByRole("table", { name: "Monthly outlook" }).locator("tbody tr")).toHaveCount(12);
  await tab(page, "Runway");
  await expect(page.getByText("How long will your reserve last?", { exact: true })).toBeVisible();
  await tab(page, "Scenarios");
  await expect(page.getByText("Add a job or inquiry to compare scenarios.")).toBeVisible();
  await expect.poll(() => page.evaluate(() => new Promise<boolean>((resolve) => {
    const request = indexedDB.open("keyval-store");
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("keyval", "readonly");
      const read = tx.objectStore("keyval").get("personal-os:cashflow:v1");
      read.onsuccess = () => resolve(read.result?.[0]?.months === 12);
      tx.oncomplete = () => db.close();
    };
  }))).toBe(true);
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open("keyval-store");
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("keyval", "readwrite");
      const store = tx.objectStore("keyval");
      const read = store.get("personal-os:v1");
      read.onsuccess = () => {
        const workspace = read.result;
        delete workspace.cashflow;
        workspace.stamp = "legacy-cashflow-write";
        store.put(workspace, "personal-os:v1");
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  }));
  await page.reload();
  await expect(page.getByLabel("Available balance (CZK)")).toHaveValue("120000");
  await expect(page.getByRole("table").locator("tbody tr")).toHaveCount(12);
});

test("supports a phone viewport and daily reserve warning", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/cashflow");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.getByLabel("Available balance (CZK)").fill("500");
  await page.getByLabel("Minimum reserve (CZK)").fill("1000");
  await page.getByRole("button", { name: "Save plan", exact: true }).click();
  await expect(page.getByTestId("cashflow-metrics")).toContainText("500");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await tab(page, "Scenarios");
  await expect(page.getByRole("button", { name: "Reset scenario" })).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("link", { name: /Cashflow \(CZK\): below reserve today/ })).toBeVisible();
});
