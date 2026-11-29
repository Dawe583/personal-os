import { expect, test } from "@playwright/test";

test("a sinking goal follows its budget category live and shows the monthly need", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-21T12:00:00") });
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty" }).click();

  await page.goto("/budget");
  await page.getByRole("button", { name: "New category" }).click();
  const dialog = page.getByRole("dialog", { name: "New category" });
  await dialog.getByLabel("Name").fill("Insurance");
  await dialog.getByLabel("Income category").check();
  await dialog.getByRole("button", { name: "Save" }).click();

  await page.getByRole("button", { name: "Income", exact: true }).click();
  await page.getByLabel("Description").fill("saved aside");
  await page.getByLabel("Amount").fill("3000");
  await page.getByLabel("Category").selectOption({ label: "Insurance" });
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByTestId("budget-transactions")).toContainText("3,000");

  await page.goto("/habits");
  await page.getByRole("button", { name: "New goal" }).click();
  const goal = page.getByRole("dialog", { name: "New goal" });
  await goal.getByLabel("Goal", { exact: true }).fill("Car insurance");
  await goal.getByLabel("Target").fill("12000");
  await goal.getByLabel("Deadline").fill("2027-01-15");
  await goal.getByLabel("Progress from").selectOption("budgetCategory");
  await goal.getByLabel("Budget category").selectOption({ label: "Insurance" });
  await goal.getByLabel("Sinking fund for a yearly cost (insurance, car, taxes)").check();
  await goal.getByRole("button", { name: "Save" }).click();

  await expect(page.getByTestId("sinking-goals")).toContainText("3,000");
  await expect(page.getByTestId("sinking-goals")).toContainText("25%");
  await expect(page.getByTestId("sinking-goals")).toContainText("Live · Budget category");
  await expect(page.getByTestId("sinking-goals")).toContainText("needs");
});
