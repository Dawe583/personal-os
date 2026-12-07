import { expect, test, type Page } from "@playwright/test";

async function startEmpty(page: Page, path = "/goals") {
  await page.goto(path);
  await page.getByRole("button", { name: "Start empty" }).click();
}

test("composes the goals command center from linked sample work", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 7, 12) });
  await page.goto("/goals");
  await page.getByRole("button", { name: "Try sample data" }).click();
  await page.goto("/goals?goal=g2");

  await expect(page).toHaveTitle(/Goals/);
  await expect(page.getByTestId("goals-hero")).toContainText("Active goals");
  await expect(page.getByTestId("goals-metrics")).toContainText("Books this year");
  await expect(page.getByTestId("goals-list")).toContainText("Read 20 books");
  await expect(page.getByTestId("goals-list")).toContainText("Launch Personal OS");
  await expect(page.getByTestId("goal-detail")).toContainText("Launch Personal OS");
  await expect(page.getByTestId("goal-detail")).toContainText("Unscheduled");
  await expect(page.getByTestId("goal-next")).toContainText("Tour the Personal OS modules");
  await expect(page.getByTestId("goal-work")).toContainText("Install the app to the home screen");
  await expect(page.getByTestId("goal-milestones")).toContainText("2 of 4 milestones");

  await page.getByTestId("goal-work").getByRole("link", { name: /Tour the Personal OS modules/ }).click();
  await expect(page).toHaveURL(/\/tasks\?task=t1/);
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("edits milestones and manual progress without leaving Goals", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 7, 12) });
  await page.goto("/goals");
  await page.getByRole("button", { name: "Try sample data" }).click();
  await page.goto("/goals?goal=g1");

  await expect(page.getByTestId("goal-detail")).toContainText("Read 20 books");
  await page.getByRole("button", { name: "Log progress" }).click();
  await expect(page.getByTestId("goal-detail")).toContainText("8 books");
  for (let i = 0; i < 12; i += 1) await page.getByRole("button", { name: "Log progress" }).click();
  await expect(page.getByTestId("goal-detail")).toContainText("Complete");
  await expect(page.getByRole("button", { name: "Log progress" })).toHaveCount(0);
  await page.getByRole("button", { name: "Take one back" }).click();
  await expect(page.getByTestId("goal-detail")).toContainText("19 books");
  await expect(page.getByRole("button", { name: "Log progress" })).toBeVisible();
  await page.getByRole("button", { name: "Log progress" }).click();

  const milestones = page.getByTestId("goal-milestones");
  await milestones.getByRole("checkbox", { name: "First 10 books" }).click();
  await expect(milestones).toContainText("2 of 2 milestones");
  await milestones.getByPlaceholder("Add a milestone…").fill("Finish the current novel");
  await milestones.getByPlaceholder("Add a milestone…").press("Enter");
  await expect(milestones).toContainText("Finish the current novel");
  await expect(milestones).toContainText("2 of 3 milestones");
});

test("keeps an empty workspace calm and links Goals from navigation", async ({ page }) => {
  await startEmpty(page, "/");
  await page.getByRole("link", { name: "Goals" }).first().click();
  await expect(page).toHaveURL(/\/goals/);
  await expect(page.getByTestId("goals-list")).toContainText("No goals yet");
  await expect(page.getByTestId("goal-detail-empty")).toContainText("No goals yet");
  await page.getByTestId("goal-detail-empty").getByRole("button", { name: "New goal" }).click();
  await expect(page.getByRole("dialog", { name: "New goal" })).toBeVisible();
});
