import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { fillDate } from "./date";

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-24T18:00:00Z"));
  await page.addInitScript(() => { window.print = () => {}; });
});

async function startWithAccount(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.goto("/records");
  const account = page.getByRole("textbox", { name: "Bank account" });
  await account.fill("19-2000145399/0800");
  await account.blur();
  await page.goto("/invoices");
}

test("builds a line-item invoice with VS, QR Platba, PDF and ISDOC", async ({ page }) => {
  await startWithAccount(page);
  await page.getByTestId("inv-list").getByRole("button", { name: "New invoice" }).click();
  const dialog = page.getByRole("dialog", { name: "New invoice" });
  await dialog.getByRole("combobox", { name: "Client", exact: true }).fill("Studio Nova");
  await dialog.getByRole("button", { name: "Add line" }).click();
  await dialog.getByRole("textbox", { name: "Item 1" }).fill("Design");
  await dialog.getByRole("textbox", { name: "Qty 1" }).fill("2,5");
  await dialog.getByRole("textbox", { name: "Unit price 1" }).fill("1000");
  await dialog.getByRole("button", { name: "Add line" }).click();
  await dialog.getByRole("textbox", { name: "Item 2" }).fill("Hosting");
  await dialog.getByRole("textbox", { name: "Unit price 2" }).fill("500");
  await dialog.getByRole("textbox", { name: "Item 1" }).click();
  await expect(dialog.getByTestId("inv-lines-total")).toHaveText(/3[\s,.]?000/);
  await dialog.getByRole("button", { name: "Create invoice" }).click();

  const detail = page.getByTestId("inv-detail");
  await expect(detail.getByTestId("inv-vs")).toHaveText("2026001");
  const qr = detail.getByTestId("inv-qr");
  await expect(qr).toHaveAttribute("data-spayd", "SPD*1.0*ACC:CZ6508000000192000145399*AM:3000.00*CC:CZK*DT:20261208*MSG:2026001*PT:IP*X-VS:2026001");
  await detail.getByText("Prefer instant payment").click();
  await expect(qr).not.toHaveAttribute("data-spayd", /PT:IP/);

  await detail.getByRole("button", { name: "PDF" }).click();
  const html = await page.locator("#inv-print-frame").getAttribute("srcdoc");
  expect(html).toContain("Hosting");
  expect(html).toContain('<svg class="qr"');

  const download = page.waitForEvent("download");
  await detail.getByRole("button", { name: "ISDOC" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("2026001.isdoc");
  const xml = await readFile((await file.path())!, "utf8");
  expect(xml).toContain("<VariableSymbol>2026001</VariableSymbol>");
  expect(xml).toContain("<PayableAmount>3000.00</PayableAmount>");

  await detail.getByRole("textbox", { name: "Qty 1" }).fill("abc");
  await detail.getByRole("textbox", { name: "Item 2" }).click();
  await page.reload();
  await expect(page.getByTestId("inv-detail").getByRole("textbox", { name: "Item 1" })).toHaveValue("Design");
  await expect(page.getByTestId("inv-detail").getByRole("textbox", { name: "Qty 1" })).toHaveValue("2.5");
});

test("creates recurring invoices from a contract retainer once per period", async ({ page }) => {
  await startWithAccount(page);
  await page.goto("/contracts");
  await page.getByRole("button", { name: "New contract" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Contract title" }).fill("Care plan");
  await dialog.getByRole("button", { name: "Status" }).click();
  await page.getByRole("option", { name: "Active" }).click();
  await dialog.getByRole("button", { name: "Every" }).click();
  await page.getByRole("option", { name: "Every 14 days" }).click();
  await dialog.getByRole("textbox", { name: "Amount per period" }).fill("4000");
  await fillDate(dialog.getByTestId("contract-retainer").getByLabel("First period"), "2026-11-10");
  await dialog.getByRole("button", { name: "Save" }).click();

  await page.goto("/invoices");
  const card = page.getByTestId("inv-recurring");
  await expect(card).toContainText("2 recurring invoices ready");
  await card.getByRole("button", { name: "Create" }).click();
  await expect(card).toBeHidden();
  await expect(page.getByTestId("inv-list").getByRole("row")).toHaveCount(3);
  await expect(page.getByTestId("inv-detail")).toContainText("Recurring");
  await page.reload();
  await expect(page.getByTestId("inv-recurring")).toBeHidden();
});
