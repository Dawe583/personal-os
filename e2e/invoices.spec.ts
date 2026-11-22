import { expect, test } from "@playwright/test";

test("issues an invoice, flags it overdue, marks it paid and counts it as income", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-24T18:00:00Z") });
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.goto("/invoices");

  const list = page.getByTestId("inv-list");
  await expect(list).toContainText("No invoices yet");
  await list.getByRole("button", { name: "New invoice" }).click();
  await expect(list).toContainText("2026001");
  await list.getByLabel("Client").fill("Studio Nova");
  await list.getByLabel("Amount").fill("25000");
  await list.getByLabel("Issued").fill("2026-11-01");
  await list.getByLabel("What for").fill("Website redesign");
  await list.getByRole("button", { name: "Create invoice" }).click();

  await expect(list).toContainText("Studio Nova");
  await expect(list).toContainText("Overdue");
  await expect(page.getByTestId("inv-overview")).toContainText("1 overdue");

  await list.getByRole("button", { name: "Mark paid 2026001" }).click();
  await expect(list).toContainText("Paid");
  const overview = page.getByTestId("inv-overview");
  await expect(overview).toContainText("25,000");
  await expect(overview).toContainText("Nothing outstanding");
  await overview.getByRole("radio", { name: "60 %" }).click();
  await expect(overview).toContainText("10,000");
  await expect(page.getByTestId("inv-clients")).toContainText("Studio Nova");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  expect((await download).suggestedFilename()).toBe("invoices-2026.csv");

  await page.reload();
  await expect(page.getByTestId("inv-detail")).toContainText("Studio Nova");
  await expect(page.getByTestId("inv-detail").getByLabel("Paid on")).toHaveValue("2026-11-24");
});
