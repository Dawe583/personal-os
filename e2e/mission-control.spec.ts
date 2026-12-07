import { expect, test, type Page } from "@playwright/test";

async function startEmpty(page: Page, path = "/projects") {
  await page.goto(path);
  await page.getByRole("button", { name: "Start empty" }).click();
}

test("composes project and client missions from sample data", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 7, 12) });
  await page.goto("/projects");
  await page.getByRole("button", { name: "Try sample data" }).click();
  await page.goto("/projects");

  await expect(page).toHaveTitle(/Projects/);
  await expect(page.getByTestId("missions-hero")).toContainText("Active missions");
  await expect(page.getByTestId("missions-list")).toContainText("Studio Nova");
  await expect(page.getByTestId("missions-list")).toContainText("Personal OS");
  await expect(page.getByTestId("mission-detail")).toContainText("Needs attention");

  await page.getByTestId("missions-list").getByRole("button", { name: /Personal OS/ }).click();
  await expect(page.getByTestId("mission-detail")).toContainText("Next step");
  await page.getByTestId("mission-records").getByRole("link").first().click();
  await expect(page).toHaveURL(/\/tasks\?task=/);
  await expect(page.getByRole("dialog")).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(/\/projects/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByTestId("missions-list").getByRole("button", { name: /Studio Nova/ }).click();
  await expect(page.getByTestId("mission-detail")).toContainText("Studio Nova");
  await expect(page.getByTestId("mission-money")).toContainText("CZK");
  await expect(page.getByTestId("mission-records")).toContainText("Jobs");
  await expect(page.getByTestId("mission-records")).toContainText("Invoices");
});

test("keeps an empty workspace calm and links Projects from navigation", async ({ page }) => {
  await startEmpty(page, "/");
  await page.getByRole("link", { name: "Projects" }).first().click();
  await expect(page).toHaveURL(/\/projects/);
  await expect(page.getByTestId("missions-list")).toContainText("No active missions");
  await expect(page.getByTestId("mission-detail-empty")).toContainText("No active missions");
});
