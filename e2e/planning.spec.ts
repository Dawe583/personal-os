import { expect, test } from "@playwright/test";
import { addDays, dayKey } from "../src/lib/dates";
import { nextMonday } from "../src/features/today/reflection";

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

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
  await expect(capture.getByLabel("Due date")).toHaveValue(planned);
  const draft = capture.getByRole("textbox", { name: "What needs to be done?" });
  await draft.fill("Review field notes");
  await draft.press("Enter");
  await agenda.getByRole("button", { name: /Review field notes/ }).click();
  const task = page.getByRole("dialog");
  await task.getByLabel("Due date").fill(today);
  await page.keyboard.press("Escape");
  await expect(agenda.getByRole("button", { name: /Review field notes/ })).toHaveCount(0);
  await day.selectOption(today);
  await agenda.getByRole("button", { name: "Make it a priority for today" }).click();
  await expect(agenda.getByRole("button", { pressed: true })).toHaveCount(1);
  await agenda.getByRole("button", { name: "Start Focus: Review field notes" }).press("Enter");
  const focus = page.getByRole("region", { name: "Focus", exact: true });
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
  await expect(capture.getByLabel("Due date")).toHaveValue(nextMonday(today));
  await draft.fill("File research takeaways");
  await draft.press("Enter");
  await page.goto("/");
  await day.selectOption(nextMonday(today));
  await expect(agenda.getByRole("button", { name: /File research takeaways/ })).toBeVisible();
  await page.getByRole("button", { name: "Daily note" }).click();
  await expect(page.getByRole("textbox", { name: "Note title" })).toHaveValue(`Daily note ${today}`);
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
