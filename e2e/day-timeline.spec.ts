import { expect, test, type Page } from "@playwright/test";

const SECRET = "https://calendar.example.com/calendar/ical/secret-token-123/basic.ics";

function feed() {
  const d = new Date();
  const day = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  return ["BEGIN:VCALENDAR", "VERSION:2.0",
    "BEGIN:VEVENT", "UID:review", "SUMMARY:Design review", "LOCATION:Studio", `DTSTART:${day}T100000`, `DTEND:${day}T110000`, "END:VEVENT",
    "BEGIN:VEVENT", "UID:offsite", "SUMMARY:Offsite", `DTSTART;VALUE=DATE:${day}`, "END:VEVENT",
    "END:VCALENDAR"].join("\r\n");
}

async function waitForServiceWorker(page: Page) {
  await page.waitForFunction(async () => {
    await navigator.serviceWorker.ready;
    return !!navigator.serviceWorker.controller;
  });
}

async function subscribe(page: Page) {
  await page.context().route("**/api/calendar/feed", (route) => route.fulfill({ contentType: "text/calendar", body: feed() }));
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  const timeline = page.getByTestId("day-timeline");
  await timeline.getByTestId("calendar-feeds").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "iCal address" }).fill(SECRET.replace("https://", "webcal://"));
  await dialog.getByRole("textbox", { name: "Name" }).fill("Work");
  await dialog.getByRole("button", { name: "Subscribe" }).click();
  await expect(dialog.getByText("Work")).toBeVisible();
  await page.keyboard.press("Escape");
  return timeline;
}

test("shows subscribed events and blocks time by dragging a task onto the timeline", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const timeline = await subscribe(page);
  await expect(timeline.getByTestId("timeline-event").filter({ hasText: "Design review" })).toContainText("10:00–11:00");
  await expect(timeline.getByTestId("timeline-all-day")).toContainText("Offsite");

  const chip = timeline.getByTestId("timeline-tray-task").first();
  const title = (await chip.innerText()).split("\n")[0].trim();
  const before = await timeline.getByTestId("timeline-task").count();
  const grid = timeline.getByTestId("timeline-grid");
  await grid.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 300));
  const from = (await chip.boundingBox())!;
  await page.mouse.move(from.x + 20, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(from.x + 30, from.y + 20, { steps: 4 });
  // Aim the dragged card's top edge at 14:00 (the window starts at 07:00, 52px an hour), re-measuring as auto-scroll moves the page.
  let x = from.x + 30, y = from.y + 20;
  for (let i = 0; i < 4; i++) {
    const gap = await page.evaluate(() => {
      const card = document.querySelector("[data-testid=timeline-drag-card]")!.getBoundingClientRect();
      const grid = document.querySelector("[data-testid=day-timeline] [data-testid=timeline-grid]")!.getBoundingClientRect();
      return { dx: grid.left + grid.width / 2 - card.left, dy: grid.top + 7 * 52 - card.top };
    });
    x += gap.dx; y += gap.dy;
    await page.mouse.move(x, y, { steps: 8 });
    await page.waitForTimeout(100);
  }
  await expect(grid.getByText("14:00")).toBeVisible();
  await page.mouse.up();

  await expect(page.getByText("Blocked at 14:00").first()).toBeVisible();
  await expect(timeline.getByTestId("timeline-task")).toHaveCount(before + 1);
  await expect(timeline.getByTestId("timeline-task").filter({ hasText: title })).toContainText("14:00–14:30");

  // The secret address stays out of synced app data and local storage.
  const leaked = await page.evaluate(async (secret) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open("keyval-store"); r.onsuccess = () => resolve(r.result); r.onerror = reject; });
    const store = db.transaction("keyval").objectStore("keyval");
    const [keys, values] = await Promise.all([store.getAllKeys(), store.getAll()].map((r) => new Promise<unknown[]>((resolve) => { r.onsuccess = () => resolve(r.result); })));
    const appData = values.filter((_, i) => keys[i] !== "personal-os:calendar-feeds:v1");
    return JSON.stringify({ ...localStorage }).includes(secret) || JSON.stringify(appData).includes(secret) || !JSON.stringify(values).includes(secret);
  }, "secret-token-123");
  expect(leaked).toBe(false);
});

test("keeps subscribed events offline", async ({ page, context }) => {
  const timeline = await subscribe(page);
  await expect(timeline.getByText("Design review")).toBeVisible();
  await waitForServiceWorker(page);
  await page.goto("/");
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId("day-timeline").getByText("Design review")).toBeVisible();
  await expect(page.getByTestId("calendar-offline")).toBeVisible();
});

test("the feed route refuses plain-HTTP, private and malformed addresses", async ({ request }) => {
  for (const url of ["http://calendar.example.com/secret/basic.ics", "https://127.0.0.1/cal.ics", "http://127.0.0.1/cal.ics", "http://169.254.169.254/latest", "file:///etc/passwd", "intranet/cal.ics", 42]) {
    const res = await request.post("/api/calendar/feed", { data: { url } });
    expect(res.status(), String(url)).toBe(400);
  }
});
