import { expect, test } from "@playwright/test";
import { fillDate } from "./date";

test("adds a subscription, shows its yearly cost and books its charge in the budget once", async ({ page, context }) => {
  await page.clock.install({ time: new Date("2026-11-21T12:00:00") });
  await context.route("**/api/market/quotes?*", (route) => route.fulfill({ json: { quotes: [], errors: [] } }));
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.goto("/subscriptions");

  await page.getByRole("button", { name: "New subscription" }).first().click();
  const dialog = page.getByRole("dialog", { name: "New subscription" });
  await dialog.getByLabel("Name").fill("Music");
  await dialog.getByLabel("Amount per charge").fill("199");
  await fillDate(dialog.getByLabel("Next charge"), "2026-11-05");
  await dialog.getByRole("button", { name: "Save" }).click();

  await expect(page.getByTestId("subs-totals")).toContainText("2,388");
  const row = page.getByTestId("subs-list").getByRole("listitem").filter({ hasText: "Music" });
  await expect(row).toContainText("Renews");
  await row.getByRole("button", { name: /Book .* in budget/ }).click();
  await expect(row.getByRole("button", { name: /Book .* in budget/ })).toHaveCount(0);

  await page.reload();
  await expect(page.getByTestId("subs-list")).toContainText("Music");
  await page.goto("/budget");
  await expect(page.getByTestId("budget-transactions")).toContainText("Music");
});
