import { expect, test, type Page } from "@playwright/test";

async function tab(page: Page, name: string) {
  await page.getByRole("radiogroup").getByText(name, { exact: true }).click();
  await expect(page.getByRole("radio", { name, exact: true })).toBeChecked();
}

test("turns an inquiry into a calculated, client-safe quote and an approved job", async ({ page, context }) => {
  await page.goto("/offers");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.getByRole("button", { name: "New inquiry", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New inquiry" });
  await dialog.getByLabel("What the client wants", { exact: true }).fill("Bakery shop");
  await dialog.getByRole("combobox", { name: "Client", exact: true }).fill("Pekárna U Mostu");
  await dialog.getByLabel("Source", { exact: true }).fill("Email");
  await dialog.getByLabel("Inquiry", { exact: true }).fill("PRIVATE budget up to 50k");
  await dialog.getByRole("button", { name: "Save inquiry", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Bakery shop", exact: true })).toBeVisible();
  const url = page.url();

  await tab(page, "Calculation");
  const work = page.getByTestId("offer-work-form");
  await work.getByLabel("Item", { exact: true }).fill("Shop setup");
  await work.getByLabel("Hours", { exact: true }).fill("20");
  await work.getByLabel("Hourly price (CZK)", { exact: true }).fill("1200");
  await work.getByRole("button", { name: "Add work" }).click();
  const expense = page.getByTestId("offer-expense-form");
  await expense.getByLabel("Item", { exact: true }).fill("Theme licence");
  await expense.getByLabel("Purchase cost (CZK)", { exact: true }).fill("3500");
  await expense.getByLabel("Price (CZK)", { exact: true }).fill("4500");
  await expense.getByRole("button", { name: "Add expense" }).click();
  const terms = page.getByTestId("offer-terms");
  await terms.getByLabel("Included scope and revisions", { exact: true }).fill("Shop with card payment and pickup");
  await terms.getByLabel("Time buffer %", { exact: true }).fill("10");
  await terms.getByLabel("Internal hourly cost (CZK)", { exact: true }).fill("600");
  await terms.getByLabel("Delivery (days after approval)", { exact: true }).fill("21");
  await terms.getByRole("button", { name: "Save", exact: true }).click();
  const totals = page.getByTestId("offer-totals");
  await expect(totals).toContainText("22 h");
  await expect(totals).toContainText("CZK 30,900.00");
  await expect(totals).toContainText("46 %");

  await tab(page, "Quote");
  const text = page.getByTestId("offer-client-text");
  await expect(text).toContainText("Total price excluding VAT: CZK 30,900.00");
  await expect(text).toContainText("Shop setup (22 h)");
  await expect(text).not.toContainText("PRIVATE");
  await expect(text).not.toContainText("3,500");
  await page.getByRole("button", { name: "Mark as sent" }).click();
  await tab(page, "Calculation");
  await expect(page.getByTestId("offer-work-form")).toHaveCount(0);

  const other = await context.newPage();
  await other.goto(url);
  await expect(other.getByText("Sent", { exact: true })).toBeVisible();
  await other.close();

  await tab(page, "Quote");
  const decision = page.getByTestId("offer-decision");
  await expect(decision.getByRole("button", { name: "Approved", exact: true })).toBeDisabled();
  await decision.getByLabel("What the client said").fill("Approved by email");
  await decision.getByRole("button", { name: "Approved", exact: true }).click();
  await page.getByRole("button", { name: "Create job" }).click();
  await expect(page).toHaveURL(/\/jobs\?job=/);
  await expect(page.locator("p").filter({ hasText: "Shop with card payment and pickup" })).toBeVisible();
  await expect(page.getByTestId("job-metrics")).toContainText("CZK 30,900.00");

  await page.goto("/offers");
  await expect(page.getByTestId("offers-metrics")).toContainText("100 %");
  await page.getByRole("radiogroup").getByText("Won", { exact: true }).click();
  await expect(page.getByTestId("offers-list")).toContainText("Job created");
});
