import { expect, test, type Page } from "@playwright/test";

test.use({ timezoneId: "Europe/Prague" });

test.beforeEach(async ({ baseURL, context }) => {
  const origin = new URL(baseURL!).origin;
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith("/api/")) return route.fulfill({ json: { quotes: [], errors: [] } });
    return route.continue();
  });
  await context.routeWebSocket("**/*", (socket) => socket.close());
});

async function start(page: Page, choice = "Try sample data", width = 390) {
  await page.setViewportSize({ width, height: 844 });
  // Saturday, 23:59 local time, just before the spring clock-change date.
  await page.clock.setFixedTime(new Date("2026-03-28T22:59:30Z"));
  await page.goto("/habits");
  await page.getByRole("button", { name: choice, exact: true }).click();
}

test("a daily check-in carries across Today, linked work and reload, then reverses", async ({ page }) => {
  await start(page);
  const read = page.getByRole("checkbox", { name: "Read 20 minutes", exact: true });
  await expect(read).not.toBeChecked();
  await expect(read).toBeInViewport();
  await expect(page.getByRole("checkbox", { name: "Meditation", exact: true })).toHaveCount(0);
  await expect(page.getByText("Next: Monday", { exact: true })).toBeVisible();
  await read.press("Space");
  await expect(read).toBeFocused();
  await expect(page.getByText("1 of 3 done today", { exact: true })).toBeVisible();
  await page.goto("/");
  await expect(read).toBeChecked();
  await page.goto("/goals?goal=g1");
  await expect(page.getByTestId("goal-work").getByRole("link", { name: /Read 20 minutes/ })).toContainText("Done today");
  await page.goto("/habits");
  await expect(read).toBeChecked();
  await read.click();
  await page.reload();
  await expect(read).not.toBeChecked();
  await expect(page.getByText("0 of 3 done today", { exact: true })).toBeVisible();
});

test("crossing local midnight marks two distinct dates without changing the prior day", async ({ page }) => {
  await start(page, "Start empty", 320);
  await page.getByRole("button", { name: "New habit", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "New habit" });
  await dialog.getByLabel("Name", { exact: true }).fill("Evening walk");
  await dialog.getByLabel("Name", { exact: true }).press("Enter");
  const walk = page.getByRole("checkbox", { name: "Evening walk", exact: true });
  await walk.click();
  await expect(page.getByText("All done for today", { exact: true })).toBeVisible();
  await page.clock.setFixedTime(new Date("2026-03-28T23:01:00Z")); // Sunday 00:01 in Prague
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(walk).not.toBeChecked();
  await walk.click();
  await page.getByRole("radio", { name: "Today", exact: true }).press("ArrowRight");
  await expect(page.getByRole("radio", { name: "This week" })).toBeChecked();
  const saturday = page.getByRole("checkbox", { name: /Evening walk.*28 Mar/ });
  const sunday = page.getByRole("checkbox", { name: /Evening walk.*29 Mar/ });
  await expect(page.getByRole("checkbox", { name: /Evening walk.*27 Mar/ })).toBeDisabled();
  await expect(saturday).toBeChecked();
  await expect(sunday).toBeChecked();
  await sunday.click();
  await expect(saturday).toBeChecked();
  await page.reload();
  await expect(walk).not.toBeChecked();
  await page.getByRole("radio", { name: "This week" }).click();
  await expect(saturday).toBeChecked();
  await expect(sunday).not.toBeChecked();
});

test("the week has seven separate targets and protects future and rest dates", async ({ page }) => {
  await start(page, "Try sample data", 320);
  await page.getByRole("radio", { name: "This week" }).click();
  const week = page.getByRole("checkbox", { name: /^Morning movement,/ });
  await expect(week).toHaveCount(7);
  await expect(week.last()).toBeDisabled();
  await expect(page.getByRole("checkbox", { name: /Meditation.*28 Mar/ })).toBeDisabled();
  for (const width of [320, 390, 768, 1024, 1440, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await week.first().scrollIntoViewIfNeeded();
    const metrics = await week.evaluateAll((items) => items.map((item) => {
      const box = item.getBoundingClientRect();
      const covered = [box.left + 1, box.right - 1].some((x) =>
        document.elementFromPoint(x, box.top + box.height / 2)?.closest("button") !== item);
      return { width: box.width, height: box.height, covered };
    }));
    for (const cell of metrics) {
      expect(cell.width).toBeGreaterThanOrEqual(40);
      expect(cell.height).toBeGreaterThanOrEqual(40);
      expect(cell.covered).toBe(false);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  }
  const before = await Promise.all((await week.all()).map((item) => item.isChecked()));
  await week.nth(1).click({ position: { x: 1, y: 22 } });
  const after = await Promise.all((await week.all()).map((item) => item.isChecked()));
  expect(after).toEqual(before.map((checked, i) => i === 1 ? !checked : checked));
});

test("a rest-only day is not completion; canceling deletion keeps the habit", async ({ page }) => {
  await start(page, "Start empty");
  await page.getByRole("button", { name: "New habit", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "New habit" });
  await dialog.getByLabel("Name", { exact: true }).fill("Workday walk");
  await dialog.getByRole("button", { name: "Sat", exact: true }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("No habits scheduled today", { exact: true })).toBeVisible();
  await expect(page.getByText("Next: Tomorrow", { exact: true })).toBeVisible();
  await page.getByRole("group", { name: "Workday walk" }).getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  const confirmation = page.getByRole("dialog", { name: "Delete habit?" });
  await expect(confirmation).toContainText("Workday walk");
  await confirmation.getByRole("button", { name: "Cancel" }).click();
  await page.reload();
  await expect(page.getByRole("group", { name: "Workday walk" })).toBeVisible();
});

test.describe("Czech habit check-ins", () => {
  test.use({ locale: "cs-CZ" });

  test("keeps labels visible in both views at 320px", async ({ page }) => {
    await start(page, "Vyzkoušet ukázku", 320);
    await expect(page.getByRole("button", { name: "Nový návyk", exact: true })).toHaveText("Nový návyk");
    await expect(page.getByRole("checkbox", { name: "Ranní pohyb", exact: true })).toBeVisible();
    await expect(page.getByText("Příště: Pondělí", { exact: true })).toBeVisible();
    await page.getByRole("radio", { name: "Tento týden" }).click();
    await expect(page.getByRole("checkbox", { name: /^Ranní pohyb,/ })).toHaveCount(7);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  });
});

test("saves a reversible local check-in while offline and reopens it from the PWA shell", async ({ page, context }) => {
  await start(page);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const movement = page.getByRole("checkbox", { name: "Morning movement", exact: true });
  await expect(movement).not.toBeChecked();
  await context.setOffline(true);
  await movement.click();
  await expect(movement).toBeChecked();
  expect((await page.reload())?.fromServiceWorker()).toBe(true);
  await expect(movement).toBeChecked();
  await movement.click();
  await expect(movement).not.toBeChecked();
  await page.reload();
  await expect(movement).not.toBeChecked();
});
