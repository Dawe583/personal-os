import { expect, test } from "@playwright/test";
import { fillDate } from "./date";

test("explains client rates with links to the completed jobs behind them", async ({ page }) => {
  await page.goto("/jobs");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.getByRole("button", { name: "New job", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New job" });
  await dialog.getByLabel("Job name", { exact: true }).fill("Synthetic storefront");
  await dialog.getByRole("combobox", { name: "Client", exact: true }).fill("Example Studio");
  await dialog.getByLabel("Price excluding VAT", { exact: true }).fill("60000");
  await dialog.getByLabel("Planned hours", { exact: true }).fill("20");
  await dialog.getByLabel("Internal hourly cost", { exact: true }).fill("400");
  await dialog.getByLabel("Included scope and revisions", { exact: true }).fill("Synthetic test scope");
  await fillDate(dialog.getByLabel("Baseline deadline", { exact: true }), "2026-12-01");
  await dialog.getByRole("button", { name: "Create job", exact: true }).click();
  await expect(page).toHaveURL(/\/jobs\?job=/);

  await page.getByRole("radiogroup").getByText("Work log", { exact: true }).click();
  await fillDate(page.getByLabel("Date", { exact: true }), "2026-12-01");
  await page.getByLabel("Minutes", { exact: true }).fill("600");
  await page.getByLabel("Work description (internal)", { exact: true }).fill("Synthetic delivery work");
  await page.getByRole("button", { name: "Log work", exact: true }).click();
  await page.getByRole("button", { name: "Mark completed", exact: true }).click();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/expert");
  const clientCard = page.getByTestId("expert-clients");
  await expect(clientCard).toContainText("Example Studio");
  await expect(clientCard).toContainText("1 job · 10 h");
  await clientCard.getByText("Show rate calculation").click();
  await expect(clientCard).toContainText("completed job value minus direct costs");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const sourceJob = clientCard.getByRole("link", { name: /Synthetic storefront/ });
  await expect(sourceJob).toHaveAttribute("href", /\/jobs\?job=/);
  await sourceJob.click();
  await expect(page).toHaveURL(/\/jobs\?job=/);
  await expect(page.getByRole("heading", { name: "Synthetic storefront", exact: true })).toBeVisible();
});
