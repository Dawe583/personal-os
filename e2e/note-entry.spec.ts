import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ baseURL, context }) => {
  const origin = new URL(baseURL!).origin;
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith("/api/")) return route.fulfill({ json: { quotes: [], errors: [] } });
    return route.continue();
  });
});

async function offlineWorkspace(page: Page, path: string) {
  await page.goto(path);
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.context().setOffline(true);
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
  await page.reload(); // Do not rely on any client route prefetched while online.
}

async function expectNote(page: Page, title: string | RegExp) {
  const field = page.getByRole("textbox", { name: "Note title" });
  await expect(field).toHaveValue(title);
  await expect(page).toHaveURL(/\/notes#note=[^&]+(?:&edit=1)?$/);
  await page.reload();
  await expect(field).toHaveValue(title);
}

test("Spotlight restores the requested result after a cold offline launch", async ({ page }) => {
  await offlineWorkspace(page, "/inbox");
  await expect(page.getByTestId("inbox-capture")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+k");
  const search = page.getByRole("dialog", { name: "Search" });
  await search.getByRole("combobox").fill("/ Weekly review");
  await search.getByRole("option", { name: /^Weekly review/ }).click();
  await expectNote(page, "Weekly review");
});

test("Spotlight opens a new template in writing mode offline", async ({ page }) => {
  await offlineWorkspace(page, "/inbox");
  await expect(page.getByTestId("inbox-capture")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+k");
  const search = page.getByRole("dialog", { name: "Search" });
  await search.getByRole("combobox").fill("/ Meeting note");
  await search.getByRole("option", { name: "Template: Meeting note" }).click();
  await expectNote(page, /^Meeting \d{4}-\d{2}-\d{2}$/);
  await expect(page.getByRole("radio", { name: "Edit", exact: true })).toBeChecked();
});

test("an Inbox item reopens the note it was filed as while offline", async ({ page }) => {
  await offlineWorkspace(page, "/inbox");
  const title = "Train timetable";
  const capture = page.getByTestId("inbox-capture");
  await capture.getByRole("textbox", { name: "What is on your mind?" }).fill(title);
  await capture.getByRole("button", { name: "Capture", exact: true }).click();
  const row = page.getByTestId("inbox-list").locator("li", { hasText: title });
  await row.getByRole("button", { name: "Note", exact: true }).click();
  await page.getByTestId("inbox-processed").locator("li", { hasText: title }).getByRole("button", { name: "Open", exact: true }).click();
  await expectNote(page, title);
});

test("Capture opens a saved note from the confirmation card offline", async ({ page }) => {
  await offlineWorkspace(page, "/capture");
  const editor = page.getByTestId("capture-editor");
  await editor.getByRole("radio", { name: "Note", exact: true }).click();
  const draft = editor.getByRole("textbox", { name: /Title on the first line/ });
  await draft.fill("Plans for Friday");
  await draft.press("ControlOrMeta+Enter");
  await page.getByTestId("capture-saved").getByRole("link", { name: "Open" }).click();
  await expectNote(page, "Plans for Friday");
});

test("a client timeline opens the linked note, not the library", async ({ page }) => {
  await offlineWorkspace(page, "/notes");
  await page.getByRole("button", { name: "New note", exact: true }).click();
  const title = "Brief from the client";
  await page.getByRole("textbox", { name: "Note title" }).fill(title);
  await page.getByRole("textbox", { name: "Note text" }).fill("Follow up with [[Studio Nova s.r.o.]]");
  await page.locator(".note-editor").getByRole("button", { name: "Back" }).click();
  await page.goto("/clients?c=Studio%20Nova%20s.r.o.");
  await page.getByTestId("client-timeline").getByTestId("client-event").filter({ hasText: title }).click();
  await expectNote(page, title);
});
