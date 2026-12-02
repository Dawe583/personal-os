import { readFile } from "node:fs/promises";
import { devices, expect, test } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import { freezeDate } from "./fixed-date";

test.use({ ...devices["Pixel 7"], locale: "cs-CZ" });
const today = new Date("2026-11-24T12:00:00Z");

test("confirms and reverses an imported bank payment in Czech Monthly Close", async ({ page }) => {
  await freezeDate(page, new Date("2026-12-03T12:00:00Z"));
  await page.goto("/monthly-close?month=2026-12");
  await page.getByRole("button", { name: "Vyzkoušet ukázku" }).click();
  await page.getByRole("link", { name: "Importovat bankovní výpis v Rozpočtu" }).click();
  const importCsv = page.getByTestId("budget-import");
  await importCsv.setInputFiles({
    name: "legacy.csv", mimeType: "text/csv",
    buffer: Buffer.from("Datum;Částka;Měna;Popis\n2026-12-02;16000;CZK;Fitko Praha – úhrada"),
  });
  await expect(page.getByText("Importováno transakcí: 1")).toBeVisible();
  await importCsv.setInputFiles({
    name: "bank.csv", mimeType: "text/csv",
    buffer: Buffer.from("Datum;Částka;Měna;Variabilní symbol;Popis\n2026-12-02;16000;CZK;0002026007;Fitko Praha – úhrada"),
  });
  await expect(page.getByText("Importováno transakcí: 0")).toBeVisible();
  await page.goto("/monthly-close?month=2026-12");
  const confirm = page.getByRole("button", { name: "Potvrdit úhradu: 2026007" });
  const undo = page.getByRole("button", { name: "Zrušit párování úhrady: 2026007" });
  await expect(confirm).toBeVisible();
  await expect(page.getByText("Fitko Praha – úhrada")).toBeVisible();
  await confirm.click();
  await expect(undo).toBeVisible();
  await expect(page.getByText("Zaplaceno", { exact: true })).toBeVisible();
  await page.reload();
  await expect(undo).toBeVisible();
  await undo.click();
  await expect(confirm).toBeVisible();
  await expect(page.getByText("Zaplaceno", { exact: true })).toHaveCount(0);
});

test("takes a Czech sample workspace from timesheet to paid invoice and a month-only ZIP", async ({ page }) => {
  await freezeDate(page, today);
  await page.goto("/");
  await expect(page.getByRole("radio", { name: "Freelancer" })).toBeChecked();
  await page.getByText("Studio", { exact: true }).click();
  await expect(page.getByText(/Začni jednou zakázkou/)).toBeVisible();
  await page.getByRole("button", { name: "Vyzkoušet ukázku" }).click();
  await page.getByRole("link", { name: /Od výkazu práce po balíček pro účetní/ }).click();
  await expect(page.getByRole("heading", { name: "Měsíční uzávěrka" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Měsíc" })).toHaveValue("2026-11");
  await expect(page.getByText(/Výdaje bez přiložené účtenky/)).toBeVisible();

  await page.getByRole("button", { name: /Vytvořit výkaz: Studio Nova/ }).click();
  await expect(page.getByText("Za tento měsíc není žádný nevykázaný fakturovatelný čas.")).toBeVisible();
  const draft = page.locator("li").filter({ has: page.getByRole("button", { name: "Vytvořit fakturu" }) })
    .filter({ hasText: "Koncept" }).filter({ hasNot: page.getByRole("heading") });
  await draft.getByRole("button", { name: "Vytvořit fakturu" }).click();

  const newInvoice = page.getByRole("link", { name: /Otevřít fakturu 2026/ }).first();
  const invoiceNumber = (await newInvoice.innerText()).trim().split(" ").at(-1)!;
  await newInvoice.click();
  const detail = page.getByTestId("inv-detail");
  await expect(detail.getByRole("textbox", { name: "Číslo", exact: true })).toHaveValue(invoiceNumber);
  await expect(page.getByRole("link", { name: "Zpět na uzávěrku" })).toBeInViewport();
  await detail.getByRole("button", { name: "Zaplaceno" }).click();
  await page.getByRole("link", { name: "Zpět na uzávěrku" }).click();
  const paid = page.locator("li").filter({ has: page.getByRole("link", { name: `Otevřít fakturu ${invoiceNumber}` }) })
    .filter({ hasNot: page.getByRole("heading") });
  await expect(paid.getByText("Zaplaceno", { exact: true })).toBeVisible();

  const downloadEvent = page.waitForEvent("download");
  const downloadButton = page.getByRole("button", { name: "Stáhnout ZIP pro účetní" });
  await downloadButton.click();
  const file = await downloadEvent;
  expect(file.suggestedFilename()).toBe("ucetni-balicek-2026-11.zip");
  const zip = unzipSync(await readFile((await file.path())!));
  expect(Object.keys(zip)).toContain(`isdoc/${invoiceNumber}.isdoc`);
  expect(strFromU8(zip["csv/invoices-2026-11.csv"])).toContain(invoiceNumber);

  await page.getByRole("combobox", { name: "Měsíc" }).selectOption("2026-01");
  await expect(page).toHaveURL(/month=2026-01$/);
  await expect(downloadButton).toBeDisabled();
});

test("offers the existing backup import from a fresh workspace", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Importovat zálohu Personal OS" }).click();
  await expect(page).toHaveURL(/\/settings#workspace-data$/);
  await expect(page.locator("#workspace-data").getByRole("button", { name: "Import JSON" })).toBeVisible();
});

test("keeps prior-month work linked but exports its invoice only in the issue month", async ({ page }) => {
  await freezeDate(page, new Date("2026-12-02T12:00:00Z"));
  await page.goto("/monthly-close?month=2026-11");
  await page.getByRole("button", { name: "Vyzkoušet ukázku" }).click();
  await page.getByRole("button", { name: /Vytvořit výkaz: Studio Nova/ }).click();
  await page.getByRole("button", { name: "Vytvořit fakturu" }).click();

  const linked = page.getByRole("listitem").filter({ hasText: /Patří do balíčku za měsíc: prosinec 2026/i })
    .filter({ hasNot: page.getByRole("heading") });
  const link = linked.getByRole("link", { name: /Otevřít fakturu/ });
  await expect(link).toBeVisible();
  const number = (await link.innerText()).trim().split(" ").at(-1)!;
  const download = page.getByRole("button", { name: "Stáhnout ZIP pro účetní" });

  for (const [month, included] of [["2026-11", false], ["2026-12", true]] as const) {
    await page.getByRole("combobox", { name: "Měsíc" }).selectOption(month);
    const pending = page.waitForEvent("download");
    await download.click();
    const file = await pending;
    expect(file.suggestedFilename()).toBe(`ucetni-balicek-${month}.zip`);
    const zip = unzipSync(await readFile((await file.path())!));
    expect(Object.hasOwn(zip, `isdoc/${number}.isdoc`)).toBe(included);
    expect(strFromU8(zip[`csv/invoices-${month}.csv`]).includes(number)).toBe(included);
  }
});
