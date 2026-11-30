import { expect, test } from "@playwright/test";

const statement = [
  "Account statement 11/2026",
  "",
  "Datum;Částka;Měna;Protistrana;Zpráva pro příjemce",
  "05.10.2026;-100;CZK;Albert;nákup",
  "12.10.2026;-100;CZK;Albert;nákup",
  "05.11.2026;-400;CZK;Albert;nákup",
  "18.11.2026;-400;CZK;Albert;nákup",
].join("\r\n");

test("surfaces a category spending spike with drill-down and dismiss", async ({ page, context }) => {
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
  const rows = page.getByTestId("budget-transactions").getByRole("listitem");
  await expect(rows).toHaveCount(2);
  for (const row of await rows.all()) {
    await row.getByLabel("Category").selectOption({ label: "Groceries" });
  }
  await page.getByRole("button", { name: "Previous month" }).click();
  await expect(rows).toHaveCount(2);
  for (const row of await rows.all()) {
    await row.getByLabel("Category").selectOption({ label: "Groceries" });
  }
  await page.getByRole("button", { name: "Next month" }).click();

  const card = page.getByTestId("insights-card");
  await expect(card).toBeVisible();
  const spike = card.getByTestId("insight-item").filter({ hasText: "Groceries" });
  await expect(spike).toBeVisible();

  await spike.getByRole("button", { name: "Show underlying records for Groceries" }).click();
  await expect(spike.getByTestId("insight-records").getByRole("listitem")).toHaveCount(2);

  await spike.getByRole("button", { name: "Dismiss Groceries" }).click();
  await expect(card.getByTestId("insight-item").filter({ hasText: "Groceries" })).toHaveCount(0);
  await page.reload();
  await expect(card.getByTestId("insight-item").filter({ hasText: "Groceries" })).toHaveCount(0);
});
