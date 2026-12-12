import { expect, test } from "@playwright/test";

test("weekly time separates billable minutes and navigates over New Year", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2027-01-01T12:00:00Z"));
  await page.goto("/time");
  await page.getByRole("button", { name: "Start empty" }).click();
  for (const minutes of ["45", "15"]) {
    await page.getByRole("button", { name: "Log time", exact: true }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("textbox", { name: "Minutes" }).fill(minutes);
    if (minutes === "15") await dialog.getByText("Billable", { exact: true }).click();
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();
  }
  await page.getByRole("radio", { name: "Week", exact: true }).click();
  await expect(page.getByText("Billable · 0.75 h (75%)")).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(7);
  await expect(page.locator("tbody tr").nth(4).locator("td")).toHaveText(["1 h", "0.75 h"]);
  await page.getByRole("button", { name: "Previous week" }).click();
  await expect(page.getByText("No time logged this week.")).toBeVisible();
  await page.getByRole("button", { name: "This week" }).click();
  await expect(page.getByText("Total · 1 h")).toBeVisible();
  await expect(page.getByRole("button", { name: "Next week" })).toBeDisabled();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("table").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
