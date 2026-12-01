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

test("local availability rules are not published as guest links", async ({ page, browser }) => {
  await openSample(page, "/meet");
  await page.getByRole("button", { name: /Availability/ }).click();
  await expect(page.getByText("/meet/konzultace")).toBeVisible();
  await expect(page.getByText("/meet/hovor")).toBeVisible();

  await expect(page.getByRole("button", { name: "Copy link" })).toHaveCount(0);
  const url = new URL("/meet/konzultace", page.url()).href;
  const guest = await browser.newPage({ locale: "en-US" });
  try {
    for (const visitor of [page, guest]) {
      await visitor.goto(url);
      await expect(visitor.getByText("This booking page does not exist or is not active.")).toBeVisible();
      await expect(visitor.getByRole("button", { name: "Send request" })).toHaveCount(0);
    }
  } finally {
    await guest.close();
  }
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
