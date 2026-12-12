import { expect, test, type Page } from "@playwright/test";

test.use({ locale: "en-US", timezoneId: "Europe/Prague", contextOptions: { reducedMotion: "reduce" } });

test.beforeEach(async ({ baseURL, context }) => {
  const origin = new URL(baseURL!).origin;
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith("/api/")) return route.fulfill({ json: { quotes: [], errors: [] } });
    return route.continue();
  });
});

async function openDay(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.clock.setFixedTime(new Date("2026-12-10T09:05:00+01:00"));
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await expect(page.getByTestId("daily-brief")).toBeVisible();
}

for (const width of [320, 1440]) {
  test(`books the current priority only on confirmation and supports Undo at ${width}px`, async ({ page }) => {
    await openDay(page, width);
    const brief = page.getByTestId("daily-brief");
    const plan = brief.getByRole("button", { name: "Find a time", exact: true });
    const blocks = page.getByTestId("timeline-task");
    const dialog = page.getByRole("dialog", { name: "Schedule this priority" });
    await expect(brief).toContainText("Tour the Personal OS modules");
    await plan.press("Enter");
    await expect(dialog).toContainText("30 min");
    await expect(blocks).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(plan).toBeFocused();
    await expect(blocks).toHaveCount(0);
    await plan.click();
    const options = dialog.getByRole("radio");
    await expect(options).toHaveCount(3);
    await options.nth(1).check();
    await expect(options.nth(1)).toBeChecked();
    const selected = await options.nth(1).getAttribute("value");
    await dialog.getByRole("button", { name: "Schedule", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(blocks).toHaveCount(1);
    await expect(blocks).toContainText(selected!);
    await expect(brief).toContainText(selected!);
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(blocks).toHaveCount(0);
    await expect(plan).toBeVisible();
    await brief.getByRole("button", { name: "Start focus", exact: true }).click();
    await expect(page.locator("#focus-timer")).toBeFocused();
    await expect(brief.getByRole("button", { name: "View timer" })).toBeVisible();
    await expect(page.locator("#focus-timer")).toContainText("Tour the Personal OS modules");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  });
}

test("refuses a stale slot and never books an expired workday", async ({ page }) => {
  await openDay(page, 390);
  await page.getByTestId("daily-brief").getByRole("button", { name: "Find a time" }).click();
  const dialog = page.getByRole("dialog", { name: "Schedule this priority" });
  await expect(dialog.getByRole("radio").first()).toBeChecked();
  await page.clock.setFixedTime(new Date("2026-12-10T17:01:00+01:00"));
  await dialog.getByRole("button", { name: "Schedule", exact: true }).click();
  await expect(dialog).toContainText("No opening left today");
  await expect(page.getByTestId("timeline-task")).toHaveCount(0);
});

test("the day strip and date selector stay in sync across a week", async ({ page }) => {
  await openDay(page, 390);
  const agenda = page.getByRole("region", { name: "Today and the next 7 days" });
  const days = agenda.getByRole("radiogroup").getByRole("radio");
  await expect(days).toHaveCount(8);
  await days.first().focus();
  await page.keyboard.press("End");
  await expect(days.last()).toBeChecked();
  await expect(agenda.getByLabel("Agenda day", { exact: true })).toHaveValue("2026-12-17");
  await agenda.getByLabel("Agenda day", { exact: true }).selectOption("2026-12-10");
  await expect(days.first()).toBeChecked();
  await expect.poll(() => days.first().evaluate((el) => {
    const rail = el.parentElement!.getBoundingClientRect();
    const button = el.getBoundingClientRect();
    return button.left >= rail.left && button.right <= rail.right;
  })).toBe(true);
  await expect(agenda).toContainText("Pay the insurance");
});

test("opens the selected recent note offline and keeps it open on reload", async ({ page, context }) => {
  await openDay(page, 390);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
  await page.reload(); // Start without any in-memory route prefetched while online.
  await page.getByRole("link", { name: /^Weekly review / }).click();
  const title = page.getByRole("textbox", { name: "Note title" });
  await expect(title).toHaveValue("Weekly review");
  await page.reload();
  await expect(title).toHaveValue("Weekly review");
});

test("restores a confirmed block offline and keeps existing deadlines intact", async ({ page, context }) => {
  await openDay(page, 390);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const brief = page.getByTestId("daily-brief");
  await context.setOffline(true);
  await brief.getByRole("button", { name: "Find a time" }).click();
  const dialog = page.getByRole("dialog", { name: "Schedule this priority" });
  await expect(dialog.getByRole("radio").first()).toHaveValue("09:15");
  await dialog.getByRole("button", { name: "Schedule", exact: true }).click();
  await expect(brief.getByRole("button", { name: "Edit scheduled task at 09:15" })).toBeVisible();
  await expect(page.getByTestId("timeline-task")).toHaveCount(1);
  await page.reload();
  await expect(brief.getByRole("button", { name: "Edit scheduled task at 09:15" })).toBeVisible();
  await expect(page.getByTestId("timeline-task")).toContainText("09:15–09:45");
  await expect(brief.getByRole("button", { name: "Find a time" })).toHaveCount(0);
});

test("keeps the first-run checklist under both planning panels and offers the first priority", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty" }).click();
  const brief = page.getByTestId("daily-brief");
  const steps = page.getByTestId("first-steps-card");
  const timer = page.locator("#focus-timer");
  await expect(steps.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
  const width = (await brief.boundingBox())!.width + (await timer.boundingBox())!.width;
  expect((await steps.boundingBox())!.width).toBeGreaterThanOrEqual(width);
  await brief.getByRole("button", { name: "Add a task", exact: true }).click();
  const task = page.getByRole("dialog").getByRole("textbox", { name: "What needs to be done?" });
  await task.fill("Draft the first chapter");
  await task.press("Enter");
  await brief.getByRole("button", { name: "Choose a priority" }).click();
  await page.getByRole("menuitem", { name: "Draft the first chapter" }).click();
  await expect(brief.getByRole("heading")).toHaveText("Draft the first chapter");
  await page.goto("/people");
  const contacts = page.getByTestId("people-contacts");
  await contacts.getByRole("button", { name: "Add contact" }).click();
  await contacts.getByLabel("Name").fill("Sample Studio");
  await contacts.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByTestId("people-detail")).toContainText("Sample Studio");
  await page.goto("/");
  await expect(steps.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "25");
});

test("keeps the dashboard and active date inside the page across responsive changes", async ({ page }) => {
  await openDay(page, 390);
  for (const width of [1024, 768, 1280, 320, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => document.fonts.ready);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    const group = page.getByRole("radiogroup", { name: "Timer length" });
    const presets = group.getByRole("radio");
    const rows = await presets.evaluateAll((items) => items.map((item) => item.getBoundingClientRect().top));
    expect(new Set(rows).size).toBe(1);
    expect(await group.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  }
});

test("honours an opening that is still free after the first suggestion expires", async ({ page }) => {
  await openDay(page, 390);
  await page.getByTestId("daily-brief").getByRole("button", { name: "Find a time" }).click();
  const dialog = page.getByRole("dialog", { name: "Schedule this priority" });
  await dialog.getByRole("radio").nth(1).check();
  await page.clock.setFixedTime(new Date("2026-12-10T09:17:00+01:00"));
  await dialog.getByRole("button", { name: "Schedule", exact: true }).click();
  await expect(page.getByTestId("timeline-task")).toContainText("10:15–10:45");
});

test("respects calendar holds and never schedules against an unverified feed", async ({ page, context }) => {
  await context.route("**/api/calendar/feed", (route) => route.fulfill({
    contentType: "text/calendar",
    body: ["BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT", "UID:mock", "SUMMARY:Studio time",
      "DTSTART:20261210T090000", "DTEND:20261210T110000", "END:VEVENT", "END:VCALENDAR"].join("\r\n"),
  }));
  await openDay(page, 390);
  await page.getByTestId("calendar-feeds").click();
  const editor = page.getByRole("dialog");
  await editor.getByRole("textbox", { name: "iCal address" }).fill("https://calendar.example.com/studio.ics");
  await editor.getByRole("textbox", { name: "Name" }).fill("Studio calendar");
  await editor.getByRole("button", { name: "Subscribe" }).click();
  await expect(editor.getByText("Studio calendar")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByTestId("daily-brief").getByRole("button", { name: "Find a time" }).click();
  const dialog = page.getByRole("dialog", { name: "Schedule this priority" });
  await expect(dialog.getByRole("radio").first()).toHaveValue("11:00");
  await context.setOffline(true);
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
  await dialog.getByRole("button", { name: "Schedule", exact: true }).click();
  await expect(dialog.getByRole("status")).toContainText("calendar");
  await expect(dialog.getByRole("radio")).toHaveCount(0);
  await expect(page.getByTestId("timeline-task")).toHaveCount(0);
});

test("the day print and greeting update together on return to the dashboard", async ({ page }) => {
  await openDay(page, 390);
  await expect(page.getByRole("heading", { name: "Good morning", exact: true })).toBeVisible();
  await expect(page.locator(".print-sky circle")).toHaveCount(1);
  await page.clock.setFixedTime(new Date("2026-12-10T18:05:00+01:00"));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByRole("heading", { name: "Good evening", exact: true })).toBeVisible();
  await expect(page.locator(".print-sky circle")).toHaveCount(0);
});
