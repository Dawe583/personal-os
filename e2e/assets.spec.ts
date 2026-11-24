import { expect, test, type Page } from "@playwright/test";
import { fillDate } from "./date";

const readAssets = (page: Page) => page.evaluate(() => new Promise<unknown>((resolve) => {
  const request = indexedDB.open("keyval-store");
  request.onsuccess = () => {
    const db = request.result;
    const tx = db.transaction("keyval", "readonly");
    const read = tx.objectStore("keyval").get("personal-os:assets:v1");
    read.onsuccess = () => resolve(read.result);
    tx.oncomplete = () => db.close();
  };
}));

const readWorkspace = (page: Page) => page.evaluate(() => new Promise<unknown>((resolve) => {
  const request = indexedDB.open("keyval-store");
  request.onsuccess = () => {
    const db = request.result;
    const tx = db.transaction("keyval", "readonly");
    const read = tx.objectStore("keyval").get("personal-os:budget:v1");
    read.onsuccess = () => resolve({ budget: read.result });
    tx.oncomplete = () => db.close();
  };
}));

test("assets module: seed, create, book a charge and depreciation persist", async ({ page }) => {
  await page.goto("/assets");
  await page.getByRole("button", { name: "Try sample data" }).click();
  await expect(page.getByRole("heading", { name: "Assets and equipment" })).toBeVisible();
  await expect(page.getByText("MacBook Pro 14\"")).toBeVisible();

  // Depreciation tab shows the straight-line schedule and the leased camera.
  await page.getByRole("radiogroup").getByText("Depreciation and leasing", { exact: true }).click();
  await expect(page.getByRole("columnheader", { name: "Book value" }).first()).toBeVisible();
  await expect(page.getByText("Sony A7 IV + lenses")).toBeVisible();

  // Payback tab shows the cost and the recovered share.
  await page.getByRole("radiogroup").getByText("Payback", { exact: true }).click();
  await expect(page.getByText("Total cost").first()).toBeVisible();
  await expect(page.getByText("Recovered").first()).toBeVisible();

  // Create a new asset through the modal.
  await page.getByRole("button", { name: "Add equipment" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill("Field monitor");
  await dialog.getByLabel("Purchase price", { exact: true }).fill("15000");
  await fillDate(dialog.getByLabel("Purchased", { exact: true }), new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10));
  await fillDate(dialog.getByLabel("Warranty until", { exact: true }), "2028-11-01");
  await dialog.getByRole("button", { name: "Add equipment" }).last().click();

  await page.getByRole("radiogroup").getByText("Equipment", { exact: true }).click();
  await expect(page.getByText("Field monitor")).toBeVisible();
  await expect.poll(async () => ((await readAssets(page)) as { name: string }[]).map((a) => a.name)).toContain("Field monitor");

  // Book today's purchase into the budget: the button flips to "Booked"
  // and the transaction carries the new asset's id.
  const assetId = ((await readAssets(page)) as { id: string; name: string }[]).find((a) => a.name === "Field monitor")!.id;
  await page.locator("section", { hasText: "Field monitor" }).getByRole("button", { name: /Book to budget/ }).click();
  await expect.poll(async () => {
    const workspace = (await readWorkspace(page)) as { budget?: { transactions?: { assetId?: string }[] } };
    return workspace.budget?.transactions?.some((t) => t.assetId === assetId);
  }).toBe(true);
});
