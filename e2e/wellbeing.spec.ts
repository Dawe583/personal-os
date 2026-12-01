import { expect, test, type Page } from "@playwright/test";
import { freezeDate } from "./fixed-date";

const TODAY = "2026-11-24";

async function settled(page: Page, id: string) {
  await page.waitForFunction((id) => {
    for (let el = document.querySelector(`[data-testid="${id}"]`); el; el = el.parentElement) if (getComputedStyle(el).opacity !== "1") return false;
    return true;
  }, id);
}

/** Sample data plus a saved cashflow balance, 25 straight working days and a client whose rate has not moved since last year. */
async function setup(page: Page) {
  await freezeDate(page, new Date(`${TODAY}T18:00:00Z`));
  await page.goto("/cashflow");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.getByRole("textbox", { name: /Available balance/ }).fill("3000");
  await page.getByRole("textbox", { name: /Minimum reserve/ }).fill("1000");
  await page.getByRole("button", { name: "Save plan", exact: true }).click();
  await expect(page.getByTestId("cashflow-metrics")).toContainText("No breach");
  await expect.poll(() => page.evaluate(() => new Promise<boolean>((resolve) => {
    const request = indexedDB.open("keyval-store");
    request.onsuccess = () => {
      const read = request.result.transaction("keyval", "readonly").objectStore("keyval").get("personal-os:cashflow:v1");
      read.onsuccess = () => { resolve(read.result?.[0]?.balanceMinor === 300_000); request.result.close(); };
    };
  }))).toBe(true);
  await page.evaluate((today) => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open("keyval-store");
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("keyval", "readwrite");
      const store = tx.objectStore("keyval");
      const read = store.get("personal-os:timeEntries:v1");
      read.onsuccess = () => {
        const entry = (date: string, i: number) => ({ id: `vlna-${i}`, clientId: "Atelier Vlna", date, minutes: 180, billable: true, rateMinorPerHour: 90_000, currency: "CZK", createdAt: `${date}T09:00:00.000Z`, updatedAt: `${date}T09:00:00.000Z` });
        const days = Array.from({ length: 25 }, (_, i) => new Date(Date.parse(`${today}T12:00:00Z`) - (i + 1) * 86_400_000).toISOString().slice(0, 10));
        store.put([...(read.result ?? []), entry("2025-09-01", 99), ...days.map(entry)], "personal-os:timeEntries:v1");
        const meta = store.get("personal-os:v1");
        meta.onsuccess = () => store.put({ ...meta.result, stamp: "wellbeing-fixture" }, "personal-os:v1");
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  }), TODAY);
  await page.reload();
}

test("surfaces runway, rest and rate review on Today, Reviews and Client 360", async ({ page }) => {
  // Three populated workspaces and their chart captures can exceed 30s on CI.
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await setup(page);
  await page.goto("/");
  const card = page.getByTestId("wellbeing");
  await expect(card.getByTestId("wellbeing-runway")).toContainText(/\d mo/);
  await expect(card.getByTestId("wellbeing-runway")).toContainText("a month in fixed costs");
  await expect(card.getByTestId("wellbeing-rest")).toContainText("26 d");
  await expect(card.getByTestId("wellbeing-rest")).toContainText("Maybe block a day off soon?");
  await expect(card.getByTestId("wellbeing-rate")).toContainText("Atelier Vlna: same");
  await card.scrollIntoViewIfNeeded();
  await settled(page, "wellbeing");
  await card.screenshot({ path: "test-results/wellbeing-today-desktop.png" });

  await page.goto("/reviews");
  await expect(page.getByTestId("wellbeing-days-off")).toContainText(/of \d+ days without tracked work/);
  await page.getByTestId("wellbeing").scrollIntoViewIfNeeded();
  await settled(page, "wellbeing");
  await page.getByTestId("wellbeing").screenshot({ path: "test-results/wellbeing-reviews-desktop.png" });

  await page.goto("/");
  await page.getByTestId("wellbeing-rate").click();
  await expect(page).toHaveURL(/\/clients\?c=Atelier%20Vlna/);
  const rate = page.getByTestId("client-rate");
  await expect(rate).toContainText("/h");
  await expect(rate).toContainText("100 % of your");
  await expect(page.getByTestId("client-rate-review")).toContainText("Same rate since");
  await settled(page, "client-rate");
  await page.screenshot({ path: "test-results/wellbeing-client-desktop.png" });
});

test("fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  await page.goto("/");
  const card = page.getByTestId("wellbeing");
  await expect(card.getByTestId("wellbeing-rest")).toContainText("26 d");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await card.scrollIntoViewIfNeeded();
  await settled(page, "wellbeing");
  await card.screenshot({ path: "test-results/wellbeing-today-mobile.png" });
  await page.goto("/clients?c=Atelier%20Vlna");
  await expect(page.getByTestId("client-rate")).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByTestId("client-rate").scrollIntoViewIfNeeded();
  await settled(page, "client-rate");
  await page.getByTestId("client-rate").screenshot({ path: "test-results/wellbeing-client-mobile.png" });
});
