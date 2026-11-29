import { expect, test, type Page } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";

const readPaperwork = (page: Page) => page.evaluate(() => new Promise<{ kind: string; label?: string; exportedAt?: string }[]>((resolve) => {
  const request = indexedDB.open("keyval-store");
  request.onsuccess = () => {
    const db = request.result;
    const tx = db.transaction("keyval", "readonly");
    const read = tx.objectStore("keyval").get("personal-os:paperwork:v1");
    read.onsuccess = () => resolve(read.result ?? []);
    tx.oncomplete = () => db.close();
  };
}));

test("accountant packet: downloads one ZIP, locks the period and unlocks only after confirmation", async ({ page }) => {
  await page.goto("/expenses");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.getByRole("button", { name: "New expense" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Vendor" }).fill("Alza");
  await dialog.getByRole("textbox", { name: /Total/ }).fill("1210");
  await dialog.getByRole("button", { name: "Paid by" }).click();
  await page.getByRole("option", { name: "Card" }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Alza")).toBeVisible();
  await page.getByRole("button", { name: "Book to budget" }).click();
  await expect(page.getByText("In budget")).toBeVisible();

  await page.goto("/records");
  await page.getByRole("radiogroup", { name: "Official records" }).getByText("For accountant", { exact: true }).click();
  const section = page.getByTestId("records-accountant");
  await expect(section.getByText("pohoda-", { exact: false })).toBeVisible();

  const pending = page.waitForEvent("download");
  await section.getByRole("button", { name: "Download packet (ZIP)" }).click();
  const file = await pending;
  expect(file.suggestedFilename()).toMatch(/^ucetni-balicek-\d{4}-Q[1-4]\.zip$/);
  const zip = unzipSync(new Uint8Array(Buffer.concat(await (await file.createReadStream()).toArray())));
  const names = Object.keys(zip);
  const pohoda = names.find((n) => n.startsWith("pohoda-"))!;
  expect(strFromU8(zip[pohoda])).toContain("<inv:invoiceType>receivedInvoice</inv:invoiceType>");
  expect(strFromU8(zip[pohoda])).toContain("<bnk:bankType>expense</bnk:bankType>");
  expect(names.some((n) => n.startsWith("csv/expenses-"))).toBe(true);
  expect(strFromU8(zip[names.find((n) => n.startsWith("csv/bank-transactions-"))!])).toContain("Alza");

  await expect(section.getByTestId("acct-locked")).toBeVisible();
  await expect.poll(async () => (await readPaperwork(page)).filter((p) => p.kind === "lock").length).toBe(1);
  expect((await readPaperwork(page)).find((p) => p.kind === "lock")?.exportedAt).toBeTruthy();

  // Cancelling the unlock dialog keeps the lock.
  await section.getByRole("button", { name: "Unlock…" }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("no longer match the packet");
  await confirm.getByRole("button", { name: "Keep locked" }).click();
  await expect(section.getByTestId("acct-locked")).toBeVisible();

  await section.getByRole("button", { name: "Unlock…" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: /^Unlock Q[1-4] \d{4}$/ }).click();
  await expect(section.getByTestId("acct-locked")).toHaveCount(0);
  await expect.poll(async () => (await readPaperwork(page)).filter((p) => p.kind === "lock").length).toBe(0);
});
