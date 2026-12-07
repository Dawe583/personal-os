import { expect, test } from "@playwright/test";

const seedOldUsage = () => {
  if (localStorage.getItem("personal-os:nav-usage:v1")) return;
  const since = new Date(Date.now() - 60 * 86_400_000).toISOString();
  localStorage.setItem("personal-os:nav-usage:v1", JSON.stringify({ since, last: {} }));
};

test("sidebar pins, hides, regroups and reorders modules, and keeps the layout after a reload", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.addInitScript(seedOldUsage);
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();

  const sidebar = page.getByRole("navigation", { name: "Navigation" }).first();
  await expect(page.getByTestId("nav-stale-nudge")).toContainText("Unused modules");
  await sidebar.getByRole("button", { name: "Customize navigation" }).click();
  const editor = page.getByRole("dialog", { name: "Customize navigation" });
  await expect(editor.getByText("Not opened in 30 days")).toBeVisible();

  await editor.getByRole("button", { name: "Pin Journal" }).click();
  await editor.getByRole("button", { name: "Hide Health" }).first().click();
  await editor.getByRole("combobox", { name: "Space for Budget" }).selectOption("work");
  await expect(editor.getByRole("button", { name: "Show Health" })).toBeVisible();

  // keyboard drag: move Journal above Money in the pinned list
  const handle = editor.getByRole("button", { name: "Reorder Journal" }).first();
  await handle.focus();
  await page.keyboard.press("Space");
  await page.waitForTimeout(150);
  await page.keyboard.press("ArrowUp");
  await page.waitForTimeout(150);
  await page.keyboard.press("Space");

  await page.keyboard.press("Escape");
  const pinned = sidebar.getByRole("region", { name: "Pinned" });
  await expect(pinned.getByRole("link")).toHaveText([/^Today/, /^Tasks/, /^Notes/, /^Habits/, /^Journal/, /^Money/]);
  await expect(sidebar.getByRole("link", { name: "Health" })).toHaveCount(0);
  await expect(sidebar.getByRole("region", { name: "Work" }).getByRole("link", { name: "Budget" })).toBeVisible();

  await sidebar.getByRole("button", { name: "Money" }).click();
  await expect(sidebar.getByRole("link", { name: "Invoices" })).toBeHidden();

  await page.reload();
  await expect(pinned.getByRole("link")).toHaveText([/^Today/, /^Tasks/, /^Notes/, /^Habits/, /^Journal/, /^Money/]);
  await expect(sidebar.getByRole("link", { name: "Health" })).toHaveCount(0);
  await expect(sidebar.getByRole("link", { name: "Invoices" })).toBeHidden();
  await page.getByRole("link", { name: "Today" }).first().focus();
  await page.screenshot({ path: "screenshots-tmp/nav-desktop-sidebar.png" });
  await sidebar.getByRole("button", { name: "Customize navigation" }).click();
  await expect(editor).toBeVisible();
  await page.screenshot({ path: "screenshots-tmp/nav-desktop-editor.png" });
});

test("phone dock shows the four chosen modules and More lists the rest by space", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();

  const dock = page.getByRole("navigation", { name: "Navigation" }).last();
  await dock.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: "Customize navigation" }).click();
  const editor = page.getByRole("dialog", { name: "Customize navigation" });
  await expect(editor.getByRole("button", { name: "Add Journal to the dock" })).toBeDisabled();
  await editor.getByRole("button", { name: "Remove Habits from the dock" }).first().click();
  await editor.getByRole("button", { name: "Add Journal to the dock" }).click();
  await editor.getByRole("button", { name: "Hide Health" }).first().click();
  await page.screenshot({ path: "screenshots-tmp/nav-mobile-editor.png" });
  await page.keyboard.press("Escape");

  await expect(dock.getByRole("link")).toHaveText(["Today", "Tasks", "Notes", "Journal"]);
  await dock.getByRole("button", { name: "More" }).click();
  const more = page.getByRole("dialog", { name: "More" });
  await expect(more.getByRole("link", { name: "Habits" })).toBeVisible();
  await expect(more.getByRole("link", { name: "Health" })).toHaveCount(0);
  await more.getByRole("button", { name: /Hidden/ }).click();
  await expect(more.getByRole("link", { name: "Health" })).toBeVisible();
  await page.screenshot({ path: "screenshots-tmp/nav-mobile-more.png" });
  await page.keyboard.press("Escape");
  await dock.getByRole("link", { name: "Journal" }).click();
  await expect(page).toHaveURL(/\/journal/);
  await expect(dock.getByRole("link", { name: "Journal" })).toHaveAttribute("aria-current", "page");
  await page.waitForTimeout(600); // let the page fade-in settle for the screenshot
  await page.screenshot({ path: "screenshots-tmp/nav-mobile-dock.png" });
});
