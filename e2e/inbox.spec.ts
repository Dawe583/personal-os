import { expect, test } from "@playwright/test";

async function startEmpty(page: import("@playwright/test").Page) {
  await page.goto("/inbox");
  await page.getByRole("button", { name: "Start empty", exact: true }).click();
}

test("captures, files, reopens and archives inbox items", async ({ page }) => {
  await startEmpty(page);
  await expect(page.getByText("Inbox zero")).toBeVisible();

  await page.getByRole("textbox", { name: "What is on your mind?" }).fill("Buy train tickets tomorrow !!!");
  await page.getByRole("textbox", { name: "Optional link" }).fill("example.com/tickets");
  await page.getByTestId("inbox-capture").getByRole("button", { name: "Capture", exact: true }).click();
  const row = page.getByTestId("inbox-list").locator("li").first();
  await expect(row).toBeVisible();
  await expect(row.getByRole("link", { name: "example.com" })).toBeVisible();

  await row.getByRole("button", { name: "Edit", exact: true }).click();
  await row.getByRole("textbox", { name: "Edit capture" }).fill("Buy train tickets tomorrow !!");
  await row.getByRole("textbox", { name: "Edit link" }).fill("example.org/rail");
  await row.getByRole("button", { name: "Save", exact: true }).click();
  const edited = page.getByTestId("inbox-list").locator("li", { hasText: "Buy train tickets tomorrow !!" });
  await expect(edited).toBeVisible();
  await expect(edited.getByRole("link", { name: "example.org" })).toBeVisible();

  await edited.getByRole("button", { name: "Task", exact: true }).click();
  await expect(page.getByText("Inbox zero")).toBeVisible();
  await expect(page.getByTestId("inbox-processed").getByText("Buy train tickets")).toBeVisible();
  await page.goto("/tasks");
  await expect(page.getByText("Buy train tickets", { exact: true })).toBeVisible();
  await expect(page.getByText("Tomorrow", { exact: true })).toBeVisible();

  await page.goto("/inbox");
  await page.getByTestId("inbox-processed").locator("li", { hasText: "Buy train tickets" }).getByRole("button", { name: "Move back to Inbox" }).click();
  const reopened = page.getByTestId("inbox-list").locator("li", { hasText: "Buy train tickets" });
  await expect(reopened).toBeVisible();

  await reopened.getByRole("button", { name: "Note", exact: true }).click();
  await expect(page.getByText("Inbox zero")).toBeVisible();
  await page.goto("/notes");
  await expect(page.getByRole("region", { name: "Note library", exact: true }).getByText("Buy train tickets")).toBeVisible();

  await page.goto("/inbox");
  await page.getByRole("textbox", { name: "What is on your mind?" }).fill("Someday maybe");
  await page.getByTestId("inbox-capture").getByRole("button", { name: "Capture", exact: true }).click();
  const someday = page.getByTestId("inbox-list").locator("li", { hasText: "Someday maybe" });
  await someday.getByRole("button", { name: "Archive" }).click();
  await expect(someday).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByTestId("inbox-list").locator("li", { hasText: "Someday maybe" })).toBeVisible();
});

test("files a capture as a confirmed expense", async ({ page }) => {
  await startEmpty(page);
  await page.getByRole("textbox", { name: "What is on your mind?" }).fill("expense 12.50 EUR taxi to airport");
  await page.getByTestId("inbox-capture").getByRole("button", { name: "Capture", exact: true }).click();
  await page.getByTestId("inbox-list").locator("li").first().getByRole("button", { name: "Expense", exact: true }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("textbox", { name: "Vendor" })).toHaveValue("taxi to airport");
  await expect(dialog.getByRole("textbox", { name: /Total/ })).toHaveValue("12.5");
  await dialog.getByRole("button", { name: "Paid by" }).click();
  await page.getByRole("option", { name: "Card" }).click();
  await dialog.getByRole("button", { name: "Save" }).click();

  await expect(page.getByTestId("inbox-processed").getByText("expense 12.50 EUR taxi to airport")).toBeVisible();
  await page.goto("/expenses");
  const expense = page.getByTestId("expense-row").filter({ hasText: "taxi to airport" });
  await expect(expense).toBeVisible();
  await expect(expense).toContainText("€12.50");
});

test("anchors relative task deadlines to the capture day", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 20, 12) });
  await startEmpty(page);
  await page.getByRole("textbox", { name: "What is on your mind?" }).fill("Call the bank tomorrow");
  await page.getByTestId("inbox-capture").getByRole("button", { name: "Capture", exact: true }).click();

  await page.clock.setFixedTime(new Date(2026, 10, 21, 12));
  await page.getByTestId("inbox-list").locator("li").first().getByRole("button", { name: "Task", exact: true }).click();
  await page.goto("/tasks");
  const task = page.getByRole("button", { name: /^Call the bank/ });
  await expect(task).toContainText("Today");
  await expect(task).not.toContainText("Tomorrow");
});

test("keeps the inbox queue readable on phones", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/inbox");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await expect(page.getByTestId("inbox-queue")).toBeVisible();
  const rows = page.getByTestId("inbox-list").locator("li");
  await expect(rows).toHaveCount(2);
  await expect(rows.first().getByRole("button", { name: "Task", exact: true })).toBeVisible();
  await expect(rows.first().getByRole("button", { name: "Note", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});
