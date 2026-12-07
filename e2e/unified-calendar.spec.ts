import { expect, test, type Page } from "@playwright/test";

async function startEmpty(page: Page, path = "/calendar") {
  await page.goto(path);
  await page.getByRole("button", { name: "Start empty" }).click();
}

test("shows filed tasks in the unified month and filters calendar layers", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 20, 12) });
  await startEmpty(page, "/inbox");
  await page.getByRole("textbox", { name: "What is on your mind?" }).fill("Call the bank tomorrow");
  await page.getByTestId("inbox-capture").getByRole("button", { name: "Capture", exact: true }).click();
  await page.getByTestId("inbox-list").locator("li").first().getByRole("button", { name: "Task", exact: true }).click();

  await page.goto("/calendar");
  const calendar = page.getByTestId("unified-calendar");
  await expect(calendar.getByText("Call the bank")).toBeVisible();
  await expect(page.getByTestId("calendar-kind-filter").getByRole("button", { name: /Task/ })).toContainText("1");

  await calendar.getByText("Call the bank").click();
  const detail = page.getByTestId("calendar-day-detail");
  await expect(detail).toContainText("Call the bank");
  await expect(detail).toContainText("Task");

  await page.getByTestId("calendar-kind-filter").getByRole("button", { name: /Task/ }).click();
  await expect(calendar.getByText("Call the bank")).not.toBeVisible();
  await expect(detail).toContainText("Nothing is scheduled");
  await page.getByTestId("calendar-kind-filter").getByRole("button", { name: /Task/ }).click();
  await expect(calendar.getByText("Call the bank")).toBeVisible();
});

test("moves through months and returns to today", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 20, 12) });
  await startEmpty(page);
  const calendar = page.getByTestId("unified-calendar");
  await expect(calendar).toContainText("November 2026");
  await calendar.getByRole("button", { name: "Next month" }).click();
  await expect(calendar).toContainText("December 2026");
  await expect(page.getByTestId("calendar-day-detail")).toContainText("20 December");
  await calendar.getByRole("button", { name: "Today" }).click();
  await expect(calendar).toContainText("November 2026");
  await expect(page.getByTestId("calendar-day-detail")).toContainText("20 November");
  await expect(page.getByTestId("calendar-day-detail")).toContainText("Nothing is scheduled");
});
