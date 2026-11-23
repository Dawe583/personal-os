import { expect, test } from "@playwright/test";
import { addDays, dayKey } from "../src/lib/dates";
import { nextMonday } from "../src/features/today/reflection";
import { dateValue, fillDate , fmtDate } from "./date";

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test("announces the Focus timer state without waiting for a transition", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty" }).click();
  const focus = page.getByRole("region", { name: "Focus timer", exact: true });
  await expect(focus).toHaveCSS("opacity", "1");
  const status = focus.getByRole("status");
  await expect(status).toHaveText("Ready when you are");
  await focus.getByRole("button", { name: "Start", exact: true }).click();
  await expect(status).toHaveText("Deep work in progress");
  await focus.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(status).toHaveText("Paused");
});

test("plans from capture, starts linked Focus and writes an offline weekly review", async ({ page, context }) => {
  const time = new Date("2026-11-21T12:00:00");
  await page.clock.install({ time });
  const today = dayKey(time);
  const planned = addDays(today, 4);
  await context.route("**/api/market/quotes?*", (route) => route.fulfill({ json: { quotes: [], errors: [] } }));
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);

  const agenda = page.getByRole("region", { name: "Today and the next 7 days" });
  const day = agenda.getByLabel("Agenda day");
  await day.selectOption(planned);
  await agenda.getByRole("button", { name: "Task", exact: true }).click();
  const capture = page.getByRole("dialog", { name: "Quick capture" });
  await expect(dateValue(capture.getByLabel("Due date"))).toContainText(fmtDate(planned));
  const draft = capture.getByRole("textbox", { name: "What needs to be done?" });
  await draft.fill("Review field notes");
  await draft.press("Enter");
  const plannedTask = agenda.getByRole("button", { name: /^Review field notes/ });
  await plannedTask.click();
  const task = page.getByRole("dialog");
  await fillDate(task.getByLabel("Due date"), today);
  await page.keyboard.press("Escape");
  await expect(plannedTask).toHaveCount(0);
  await day.selectOption(today);
  await agenda.getByRole("button", { name: "Make it a priority for today" }).click();
  await expect(agenda.getByRole("button", { pressed: true })).toHaveCount(1);
  await agenda.getByRole("button", { name: "Start Focus: Review field notes" }).press("Enter");
  const focus = page.getByRole("region", { name: "Focus timer", exact: true });
  await expect(focus.getByText("Deep work in progress")).toBeVisible();
  await expect(focus.getByText("Review field notes")).toBeVisible();
  await page.clock.fastForward("25:01");
  await expect(page.getByText("Focus session complete", { exact: true })).toBeVisible();
  await agenda.getByRole("checkbox", { name: "Mark as done" }).click();
  await page.getByRole("button", { name: "Weekly review" }).click();
  const review = page.getByRole("textbox", { name: "Note text" });
  await expect(review).toHaveValue(/Review field notes/);
  await expect(review).toHaveValue(/Focus sessions: 1 · 25 min/);
  await page.getByRole("button", { name: "Add an action for next week" }).click();
  await expect(dateValue(capture.getByLabel("Due date"))).toContainText(fmtDate(nextMonday(today)));
  await draft.fill("File research takeaways");
  await draft.press("Enter");
  await page.goto("/");
  await day.selectOption(nextMonday(today));
  await expect(agenda.getByRole("button", { name: /^File research takeaways/ })).toBeVisible();
  await page.getByRole("button", { name: "Daily note" }).click();
  await expect(page.getByRole("textbox", { name: "Note title" })).toHaveValue(`Daily note ${today}`);
  await page.goto("/tasks");
  const nextWeek = page.locator("section").filter({ has: page.getByRole("heading", { name: "Next 7 days 1", exact: true }) });
  await expect(nextWeek.getByRole("button", { name: /^File research takeaways/ })).toBeVisible();
});

test("pins a custom ticker and shows its last-known quote after offline reload", async ({ page, context }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("personal-os:finance:v1")) return;
    localStorage.setItem("personal-os:finance:v1", JSON.stringify({ version: 0, state: {
      custom: [{ id: "AMD", name: "Advanced Micro Devices", assetClass: "stock", exchange: "NASDAQ" }],
    } }));
  });
  await context.route("**/api/market/quotes?*", (route) => {
    const ids = new URL(route.request().url()).searchParams.get("symbols")?.split(",") ?? [];
    const asOf = new Date().toISOString();
    return route.fulfill({ json: { asOf, errors: [], quotes: ids.map((id) => ({
      id, price: 123.45, changePct: 1, changeBasis: "previousClose", currency: "USD", spark: [], asOf, stale: false, ageSeconds: 0,
    })) } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty" }).click();
  await expect(page.getByRole("link", { name: /S&P 500/ })).toBeVisible();
  await page.getByRole("button", { name: "Customize tickers" }).click();
  const pins = page.getByRole("dialog", { name: "Customize tickers" });
  await pins.getByRole("checkbox", { name: /Advanced Micro Devices/ }).check();
  await pins.getByRole("button", { name: "Done" }).click();
  const amd = page.getByRole("link", { name: /Advanced Micro Devices/ });
  await expect(amd).toContainText("Recent");
  await expect(page.getByRole("link", { name: /S&P 500/ })).toHaveCount(0);
  await page.waitForFunction(() => navigator.serviceWorker.controller && localStorage.getItem("personal-os:today-quotes:v1")?.includes('"AMD"'));
  await context.setOffline(true);
  await page.reload();
  await expect(amd).toContainText("123.45");
  await expect(amd).toContainText("Last known");
  await page.getByRole("button", { name: "Customize tickers" }).click();
  await pins.getByRole("checkbox", { name: /AMD/ }).uncheck();
  await pins.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("link", { name: /S&P 500/ })).toBeVisible();
});

test("keeps an alert armed on an old price and triggers it on a fresh quote", async ({ page, context }) => {
  let ageSeconds = 600;
  await context.route("**/api/market/quotes?*", (route) => {
    const asOf = new Date(Date.now() - ageSeconds * 1000).toISOString();
    return route.fulfill({ json: { asOf, errors: [], quotes: [
      { id: "AAPL", name: "Apple", assetClass: "stock", price: 123.45, changePct: 1, changeBasis: "previousClose", currency: "USD", spark: [], asOf, stale: false, ageSeconds },
    ] } });
  });
  await page.goto("/finance");
  await page.getByRole("button", { name: "Start empty" }).click();
  await page.locator("#finance-alerts").getByRole("button", { name: "Add alert" }).first().click();
  const dialog = page.getByRole("dialog", { name: "New price alert" });
  await dialog.getByLabel("Instrument").selectOption("AAPL");
  await dialog.getByLabel("Target price").fill("100");
  await expect(dialog.getByText("Last price 123.45 USD")).toBeVisible();
  await expect(dialog.getByText(/fires right away/)).toHaveCount(0);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Alert for AAPL is set")).toBeVisible();
  const alerts = page.getByRole("list", { name: "Price alerts" });
  await expect(alerts.getByText("Watching", { exact: true })).toHaveCount(1);
  ageSeconds = 0;
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(alerts.getByText(/^Hit 123\.45/)).toBeVisible();
});
