import { expect, test, type Page } from "@playwright/test";

test.use({ locale: "en-US", timezoneId: "Europe/Prague" });

test.beforeEach(async ({ baseURL, context, page }) => {
  const origin = new URL(baseURL!).origin;
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith("/api/")) return route.fulfill({ json: { quotes: [], errors: [] } });
    return route.continue();
  });
  await page.clock.setFixedTime(new Date("2026-12-10T09:05:00+01:00"));
});

async function openProject(page: Page) {
  await page.goto("/tasks");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  const project = page.getByRole("tab", { name: /^Personal OS/ });
  await project.click();
  await expect(project).toHaveAttribute("aria-selected", "true");
  return project;
}

const filter = (page: Page, name: string) => page.locator(`[data-filter="${name}"]`);

test("an empty workspace still offers its first task instead of claiming a filter hid it", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/tasks");
  await page.getByRole("button", { name: "Start empty", exact: true }).click();
  await filter(page, "high").click();
  await expect(filter(page, "high")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("No tasks here yet")).toBeVisible();
  await expect(page.getByTestId("tasks-no-match")).toHaveCount(0);
  const input = page.getByRole("textbox", { name: "Add a task…" });
  await input.fill("First sketch");
  await input.press("Enter");
  await expect(page.getByText("First sketch", { exact: true })).toBeVisible();
  await expect(input).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});

test("adding a normal task reveals it without changing its project or assigning high priority", async ({ page }) => {
  const project = await openProject(page);
  await filter(page, "high").click();
  await expect(page.getByText("Tour the Personal OS modules", { exact: true })).toBeVisible();
  const input = page.getByRole("textbox", { name: "Add a task…" });
  await input.fill("Confirm the outline");
  await input.press("Enter");
  const task = page.getByText("Confirm the outline", { exact: true });
  await expect(task).toBeVisible();
  await expect(page.getByText("Task added. Cleared “High priority” to show it.")).toBeVisible();
  await expect(project).toHaveAttribute("aria-selected", "true");
  await expect(filter(page, "all")).toHaveAttribute("aria-pressed", "true");
  await filter(page, "high").click();
  await expect(task).toHaveCount(0);
  await filter(page, "all").click();
  await expect(task).toHaveCount(1);
});

test("a zero-match filter preserves a board draft and the chosen column", async ({ page }) => {
  await openProject(page);
  await page.getByRole("radio", { name: "Board", exact: true }).click();
  const column = page.locator('[data-column="doing"]');
  const input = column.getByRole("textbox");
  await input.fill("Draft in progress");
  await filter(page, "recurring").click();
  const notice = page.getByTestId("tasks-no-match");
  await expect(notice).toBeVisible();
  await notice.getByRole("button", { name: "Show all tasks" }).click();
  await expect(input).toHaveValue("Draft in progress");
  await expect(filter(page, "all")).toBeFocused();
  await input.press("Enter");
  await expect(column.getByText("Draft in progress", { exact: true })).toBeVisible();
});

test("calendar keeps its date and draft, and retains a filter the new task actually matches", async ({ page }) => {
  await openProject(page);
  await page.getByRole("radio", { name: "Calendar", exact: true }).click();
  const previous = page.locator('[data-day="2026-12-08"]');
  await previous.click();
  const input = page.getByRole("textbox", { name: /^Add a task for/ });
  await input.fill("Reconcile Tuesday");
  await filter(page, "overdue").click();
  await expect(page.getByTestId("tasks-no-match")).toBeVisible();
  await expect(input).toHaveValue("Reconcile Tuesday");
  await expect(previous).toHaveAttribute("tabindex", "0");
  await input.press("Enter");
  await expect(page.getByTestId("tasks-no-match")).toHaveCount(0);
  await expect(filter(page, "overdue")).toHaveAttribute("aria-pressed", "true");
  await expect(previous).toContainText("Reconcile Tuesday");
  await expect(page.locator(".task-row").getByText("Reconcile Tuesday", { exact: true })).toBeVisible();
});

test("a narrow offline list keeps its draft while a filter hides every existing task", async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  const project = await openProject(page);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  const input = page.getByRole("textbox", { name: "Add a task…" });
  await input.fill("Take the train");
  await filter(page, "recurring").click();
  await expect(page.getByTestId("tasks-no-match")).toContainText("Recurring");
  await expect(page.getByText("No tasks here yet")).toHaveCount(0);
  await expect(input).toHaveValue("Take the train");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await input.press("Enter");
  await expect(page.getByText("Take the train", { exact: true })).toBeVisible();
  await expect(project).toHaveAttribute("aria-selected", "true");
  await page.reload();
  await project.click();
  await expect(page.getByText("Take the train", { exact: true })).toBeVisible();
});
