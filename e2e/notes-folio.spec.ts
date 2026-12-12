import { expect, test, type Page } from "@playwright/test";

test.beforeEach(async ({ baseURL, context }) => {
  const origin = new URL(baseURL!).origin;
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith("/api/")) return route.fulfill({ json: { quotes: [], errors: [] } });
    return route.continue();
  });
});

async function library(page: Page, width = 1440, sample = "Try sample data") {
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/notes");
  await page.getByRole("button", { name: sample, exact: true }).click();
  const index = page.locator(".notes-library");
  await expect(index).toBeVisible();
  return index;
}

async function openDailyNote(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.getByRole("button", { name: "Daily note", exact: true }).click();
  const editor = page.locator(".note-editor");
  await expect(editor.getByRole("textbox", { name: "Note title" })).toHaveValue(/^Daily note /);
  await expect(editor.getByRole("radio", { name: "Edit", exact: true })).toBeChecked();
  return editor;
}

test("Folio stays in the library after leaving Today's daily note and reloading offline", async ({ page, context }) => {
  const editor = await openDailyNote(page, 390);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await editor.getByRole("button", { name: "Back" }).click();
  await expect(page.locator(".notes-library")).toBeVisible();
  await page.reload();
  await expect(page.locator(".notes-library")).toBeVisible();
  await expect(editor).toHaveCount(0);
  await expect(page).toHaveURL(/\/notes$/);
});

test("Folio reloads the newly selected note without inheriting Today's edit request", async ({ page }) => {
  const editor = await openDailyNote(page, 1440);
  const title = editor.getByRole("textbox", { name: "Note title" });
  const historyLength = await page.evaluate(() => history.length);
  await page.locator(".notes-library").getByRole("button", { name: /^Weekly review/ }).click();
  await expect(title).toHaveValue("Weekly review");
  expect(await page.evaluate(() => history.length)).toBe(historyLength);
  await page.reload();
  await expect(title).toHaveValue("Weekly review");
  await expect(editor.getByRole("radio", { name: "Preview", exact: true })).toBeChecked();
});

test("Folio keeps a plain library visit unlinked when an entry is opened", async ({ page }) => {
  const index = await library(page, 390);
  await index.getByRole("button", { name: /^Weekly review/ }).click();
  await expect(page.getByRole("textbox", { name: "Note title" })).toHaveValue("Weekly review");
  await expect(page).toHaveURL(/\/notes$/);
  await page.reload();
  await expect(index).toBeVisible();
});

test("Folio intersects tags, collection, query and order and never features a hidden note", async ({ page }) => {
  const index = await library(page);
  const items = index.locator(".note-list-item");
  const desk = page.getByTestId("note-desk");
  await expect(items).toHaveCount(5);
  await index.getByRole("combobox", { name: "Sort notes" }).selectOption("title");
  await expect(items.first()).toContainText("Client portal");
  await expect(desk.getByRole("heading").first()).toContainText("Client portal");
  await index.getByRole("radio", { name: /^Bookmarks/ }).click();
  await expect(items).toHaveCount(1);
  await expect(items.first()).toContainText("OpenTerminal");
  await index.getByRole("combobox", { name: "Filter by tag" }).selectOption("review");
  await expect(items).toHaveCount(0);
  await expect(desk).not.toContainText("OpenTerminal");
  await index.getByRole("button", { name: "Clear filters" }).click();
  await expect(items).toHaveCount(5);
  await expect(index.getByRole("combobox", { name: "Sort notes" })).toHaveValue("title");
  await index.getByRole("searchbox").fill("terminal");
  await expect(items).toHaveCount(1);
  await desk.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Note title" })).toHaveValue("OpenTerminal");
  await expect(page.locator(".note-editor").getByRole("link", { name: /github.com/ })).toBeVisible();
  await page.locator(".note-editor").getByRole("button", { name: "Back" }).click();
  await expect(items.first().getByRole("button")).toBeFocused();
  await expect(index.getByRole("searchbox")).toHaveValue("terminal");
});

