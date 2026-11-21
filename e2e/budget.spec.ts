import { expect, test } from "@playwright/test";

const statement = [
  "Account statement 11/2026",
  "",
  "Datum;Částka;Měna;Protistrana;Zpráva pro příjemce",
  "03.11.2026;-1 250,50;CZK;Albert;nákup",
  "05.11.2026;42 000,00;CZK;Employer s.r.o.;mzda",
  "07.11.2026;-399;CZK;Kino;",
].join("\r\n");

test("imports a bank CSV once, files it under a category and keeps it after reload", async ({ page, context }) => {
  await page.clock.install({ time: new Date("2026-11-21T12:00:00") });
  await context.route("**/api/market/quotes?*", (route) => route.fulfill({ json: { quotes: [], errors: [] } }));
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.goto("/budget");

  await page.getByRole("button", { name: "New category" }).click();
  const dialog = page.getByRole("dialog", { name: "New category" });
  await dialog.getByLabel("Name").fill("Groceries");
  await dialog.getByLabel("Monthly limit").fill("1000");
  await dialog.getByRole("button", { name: "Save" }).click();

  const file = { name: "statement.csv", mimeType: "text/csv", buffer: Buffer.from(statement) };
  await page.getByTestId("budget-import").setInputFiles(file);
  await expect(page.getByText("3 transactions imported")).toBeVisible();
  const rows = page.getByTestId("budget-transactions").getByRole("listitem");
  await expect(rows).toHaveCount(3);

  await rows.filter({ hasText: "Albert" }).getByLabel("Category").selectOption({ label: "Groceries" });
  const groceries = page.getByTestId("budget-categories").getByRole("listitem").filter({ hasText: "Groceries" });
  await expect(groceries).toContainText("1,250.5");

  await page.getByTestId("budget-import").setInputFiles(file);
  await expect(page.getByText("0 transactions imported")).toBeVisible();
  await expect(page.getByText("3 already there")).toBeVisible();
  await expect(rows).toHaveCount(3);

  await page.reload();
  await expect(page.getByTestId("budget-transactions").getByRole("listitem")).toHaveCount(3);
  await expect(page.getByTestId("budget-categories")).toContainText("Groceries");
});
