import { expect, test } from "@playwright/test";

test("captures a task offline without leaving a module on a narrow phone", async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/health/import");
  await page.getByRole("button", { name: "Start empty", exact: true }).click();
  const capture = page.getByRole("button", { name: "Quick capture", exact: true });
  const search = page.getByRole("button", { name: "Search", exact: true });
  for (const action of [capture, search]) {
    await expect(action).toBeVisible();
    const box = (await action.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
  }
  await page.waitForFunction(async () => { await navigator.serviceWorker.ready; return !!navigator.serviceWorker.controller; });
  await context.setOffline(true);
  await capture.click();
  const dialog = page.getByRole("dialog", { name: "Quick capture" });
  await dialog.getByRole("textbox", { name: "What needs to be done?" }).fill("Queue a checkup");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/health\/import$/);
  await search.click();
  const palette = page.getByRole("dialog", { name: "Search" });
  await palette.getByRole("combobox").fill("Queue a checkup");
  await expect(palette.getByRole("option", { name: "Queue a checkup", exact: true })).toBeVisible();
});

test("picks up a recently opened module after a reload without listing it twice", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty", exact: true }).click();
  await page.goto("/expenses");
  await expect(page.getByRole("heading", { name: "Expenses", exact: true })).toBeVisible();
  await page.goto("/health/import");
  await expect(page.getByRole("heading", { name: "Import health data", exact: true })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+k");
  const palette = page.getByRole("dialog", { name: "Search" });
  const recent = palette.getByRole("group", { name: "Recently opened" });
  await expect(recent.getByRole("option", { name: "Expenses", exact: true })).toBeVisible();
  await expect(recent.getByRole("option", { name: "Health", exact: true })).toHaveCount(0);
  await expect(palette.getByRole("option", { name: "Expenses", exact: true })).toHaveCount(1);
  await recent.getByRole("option", { name: "Expenses", exact: true }).click();
  await expect(page).toHaveURL(/\/expenses$/);
});

test("skips the sidebar on keyboard and names nested pages in the breadcrumb and tab", async ({ page }) => {
  await page.goto("/health/import");
  await page.getByRole("button", { name: "Start empty", exact: true }).click();
  const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText("Import health data");
  await expect(page).toHaveTitle("Import health data · Personal OS");
  await page.reload();
  await expect(breadcrumb).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await expect(page).toHaveURL(/\/health\/import$/);
  await breadcrumb.getByRole("link", { name: "Health", exact: true }).click();
  await expect(page).toHaveURL(/\/health$/);
});

test("puts daily planning before the monthly close link", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  const timeline = page.getByTestId("day-timeline");
  const monthlyClose = page.getByRole("main").getByRole("link", { name: /^Monthly close/ });
  await expect(timeline).toBeVisible();
  await expect(monthlyClose).toHaveCount(1);
  const monthTop = (await monthlyClose.boundingBox())!.y;
  const timelineBox = (await timeline.boundingBox())!;
  expect(timelineBox.y + timelineBox.height).toBeLessThan(monthTop);
  await monthlyClose.click();
  await expect(page).toHaveURL(/\/monthly-close$/);
});

test("keeps Quick Capture in the Today header on desktop", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty", exact: true }).click();
  await page.getByRole("main").getByRole("button", { name: "Quick capture", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Quick capture" })).toBeVisible();
});

test.describe("Czech timeline at 320px", () => {
  test.use({ locale: "cs-CZ", viewport: { width: 320, height: 844 } });

  test("gives the date and workday load room to read", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Vyzkoušet ukázku" }).click();
    const timeline = page.getByTestId("day-timeline");
    const date = timeline.getByTestId("timeline-date");
    const previous = timeline.getByRole("button", { name: "Předchozí den" });
    const status = timeline.getByTestId("day-load-status");
    const endHour = timeline.getByRole("spinbutton", { name: /hodina, Konec dne/ });
    await expect(date).toBeVisible();
    expect(await date.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    const before = await date.textContent();
    await previous.click();
    await expect(date).not.toHaveText(before!);
    const [statusBox, endBox] = await Promise.all([status.boundingBox(), endHour.boundingBox()]);
    expect(statusBox!.y + statusBox!.height).toBeLessThan(endBox!.y);
  });
});