test("Folio stays compact on a phone and returns the keyboard to the selected row", async ({ page }) => {
  const index = await library(page, 320);
  for (const width of [320, 640, 1024, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByLabel("New note", { exact: true })).toHaveCount(1);
    await expect(page.getByRole("button", { name: "New note", exact: true })).toBeVisible();
  }
  const first = index.locator(".note-list-item").first().getByRole("button");
  expect((await first.boundingBox())!.y).toBeLessThan(430);
  const filter = index.getByRole("radio", { name: /^All/ });
  await filter.press("ArrowRight");
  await expect(index.getByRole("radio", { name: /^Pinned/ })).toBeChecked();
  await expect(index.locator(".note-list-item")).toHaveCount(1);
  await first.press("Enter");
  await expect(page.locator(".note-editor")).toBeVisible();
  expect((await page.locator(".prose-note").boundingBox())!.y).toBeLessThan(480);
  await page.locator(".note-editor").getByRole("button", { name: "Back" }).press("Enter");
  await expect(first).toBeFocused();
  await expect(index.getByRole("radio", { name: /^Pinned/ })).toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});

test("Folio handles an empty collection, offline capture, tagging, and a disappearing row", async ({ page, context }) => {
  const index = await library(page, 390);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await index.getByRole("radio", { name: /^Untagged/ }).click();
  await expect(index.locator(".note-list-item")).toHaveCount(0);
  await index.getByRole("button", { name: "New note", exact: true }).click();
  const editor = page.locator(".note-editor");
  await editor.getByRole("textbox", { name: "Note title" }).fill("Field notebook");
  await editor.getByRole("textbox", { name: "Note text" }).fill("Prepare the paper index.");
  await editor.getByRole("button", { name: "Back" }).click();
  await expect(index.locator(".note-list-item")).toHaveCount(1);
  await index.getByRole("button", { name: /Field notebook/ }).click();
  await editor.getByRole("textbox", { name: "+ tag", exact: true }).fill("index");
  await page.keyboard.press("Enter");
  await editor.getByRole("button", { name: "Back" }).click();
  await expect(index.getByRole("searchbox")).toBeFocused();
  await expect(index.locator(".note-list-item")).toHaveCount(0);
  await index.getByRole("combobox", { name: "Filter by tag" }).selectOption("index");
  await expect(index.getByRole("radio", { name: /^All/ })).toBeChecked();
  await expect(index.locator(".note-list-item")).toHaveCount(1);
  await page.reload();
  await expect(index.getByRole("button", { name: /Field notebook/ })).toContainText("#index");
});

test("Folio keeps a selected draft editable when the filter changes", async ({ page }) => {
  const index = await library(page);
  await page.getByTestId("note-desk").getByRole("button", { name: "Edit" }).click();
  const editor = page.locator(".note-editor");
  const body = editor.getByRole("textbox", { name: "Note text" });
  await body.fill("A new draft with [[Weekly review]].");
  await index.getByRole("radio", { name: /^Bookmarks/ }).click();
  await expect(body).toHaveValue("A new draft with [[Weekly review]].");
  await editor.getByRole("radio", { name: "Preview" }).click();
  await editor.getByRole("button", { name: "Weekly review" }).click();
  await expect(editor.getByRole("textbox", { name: "Note title" })).toHaveValue("Weekly review");
  await page.getByRole("radio", { name: "Graph", exact: true }).click();
  await expect(page.getByRole("button", { name: "Fit to view" })).toBeVisible();
  await page.getByRole("radio", { name: "Notes", exact: true }).click();
  await expect(index.getByRole("radio", { name: /^Bookmarks/ })).toBeChecked();
});

test("Folio opens templates without duplicating a daily note", async ({ page }) => {
  const index = await library(page, 1440, "Start empty");
  for (let i = 0; i < 2; i++) {
    await page.getByTestId("note-desk").getByRole("button", { name: /Daily note/ }).click();
    await expect(page.getByRole("textbox", { name: "Note title" })).toHaveValue(/^Daily note /);
    await page.locator(".note-editor").getByRole("button", { name: "Back" }).click();
  }
  await expect(index.locator(".note-list-item")).toHaveCount(1);
});

test.describe("Czech Folio", () => {
  test.use({ locale: "cs-CZ" });
  test("finds a Czech title without diacritics on narrow screens", async ({ page }) => {
    const index = await library(page, 390, "Vyzkoušet ukázku");
    await index.getByRole("searchbox", { name: "Hledat v poznámkách" }).fill("tydenni review");
    await expect(index.locator(".note-list-item").first()).toContainText("Týdenní review");
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    }
  });
});

