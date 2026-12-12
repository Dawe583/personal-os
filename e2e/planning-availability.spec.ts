import { expect, test, type Page } from "@playwright/test";

test.use({ locale: "en-US", timezoneId: "Europe/Prague", viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ baseURL, context, page }) => {
  const origin = new URL(baseURL!).origin;
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith("/api/")) return route.fulfill({ json: { quotes: [], errors: [] } });
    return route.continue();
  });
  await page.clock.setFixedTime(new Date("2026-12-10T09:05:00+01:00"));
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
});

const calendar = (events: string[]) => ["BEGIN:VCALENDAR", "VERSION:2.0", ...events, "END:VCALENDAR"].join("\r\n");

async function subscribe(page: Page) {
  await page.getByTestId("calendar-feeds").click();
  const editor = page.getByRole("dialog");
  await editor.getByRole("textbox", { name: "iCal address" }).fill("https://calendar.example.com/studio.ics");
  await editor.getByRole("textbox", { name: "Name" }).fill("Studio calendar");
  await editor.getByRole("button", { name: "Subscribe" }).click();
  await expect(editor.getByText("Studio calendar", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
}

async function openRadar(page: Page) {
  const radar = page.getByTestId("smart-radar");
  const more = radar.getByRole("button", { name: /^Show \d+ more$/ });
  if (await more.count()) await more.click();
  await radar.getByRole("button", { name: /^Plan / }).first().click();
  return page.getByRole("dialog", { name: "Add to day plan" });
}

test("all-day holds and informational events affect load and both pickers consistently", async ({ page, context }) => {
  await context.route("**/api/calendar/feed", (route) => route.fulfill({
    contentType: "text/calendar",
    body: calendar([
      "BEGIN:VEVENT", "UID:offsite", "SUMMARY:Offsite", "DTSTART;VALUE=DATE:20261210", "END:VEVENT",
      "BEGIN:VEVENT", "UID:free", "SUMMARY:Office", "DTSTART:20261211T080000", "DTEND:20261211T120000", "TRANSP:TRANSPARENT", "END:VEVENT",
    ]),
  }));
  await subscribe(page);
  await expect(page.getByTestId("day-load")).toContainText("free 0 min");
  await page.getByTestId("daily-brief").getByRole("button", { name: "Find a time" }).click();
  await expect(page.getByRole("dialog")).toContainText("No opening left today");
  await page.keyboard.press("Escape");
  const plan = await openRadar(page);
  await expect(plan.getByRole("combobox")).toHaveValue("2026-12-11");
  await expect(plan.getByTestId("radar-plan-slot")).toContainText("08:00–08:30");
  await page.keyboard.press("Escape");
  await page.getByTestId("day-timeline").getByRole("button", { name: "Next day" }).click();
  await expect(page.getByTestId("timeline-event")).toContainText("Office");
  // The sample data already has one 30-minute meeting tomorrow.
  await expect(page.getByTestId("day-load")).toContainText("free 8 h 30 min");
});

test("Radar rechecks before saving offline and requires an explicit unscheduled choice", async ({ page, context }) => {
  await context.route("**/api/calendar/feed", (route) => route.fulfill({ contentType: "text/calendar", body: calendar([]) }));
  await subscribe(page);
  const plan = await openRadar(page);
  const save = plan.getByRole("button", { name: "Add task to plan" });
  await expect(plan.getByTestId("radar-plan-slot")).toContainText("09:15–09:45");
  await plan.getByRole("textbox", { name: "Task title" }).fill("Recheck availability");
  await context.setOffline(true);
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
  await save.click();
  await expect(plan.getByTestId("radar-plan-slot")).toContainText("verify your calendar");
  await expect(save).toBeDisabled();
  await expect(plan.getByRole("button", { name: "Check again" })).toBeDisabled();
  await expect(page.getByTestId("timeline-task")).toHaveCount(0);
  await plan.getByRole("checkbox", { name: "Add without a time" }).check();
  await save.click();
  await expect(plan).toBeHidden();
  await expect(page.getByTestId("timeline-tray")).toContainText("Recheck availability");
  await expect(page.getByTestId("timeline-task")).toHaveCount(0);
});

for (const flow of ["priority", "Radar"]) {
  test(`${flow} refreshes a failed or stale feed and only schedules after confirmation`, async ({ page, context }) => {
    let calls = 0;
    await context.route("**/api/calendar/feed", (route) => {
      calls++;
      if (calls === 2) return route.fulfill({ status: 503, json: { error: "unreachable" } });
      return route.fulfill({ contentType: "text/calendar", body: calendar(calls === 1 ? [] : [
        "BEGIN:VEVENT", "UID:late", "SUMMARY:Delayed handover",
        "DTSTART:20261210T090000", "DTEND:20261210T110001", "END:VEVENT",
      ]) });
    });
    await subscribe(page);
    await page.clock.setFixedTime(new Date("2026-12-10T09:21:00+01:00"));
    const priority = flow === "priority";
    if (priority) await page.getByTestId("daily-brief").getByRole("button", { name: "Find a time" }).click();
    const dialog = priority ? page.getByRole("dialog", { name: "Schedule this priority" }) : await openRadar(page);
    const retry = dialog.getByRole("button", { name: "Check again" });
    await retry.click();
    await expect.poll(() => calls).toBe(2);
    await expect(dialog).toContainText("verify your calendar");
    await retry.click();
    await expect.poll(() => calls).toBe(3);
    await expect(dialog).toContainText(/11:15\s*–\s*11:45/);
    await expect(page.getByTestId("timeline-task")).toHaveCount(0);
    await dialog.getByRole("button", { name: priority ? "Schedule" : "Add task to plan", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId("timeline-task")).toContainText("11:15–11:45");
  });
}
