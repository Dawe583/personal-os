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

test("attaches scans to a document, opens one and keeps the rest after reload", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-24T18:00:00Z") });
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.goto("/documents");

  const list = page.getByTestId("docs-list");
  await list.getByRole("button", { name: "Add document" }).click();
  await list.getByLabel("Title").fill("Tenancy agreement");
  await list.getByRole("button", { name: "Add document" }).last().click();

  const files = page.getByTestId("docs-detail").getByTestId("docs-files");
  await expect(files).toContainText("No files attached");
  await files.locator('input[type="file"]').setInputFiles([
    { name: "lease.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 lease") },
    { name: "handover.jpg", mimeType: "image/jpeg", buffer: Buffer.from("jpeg bytes") },
  ]);
  await expect(files.getByRole("button", { name: "Open file: lease.pdf" })).toBeVisible();
  await expect(files.getByRole("button", { name: "Open file: handover.jpg" })).toBeVisible();

  // Headless Chromium either shows the PDF in a new tab or downloads it; both prove the click reached the stored blob.
  const opened = page.context().waitForEvent("page");
  const downloaded = page.waitForEvent("download").then(() => undefined);
  await files.getByRole("button", { name: "Open file: lease.pdf" }).click();
  await (await Promise.race([opened, downloaded]))?.close();

  await page.reload();
  const restored = page.getByTestId("docs-detail").getByTestId("docs-files");
  await expect(restored.getByRole("button", { name: "Open file: lease.pdf" })).toBeVisible();
  await restored.getByRole("button", { name: "Remove file: handover.jpg" }).click();
  await expect(restored.getByRole("button", { name: "Open file: handover.jpg" })).toHaveCount(0);
  await expect(restored.getByRole("button", { name: "Open file: lease.pdf" })).toBeVisible();

  await page.reload();
  await expect(page.getByTestId("docs-detail").getByTestId("docs-files").getByRole("button", { name: "Open file: lease.pdf" })).toBeVisible();
  await expect(page.getByTestId("docs-detail").getByTestId("docs-files").getByRole("button", { name: "Open file: handover.jpg" })).toHaveCount(0);
});

test("keeps document timeline markers legible on phones", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.goto("/documents");
  const marker = page.getByTestId("docs-timeline").getByRole("button", { name: /Car insurance/ }).first();
  await expect(marker).toBeVisible();
  const box = await marker.boundingBox();
  if (!box) throw new Error("Document timeline marker has no visible bounds");
  expect(box.width).toBeGreaterThanOrEqual(28);
  expect(box.height).toBeGreaterThanOrEqual(28);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});
