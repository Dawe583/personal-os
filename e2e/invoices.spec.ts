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

test("keeps reporting currencies separate and does not call open invoices paid", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-24T18:00:00Z") });
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.goto("/invoices");
  const list = page.getByTestId("inv-list");
  const overview = page.getByTestId("inv-overview");
  const clients = page.getByTestId("inv-clients");

  await list.getByRole("button", { name: "New invoice" }).click();
  await list.getByLabel("Client").fill("Prague Studio");
  await list.getByLabel("Currency").selectOption("CZK");
  await list.getByLabel("Amount").fill("3500");
  await list.getByRole("button", { name: "Create invoice" }).click();
  await expect(overview).toContainText("3,500");
  await expect(overview).not.toContainText("Nothing outstanding");
  await list.getByRole("button", { name: "Mark paid 2026001" }).click();
  await expect(overview).toContainText("Nothing outstanding");

  await list.getByRole("button", { name: "New invoice" }).click();
  await list.getByLabel("Client").fill("Vienna Studio");
  await list.getByLabel("Currency").selectOption("EUR");
  await list.getByLabel("Amount").fill("1700");
  await list.getByLabel("Issued").fill("2026-11-01");
  await list.getByRole("button", { name: "Create invoice" }).click();

  const currency = page.getByLabel("Reporting currency");
  await expect(currency).toHaveValue("CZK");
  await expect(clients).toContainText("Prague Studio");
  await currency.selectOption("EUR");
  await expect(overview).toContainText("€1,700");
  await expect(overview).toContainText("1 overdue");
  await expect(clients).not.toContainText("Prague Studio");
  await expect(list).toContainText("Prague Studio");
  await expect(list).toContainText("Vienna Studio");
});
