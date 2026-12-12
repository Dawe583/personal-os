import { expect, test, type Page } from "@playwright/test";

async function open(page: Page, start: "Start empty" | "Try sample data") {
  await page.goto("/snippets");
  await page.getByRole("button", { name: start, exact: true }).click();
}

test("saves a snippet with fill-ins, copies it filled in and keeps it offline", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, "Start empty");
  await expect(page.getByText("No snippets yet")).toBeVisible();

  await page.getByTestId("snippet-new").click();
  const editor = page.getByTestId("snippet-editor");
  await editor.getByRole("textbox", { name: "Title" }).fill("Deploy branch");
  await editor.getByRole("textbox", { name: "Content" }).fill("$ git push origin {{branch=main}} --tags {{tag}}");
  await expect(editor.getByText("Detected from the content")).toBeVisible();
  await expect(editor.getByText("tag", { exact: true })).toBeVisible();
  await editor.getByRole("textbox", { name: "Tags" }).fill("#Git, deploy");
  await editor.getByRole("button", { name: "Save" }).click();

  const detail = page.getByTestId("snippet-detail");
  await expect(detail.getByRole("heading", { name: "Deploy branch" })).toBeVisible();
  await expect(detail.getByText("Command", { exact: true })).toBeVisible();
  await detail.getByRole("textbox", { name: "tag" }).fill("v2");
  await expect(page.getByTestId("snippet-body")).toContainText("v2");
  await page.getByTestId("snippet-copy").click();
  await expect(page.getByText("Copied to clipboard")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("git push origin main --tags v2");
  await expect(page.getByTestId("snippet-uses")).toContainText("Copied 1×");

  await page.getByTestId("snippet-search").fill("dply");
  await expect(page.getByTestId("snippet-list").getByText("Deploy branch")).toBeVisible();
  await page.getByTestId("snippet-search").fill("zzz");
  await expect(page.getByText("Nothing matches")).toBeVisible();
  await page.getByTestId("snippet-search").fill("");

  await page.waitForFunction(async () => { await navigator.serviceWorker.ready; return !!navigator.serviceWorker.controller; });
  // Re-visit under the active service worker so the route is cached for offline.
  await page.goto("/snippets");
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId("snippet-list").getByText("Deploy branch")).toBeVisible();
  await expect(page.getByTestId("snippet-uses")).toContainText("Copied 1×");
});

test("filters sample snippets by type and tag, edits and deletes with undo", async ({ page }) => {
  await open(page, "Try sample data");
  const list = page.getByTestId("snippet-list");
  await expect(page.getByTestId("snippet-list").getByRole("button", { name: /New branch from main/ }).first()).toBeVisible();
  await page.getByRole("radio", { name: /Prompt/ }).click();
  await expect(page.getByTestId("snippet-list").getByRole("button", { name: /Meeting summary/ }).first()).toBeVisible();
  await expect(page.getByTestId("snippet-list").getByRole("button", { name: /Clean up Docker/ }).first()).toHaveCount(0);
  await page.getByRole("radio", { name: /All/ }).click();
  await page.getByTestId("snippet-tags").getByRole("button", { name: /docker/ }).click();
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await page.getByTestId("snippet-list").getByRole("button", { name: /Clean up Docker/ }).first().click();

  const detail = page.getByTestId("snippet-detail");
  await detail.getByRole("button", { name: "Edit" }).click();
  await page.getByTestId("snippet-editor").getByRole("textbox", { name: "Title" }).fill("Prune Docker");
  await page.getByTestId("snippet-editor").getByRole("button", { name: "Save" }).click();
  await expect(detail.getByRole("heading", { name: "Prune Docker" })).toBeVisible();
  await expect(page.getByTestId("snippet-uses")).toContainText("Copied 3×");

  await detail.getByRole("button", { name: "Delete" }).click();
  await expect(list.getByRole("button", { name: /Prune Docker/ })).toHaveCount(0);
  await expect(page.getByTestId("snippet-tags").getByRole("button", { name: /docker/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByTestId("snippet-list").getByRole("button", { name: /Prune Docker/ }).first()).toBeVisible();
});

test("opens a snippet as a sheet on a phone", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "Try sample data");
  await page.getByTestId("snippet-list").getByRole("button", { name: /Meeting summary/ }).first().click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("textbox", { name: "notes" }).fill("We agreed to ship Friday.");
  await sheet.getByTestId("snippet-copy").click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("We agreed to ship Friday.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("snippets survive a backup export and restore", async ({ page, browser }) => {
  await open(page, "Try sample data");
  await expect(page.getByTestId("snippet-list").getByRole("button", { name: /useDebounced/ }).first()).toBeVisible();
  await page.goto("/settings");
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON" }).click();
  const file = await pending;
  const text = await (await file.createReadStream()).toArray().then((chunks) => Buffer.concat(chunks).toString());
  expect(JSON.parse(text).data.snippets).toHaveLength(4);

  const fresh = await (await browser.newContext()).newPage();
  await fresh.goto("/settings");
  await fresh.getByRole("button", { name: "Start empty" }).click();
  await fresh.locator('input[type="file"]').setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: Buffer.from(text) });
  const dialog = fresh.getByRole("dialog", { name: "Restore from backup?" });
  await expect(dialog.getByText("Snippets")).toBeVisible();
  await dialog.getByRole("button", { name: "Replace data" }).click();
  await expect(fresh.locator("#workspace-data").getByRole("status").filter({ hasText: /^Workspace saved$/ })).toBeVisible();
  await fresh.waitForTimeout(500);
  await fresh.goto("/snippets");
  await expect(fresh.getByTestId("snippet-list").getByRole("button", { name: /useDebounced/ }).first()).toBeVisible();
});

test("keeps the snippets library refined on phones", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "Try sample data");
  const search = page.getByTestId("snippet-search");
  await expect(search).toBeVisible();
  const searchBg = await search.evaluate((element) => getComputedStyle(element).backgroundColor);
  expect(searchBg).not.toBe("rgba(0, 0, 0, 0)");
  const rows = page.getByTestId("snippet-list").locator("li");
  await expect(rows.first()).toBeVisible();
  expect(await rows.nth(1).evaluate((element) => parseFloat(getComputedStyle(element).borderTopWidth))).toBeGreaterThanOrEqual(1);
  const copy = rows.first().getByRole("button", { name: /Copy/ }).first();
  await expect(copy).toBeVisible();
  expect(await copy.evaluate((element) => parseFloat(getComputedStyle(element).borderTopWidth))).toBeGreaterThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});
