import { expect, test, type Page } from "@playwright/test";
import { fillDate, fillTime } from "./date";


async function openSample(page: Page, path: string) {
  await page.goto(path);
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
}

test("adds a meeting and confirms a booked one", async ({ page }) => {
  await openSample(page, "/meet");
  await expect(page.getByText("Call – Studio Nova").first()).toBeVisible();
  await expect(page.getByText("1 unconfirmed booking").first()).toBeVisible();

  // Confirm the seeded booking request.
  await page.getByRole("button", { name: "Confirm" }).first().click();
  await expect(page.getByText("Confirmed").first()).toBeVisible();

  await page.getByRole("button", { name: "New meeting" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Title" }).fill("Test call");
  await fillDate(dialog.getByRole("group", { name: "Date" }), "2027-01-05");
  await fillTime(dialog.getByRole("group", { name: "Time" }), "14:30");
  await dialog.getByRole("button", { name: "Save meeting" }).click();
  await expect(page.getByText("Test call").first()).toBeVisible();
});

test("availability tab lists booking pages and the public page books a slot", async ({ page }) => {
  await openSample(page, "/meet");
  await page.getByRole("button", { name: /Availability/ }).click();
  await expect(page.getByText("/meet/konzultace")).toBeVisible();
  await expect(page.getByText("/meet/hovor")).toBeVisible();

  await page.goto("/meet/konzultace");
  await expect(page.getByText("Pick a slot")).toBeVisible();
  // Walk forward a day at a time until the rule exposes free slots.
  const chips = page.locator("button", { hasText: /^\d{2}:\d{2}$/ });
  for (let i = 1; i <= 31; i++) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    const iso = d.toISOString().slice(0, 10);
    await fillDate(page.getByRole("group", { name: "Pick a day" }), iso);
    if (await chips.count() > 0) break;
  }
  await expect(chips.first()).toBeVisible({ timeout: 10_000 });
  await chips.first().click();
  await page.getByRole("textbox", { name: "Name" }).fill("Eva Nováková");
  await page.getByRole("textbox", { name: "Email" }).fill("eva.novakova@example.com");
  await page.getByRole("button", { name: "Send request" }).click();
  await expect(page.getByText("Your consultation —")).toBeVisible();
});

async function waitForServiceWorker(page: Page) {
  await page.waitForFunction(async () => {
    await navigator.serviceWorker.ready;
    return !!navigator.serviceWorker.controller;
  });
}

test("opens the Meetings workspace offline", async ({ page, context }) => {
  await openSample(page, "/meet");
  await expect(page.getByText("Call – Studio Nova")).toBeVisible();
  await waitForServiceWorker(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Meetings" })).toBeVisible();
  await expect(page.getByText("Call – Studio Nova")).toBeVisible();
});
