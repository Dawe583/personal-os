import { expect, test, type Page } from "@playwright/test";

async function open(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  const radar = page.getByTestId("smart-radar");
  await expect(radar.getByTestId("radar-item").first()).toBeVisible();
  return radar;
}

test("gathers signals from several modules and filters them by urgency", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const radar = await open(page);
  const filters = radar.getByRole("radiogroup", { name: "Filter by urgency" });
  const soon = filters.getByRole("radio", { name: /^This week/ });
  await soon.click();
  await expect(soon).toHaveAttribute("aria-checked", "true");
  await expect(radar.locator('[data-testid="radar-item"]:not([data-urgency="soon"])')).toHaveCount(0);
  await expect(radar.locator('[data-testid="radar-item"][data-urgency="soon"]').first()).toBeVisible();
  await filters.getByRole("radio", { name: /^All/ }).click();
  const tiles = await radar.locator("[data-module-tone]").count();
  expect(tiles).toBeGreaterThan(2);
});

test("marks an item done and snoozes another, with undo, and remembers it after reload", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const radar = await open(page);
  const items = radar.getByTestId("radar-item");
  const target = items.filter({ has: page.getByRole("button", { name: /^Mark .+ done$/ }) }).first();
  const title = (await target.locator("p").first().textContent())!;
  await target.getByRole("button", { name: /^Mark .+ done$/ }).click();
  await expect(radar.getByTestId("radar-item").filter({ hasText: title })).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(radar.getByTestId("radar-item").filter({ hasText: title })).toHaveCount(1);

  const next = items.filter({ has: page.getByRole("button", { name: /^Snooze / }) }).first();
  const snoozed = (await next.locator("p").first().textContent())!;
  await next.getByRole("button", { name: /^Snooze / }).click();
  await page.getByRole("menuitem", { name: "Tomorrow" }).click();
  await expect(radar.getByTestId("radar-item").filter({ hasText: snoozed })).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("smart-radar").getByTestId("radar-item").first()).toBeVisible();
  await expect(page.getByTestId("smart-radar").getByTestId("radar-item").filter({ hasText: snoozed })).toHaveCount(0);
});

test("jumps to the module through the offline shell", async ({ page, context }) => {
  const radar = await open(page);
  await page.waitForFunction(async () => {
    await navigator.serviceWorker.ready;
    return !!navigator.serviceWorker.controller;
  });
  const link = radar.getByRole("link", { name: /^Open in / }).first();
  const href = (await link.getAttribute("href"))!;
  await context.setOffline(true);
  await link.click();
  await expect(page).toHaveURL(new RegExp(`${href.replace(/[?]/g, "\\?")}$`));
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await context.setOffline(false);
});

test("fits a phone screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const radar = await open(page);
  await radar.scrollIntoViewIfNeeded();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await expect(radar.getByTestId("radar-item").first().getByRole("link", { name: /^Open in / })).toBeInViewport();
});

test("plans a Radar follow-up offline and preserves its source without marking it done", async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 820 });
  await page.clock.setFixedTime(new Date(2026, 10, 24, 7));
  const radar = await open(page);
  const more = radar.getByRole("button", { name: /^Show \d+ more$/ });
  if (await more.count()) await more.click();
  const row = radar.getByTestId("radar-item").filter({ has: page.getByRole("link", { name: "Open in Invoices" }) }).first();
  const source = (await row.getByRole("link", { name: "Open in Invoices" }).getAttribute("href"))!;
  await page.waitForFunction(async () => {
    await navigator.serviceWorker.ready;
    return !!navigator.serviceWorker.controller;
  });
  await context.setOffline(true);
  await row.getByRole("button", { name: /^Plan / }).click();
  const dialog = page.getByRole("dialog", { name: "Add to day plan" });
  await expect(dialog.getByTestId("radar-plan-slot")).toContainText("First free slot:");
  await dialog.getByRole("textbox", { name: "Task title" }).fill("Call about the invoice");
  await dialog.getByRole("button", { name: "Add task to plan" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(row.getByRole("button", { name: /^Mark .+ paid$/ })).toBeVisible();
  await expect(row.getByRole("button", { name: /^Plan / })).toHaveCount(0);
  await page.reload();
  const followUp = page.getByTestId("day-timeline").getByText("Call about the invoice", { exact: true });
  await followUp.click();
  const original = page.getByRole("link", { name: "Open original item" });
  await expect(original).toHaveAttribute("href", source);
  await original.click();
  await expect(page).toHaveURL((url) => url.pathname + url.search === source);
  await page.getByTestId("inv-detail").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText(/^Invoice .+ deleted$/)).toBeVisible();
  await page.goto("/");
  await followUp.click();
  await expect(original).toHaveCount(0);
  await expect(page.getByText("The original item is no longer available on this device.")).toBeVisible();
  await context.setOffline(false);
});

test("offers tomorrow instead of double-booking a busy all-day event", async ({ page, context }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 24, 7));
  await context.route("**/api/calendar/feed", (route) => route.fulfill({ contentType: "text/calendar", body: [
    "BEGIN:VCALENDAR", "VERSION:2.0",
    "BEGIN:VEVENT", "UID:offsite", "SUMMARY:Offsite", "DTSTART;VALUE=DATE:20261124", "END:VEVENT",
    "BEGIN:VEVENT", "UID:holiday", "SUMMARY:Holiday", "DTSTART;VALUE=DATE:20261125", "TRANSP:TRANSPARENT", "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n") }));
  const radar = await open(page);
  await page.getByTestId("calendar-feeds").click();
  const feeds = page.getByRole("dialog");
  await feeds.getByRole("textbox", { name: "iCal address" }).fill("https://calendar.example.com/calendar.ics");
  await feeds.getByRole("textbox", { name: "Name" }).fill("Work calendar");
  await feeds.getByRole("button", { name: "Subscribe" }).click();
  await expect(feeds.getByText("Work calendar", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  const more = radar.getByRole("button", { name: /^Show \d+ more$/ });
  if (await more.count()) await more.click();
  await radar.getByRole("button", { name: /^Plan / }).first().click();
  const plan = page.getByRole("dialog", { name: "Add to day plan" });
  const date = plan.getByRole("combobox");
  await expect(date).toHaveValue("2026-11-25");
  await expect(plan.getByTestId("radar-plan-slot")).toContainText("First free slot");
  await date.selectOption("2026-11-24");
  await expect(plan.getByTestId("radar-plan-slot")).toContainText("No 30-minute slot");
});
