import { expect, test, type Page } from "@playwright/test";

async function startEmpty(page: Page, path = "/money") {
  await page.goto(path);
  await page.getByRole("button", { name: "Start empty" }).click();
}

test("composes the money command center from sample finance data", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 7, 12) });
  await page.goto("/money");
  await page.getByRole("button", { name: "Try sample data" }).click();
  await page.goto("/money");

  await expect(page).toHaveTitle(/Money/);
  await expect(page.getByTestId("money-hero")).toContainText("Net this month");
  await expect(page.getByTestId("money-cashflow")).toContainText("No cashflow plan yet");
  await expect(page.getByTestId("money-receivables")).toContainText("Pekárna U Mostu");
  await expect(page.getByTestId("money-unbilled")).toContainText("CZK");
  await expect(page.getByTestId("money-charges")).toContainText("Spotify");
  await expect(page.getByTestId("money-deadlines")).toContainText("Car insurance");

  await page.getByTestId("money-receivables").getByRole("link", { name: /Pekárna U Mostu/ }).first().click();
  await expect(page).toHaveURL(/\/invoices/);
});

test("keeps an empty workspace calm and links Money from navigation", async ({ page }) => {
  await startEmpty(page, "/");
  await page.getByRole("link", { name: "Money" }).first().click();
  await expect(page).toHaveURL(/\/money/);
  await expect(page.getByTestId("money-attention")).toContainText("Money is calm");
  await expect(page.getByTestId("money-receivables")).toContainText("No unpaid invoices");
  await expect(page.getByTestId("money-charges")).toContainText("No charges in the next 30 days");
});
