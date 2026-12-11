import { expect, test, type Page } from "@playwright/test";
import { fillDate, fillTime } from "./date";


async function openSample(page: Page, path: string) {
  await page.goto(path);
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
}

test.describe("manual meetings around daylight saving", () => {
  test.use({ locale: "en-GB", timezoneId: "Europe/Prague" });

  test("does not silently move a meeting entered in the skipped spring hour", async ({ page }) => {
    await page.clock.install({ time: new Date("2027-03-27T11:00:00.000Z") });
    await page.goto("/tasks");
    await page.getByRole("button", { name: "Start empty", exact: true }).click();
    const taskInput = page.getByRole("textbox", { name: "Add a task…" });
    await taskInput.fill("Date-only DST fixture");
    await taskInput.press("Enter");
    const task = page.getByRole("button", { name: /^Date-only DST fixture/ });
    await task.click();
    const taskDialog = page.getByRole("dialog");
    await fillDate(taskDialog.getByLabel("Due date"), "2027-03-28");
    await page.keyboard.press("Escape");

    await page.goto("/meet");
    await page.getByRole("button", { name: "New meeting", exact: true }).first().click();

    const dialog = page.getByRole("dialog", { name: "New meeting" });
    await dialog.getByLabel("Title").fill("DST gap fixture");
    await fillDate(dialog.getByRole("group", { name: "Date" }).first(), "2027-03-28");
    await fillTime(dialog.getByRole("group", { name: "Time" }).first(), "02:30");
    await expect(dialog.getByRole("alert")).toHaveText("This local time does not exist because the clocks move forward. Choose another time.");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Save meeting" })).toBeDisabled();
    await fillTime(dialog.getByRole("group", { name: "Time" }).first(), "03:30");
    await expect(dialog.getByRole("alert")).toHaveCount(0);
    await dialog.getByRole("button", { name: "Save meeting" }).click();
    await expect(page.getByText("Meeting saved", { exact: true })).toBeVisible();

    await page.goto("/calendar");
    const calendar = page.getByTestId("unified-calendar");
    await calendar.locator('[data-day="2027-03-28"]').click();
    const detail = page.getByTestId("calendar-day-detail");
    await expect(detail.getByText("Date-only DST fixture")).toBeVisible();
    await expect(detail.getByText("DST gap fixture")).toBeVisible();
    await expect(detail).toContainText("03:30");
  });
});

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

test("a clean guest can recover when a republish shortens the booking dates", async ({ page }) => {
  const origin = "https://booking-fixture.example";
  test.skip(process.env.NEXT_PUBLIC_SUPABASE_URL !== origin, "Build with the booking fixture configuration from CI.");
  const first = "2027-01-04";
  const last = "2027-01-06";
  const time = (day: string) => `${day}T08:00:00.000Z`;
  const uuid = "40b032a7-96fb-4317-8d6e-7455669684b1";
  let republished = false;
  await page.route(`${origin}/rest/v1/rpc/**`, async (route) => {
    const request = route.request();
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST, OPTIONS" };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const args = request.postDataJSON();
    expect(args.p_page).toBe(uuid);
    if (request.url().endsWith("/booking_reserve")) {
      expect(args.p_start).toBe(time(republished ? "2027-01-05" : last));
      const outcome = republished ? "booked" : "taken";
      republished = true;
      return route.fulfill({ json: outcome, headers });
    }
    const maxDay = republished ? "2027-01-05" : last;
    const day = args.p_day ? (args.p_day > maxDay ? maxDay : args.p_day) : first;
    return route.fulfill({ json: { kind: "call", minutes: 30, zone: "Europe/Prague", version: uuid,
      min_day: first, max_day: maxDay, day, slots: [time(day)] }, headers });
  });

  await page.goto(`/meet/fixture--${uuid}`);
  const date = page.getByRole("combobox", { name: "Pick a day" });
  await date.selectOption(last);
  await page.getByRole("button", { name: "09:00" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Guest Example");
  await page.getByRole("textbox", { name: "Email" }).fill("guest@example.com");
  const submit = page.getByRole("button", { name: "Send request" });
  await submit.click();
  const booking = page.getByRole("main");
  await expect(booking.getByRole("alert")).toContainText("That slot is no longer available");
  await expect(date).toHaveValue("2027-01-05");
  await page.getByRole("button", { name: "09:00" }).click();
  await submit.click();
  await expect(booking.getByRole("status")).toContainText("Request received");
  await expect(booking.getByRole("status")).toContainText("no email is sent automatically");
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
