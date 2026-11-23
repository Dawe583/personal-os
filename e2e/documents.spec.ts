import { expect, test } from "@playwright/test";
import { dateValue, fillDate } from "./date";

test("adds a deadline, flags it before it expires, renews it and keeps it after reload", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-24T18:00:00Z") });
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.goto("/documents");

  const attention = page.getByTestId("docs-attention");
  await expect(attention).toContainText("All clear");
  const list = page.getByTestId("docs-list");
  await list.getByRole("button", { name: "Add document" }).click();
  await list.getByLabel("Title").fill("Car inspection");
  await list.getByRole("combobox", { name: "Type" }).selectOption({ label: "Vehicle" });
  await fillDate(list.getByLabel("Expires"), "2026-12-10");
  await list.getByRole("combobox", { name: "Renews" }).selectOption({ label: "Every 2 years" });
  await list.getByRole("button", { name: "Add document" }).last().click();

  await expect(attention).toContainText("Car inspection");
  await expect(attention).toContainText("In 16 days");
  await expect(page.getByTestId("docs-timeline").getByRole("button", { name: /Car inspection/ })).toBeVisible();

  const detail = page.getByTestId("docs-detail");
  await expect(detail.getByRole("heading", { name: "Car inspection" })).toBeVisible();
  await detail.getByLabel("Provider").fill("STK Praha");
  await detail.getByLabel("Cost per period").fill("1500");
  await detail.getByLabel("Cost per period").press("Enter");
  await expect(page.getByTestId("docs-overview")).toContainText("750");

  await detail.getByRole("button", { name: "Renewed" }).click();
  await expect(attention).toContainText("All clear");
  await expect(detail).toContainText("Valid until");

  await list.getByLabel("Search documents").fill("praha");
  await expect(list).toContainText("Car inspection");
  await list.getByLabel("Search documents").fill("zzz");
  await expect(list).toContainText("Nothing matches");

  await page.reload();
  await expect(dateValue(page.getByTestId("docs-detail").getByLabel("Expires"))).toContainText("10/12/2028");
  await expect(page.getByTestId("docs-detail").getByLabel("Provider")).toHaveValue("STK Praha");
});