test("Folio opens a preview after editing rather than leaving a sticky edit request", async ({ page }) => {
  await library(page);
  const desk = page.getByTestId("note-desk");
  await desk.getByRole("button", { name: "Edit" }).click();
  const editor = page.locator(".note-editor");
  await expect(editor.getByRole("radio", { name: "Edit", exact: true })).toBeChecked();
  await editor.getByRole("button", { name: "Back" }).click();
  await desk.getByRole("button", { name: "Open", exact: true }).click();
  await expect(editor.getByRole("radio", { name: "Preview", exact: true })).toBeChecked();
});

test("Folio keeps long, unbroken titles, tags and body text inside a narrow viewport", async ({ page }) => {
  const index = await library(page, 320, "Start empty");
  const title = "Fieldbook".repeat(18);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  await index.getByRole("searchbox").fill(title);
  const create = index.locator(".folio-create-name");
  await expect(create).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(1);
  await create.click();
  const editor = page.locator(".note-editor");
  await expect(editor.getByRole("textbox", { name: "Note title" })).toHaveValue(title);
  await editor.getByRole("textbox", { name: "Note text" }).fill(title);
  await editor.getByRole("textbox", { name: "+ tag", exact: true }).fill("record".repeat(16));
  await page.keyboard.press("Enter");
  await editor.getByRole("radio", { name: "Preview", exact: true }).click();
  await expect(editor.locator(".prose-note")).toHaveText(title);
  expect(await overflow()).toBeLessThanOrEqual(1);
  await editor.getByRole("button", { name: "Back" }).click();
  await expect(index.locator(".note-list-item")).toHaveCount(1);
  await expect(index.getByRole("searchbox")).toHaveValue(title);
  expect(await overflow()).toBeLessThanOrEqual(1);
});

test("Folio focuses a blank title and reflects a locally saved note in a second tab", async ({ page, context }) => {
  await library(page, 390, "Start empty");
  const other = await context.newPage();
  await other.goto("/notes");
  const shelf = other.locator(".notes-library");
  await expect(shelf).toBeVisible();
  await shelf.getByRole("radio", { name: /^Untagged/ }).click();
  await page.getByRole("button", { name: "New note", exact: true }).click();
  const editor = page.locator(".note-editor");
  const title = editor.getByRole("textbox", { name: "Note title" });
  await expect(title).toBeFocused();
  await title.fill("Local sketch");
  await editor.getByRole("textbox", { name: "Note text" }).fill("Archive the botanical survey.");
  await editor.getByRole("button", { name: "Back" }).click();
  await expect(shelf.locator(".note-list-item")).toContainText("Local sketch");
  await expect(shelf.locator(".note-list-item")).toContainText("Archive the botanical survey.");
  await expect(other.getByTestId("note-desk")).toContainText("Local sketch");
});

test("Folio journals a focused title before an offline reload without blur", async ({ page, context }) => {
  const index = await library(page, 320, "Start empty");
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.getByRole("button", { name: "New note", exact: true }).press("Enter");
  const editor = page.locator(".note-editor");
  const title = editor.getByRole("textbox", { name: "Note title" });
  await title.fill("Original");
  await editor.getByRole("textbox", { name: "Note text" }).fill("Keep this body.");
  await title.fill("Příliš brzy");
  await expect(title).toBeFocused();
  await page.reload();
  const row = index.locator(".note-list-item").getByRole("button");
  await expect(row).toHaveCount(1);
  await row.press("Enter");
  await expect(title).toHaveValue("Příliš brzy");
  await expect(editor.locator(".prose-note")).toHaveText("Keep this body.");
});

test("Folio keeps a valid focused bookmark on reload and rejects an invalid replacement", async ({ page }) => {
  const index = await library(page, 390, "Start empty");
  await page.getByRole("button", { name: "New note", exact: true }).press("Enter");
  const editor = page.locator(".note-editor");
  const url = editor.getByRole("textbox", { name: "Web address for a bookmark (optional)" });
  await editor.getByRole("textbox", { name: "Note title" }).fill("Field guide");
  for (const draft of ["localhost:3100/guide", "not a url"]) {
    await url.fill(draft);
    await expect(url).toBeFocused();
    await page.reload();
    await index.getByRole("button", { name: /Field guide/ }).press("Enter");
    await expect(url).toHaveValue("https://localhost:3100/guide");
  }
});
