import { expect, test, type Page } from "@playwright/test";

async function openEmpty(page: Page, path: string) {
  await page.goto(path);
  await page.getByRole("button", { name: "Start empty" }).click();
}

async function openSample(page: Page, path: string) {
  await page.goto(path);
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
}

async function waitForServiceWorker(page: Page) {
  await page.waitForFunction(async () => {
    await navigator.serviceWorker.ready;
    return !!navigator.serviceWorker.controller;
  });
}

test("adds a contract and keeps it across an offline reload", async ({ page, context }) => {
  await openEmpty(page, "/contracts");
  await page.getByRole("button", { name: "New contract" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Contract title" }).fill("Test retainer");
  await dialog.getByRole("button", { name: "Kind" }).click();
  await page.getByRole("option", { name: "Framework" }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Test retainer")).toBeVisible();

  await page.goto("/contracts");
  await waitForServiceWorker(page);
  await page.goto("/contracts");
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText("Test retainer")).toBeVisible();
});

test("sample data shows obligations and deadlines", async ({ page }) => {
  await openSample(page, "/contracts");
  await expect(page.getByRole("button", { name: "Studio Nova framework contract" })).toBeVisible();
  await expect(page.getByText("Monthly work report").first()).toBeVisible();
  await expect(page.getByText("Notice by", { exact: false }).first()).toBeVisible();
});
