import { expect, test, type Page } from "@playwright/test";

/** Waits until the target and all its ancestors finished their entrance fade, so screenshots are not caught mid-animation. */
async function settled(page: Page, selector: string) {
  await page.waitForFunction((sel) => {
    const target = document.querySelector(sel);
    if (!target) return false;
    for (let el: Element | null = target; el; el = el.parentElement) if (getComputedStyle(el).opacity !== "1") return false;
    return true;
  }, selector);
}

async function waitForServiceWorker(page: Page) {
  await page.waitForFunction(async () => {
    await navigator.serviceWorker.ready;
    return !!navigator.serviceWorker.controller;
  });
}

test("morning plan picks Top 3 with estimates and the timeline counts overload against the workday end", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();

  await page.getByTestId("ritual-morning").click();
  const plan = page.getByTestId("morning-plan");
  await expect(plan.getByText("Needs attention now")).toBeVisible();
  while ((await plan.getByTestId("morning-top3").count()) < 3 && (await plan.getByTestId("morning-candidate").count()) > 0) {
    const before = await plan.getByTestId("morning-top3").count();
    await plan.getByTestId("morning-candidate").first().click();
    await expect(plan.getByTestId("morning-top3")).toHaveCount(before + 1);
  }
  const first = plan.getByTestId("morning-top3").first();
  await first.getByRole("button", { name: "1 h 30 min" }).click();
  await expect(first.getByRole("button", { name: "1 h 30 min" })).toHaveAttribute("aria-pressed", "true");
  await expect(plan).toContainText("Planned");
  await settled(page, "[data-testid=morning-plan]");
  await page.waitForTimeout(300); // let the picked estimate finish its color transition
  await page.screenshot({ path: "test-results/day-planning-morning-desktop.png" });

  await plan.getByTestId("morning-finish").click();
  await expect(page.getByText("Day planned")).toBeVisible();
  await expect(page.getByTestId("ritual-morning")).toHaveAttribute("data-done", "true");

  const load = page.getByTestId("day-load");
  await expect(load).toBeVisible();
  await expect(page.getByTestId("day-timeline").getByTestId("timeline-tray-task").filter({ hasText: "1 h 30 min" })).toHaveCount(1);
  // Ending the workday at 08:00 leaves no room for the unscheduled Top 3.
  const hour = load.getByRole("spinbutton").first();
  await hour.click();
  await page.keyboard.type("08");
  await page.keyboard.type("00");
  await expect(load).toHaveAttribute("data-over", "true");
  await expect(page.getByTestId("day-load-status")).toContainText("Over by");
  await page.getByTestId("day-timeline").evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 80));
  await settled(page, "[data-testid=day-load]");
  await page.screenshot({ path: "test-results/day-planning-timeline-desktop.png" });

  // The chosen end of the workday survives a reload.
  await page.reload();
  await expect(page.getByTestId("day-load")).toHaveAttribute("data-over", "true");
});

test("evening shutdown works offline, moves unfinished work to tomorrow and writes the weekly reflection", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await expect(page.getByTestId("rituals")).toBeVisible();
  await waitForServiceWorker(page);
  await context.setOffline(true);
  await page.reload();

  await page.getByTestId("ritual-evening").click();
  const shutdown = page.getByTestId("evening-shutdown");
  await expect(shutdown.getByText("Move unfinished to tomorrow")).toBeVisible();
  const carried = await shutdown.getByTestId("shutdown-carry").count();
  await shutdown.getByTestId("shutdown-win").fill("Shipped the day plan");
  await settled(page, "[data-testid=evening-shutdown]");
  await page.screenshot({ path: "test-results/day-planning-shutdown-mobile.png" });
  await shutdown.getByTestId("shutdown-save").click();

  await expect(page.getByText("Day closed and written to your weekly review")).toBeVisible();
  await expect(page.getByTestId("ritual-evening")).toHaveAttribute("data-done", "true");
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page).toHaveURL(/\/notes/);
  await expect(page.getByRole("heading", { name: /^Shutdown · / })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Today's win: Shipped the day plan" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: `Moved to tomorrow: ${carried}` }).first()).toBeVisible();

  await page.goto("/");
  await page.getByTestId("rituals").scrollIntoViewIfNeeded();
  await settled(page, "[data-testid=rituals]");
  await page.screenshot({ path: "test-results/day-planning-rituals-mobile.png" });
});
