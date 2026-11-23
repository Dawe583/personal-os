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

test("adds a vehicle and a trip, kept across an offline reload", async ({ page, context }) => {
  await openEmpty(page, "/trips");
  await expect(page.getByText("Add a vehicle first.").first()).toBeVisible();

  await page.getByRole("button", { name: "New vehicle" }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Name" }).fill("Octavia test");
  await dialog.getByRole("textbox", { name: "Plate" }).fill("5AB 1234");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Octavia test").first()).toBeVisible();

  await page.getByRole("button", { name: "New trip" }).first().click();
  dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "From" }).fill("Brno");
  await dialog.getByRole("textbox", { name: "To" }).fill("Praha");
  await dialog.getByRole("textbox", { name: "Kilometres" }).fill("205");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Brno → Praha")).toBeVisible();

  await page.goto("/trips");
  await waitForServiceWorker(page);
  await page.goto("/trips");
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText("Brno → Praha")).toBeVisible();
});

test("sample data shows vehicles, logbook and the year summary", async ({ page }) => {
  await openSample(page, "/trips");
  await expect(page.getByTestId("vehicle-veh-demo-1")).toBeVisible();
  await expect(page.getByText("3SB 4567")).toBeVisible();
  await expect(page.getByText("Brno → Praha – Studio Nova").first()).toBeVisible();
  await expect(page.getByText("Business km", { exact: false }).first()).toBeVisible();
  await expect(page.getByText("Mileage write-off")).toBeVisible();
});
