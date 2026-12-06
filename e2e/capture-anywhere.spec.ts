import { expect, test } from "@playwright/test";

async function startEmpty(page: import("@playwright/test").Page, path: string) {
  await page.goto(path);
  await page.getByRole("button", { name: "Start empty" }).click();
}

test("a Shortcuts or Siri link lands in Inbox once, offline too", async ({ page, context }) => {
  await startEmpty(page, "/capture?text=" + encodeURIComponent("Call the bank tomorrow at 9:30 !!!"));
  const text = "Call the bank tomorrow at 9:30 !!!";
  const saved = page.getByTestId("capture-saved");
  await expect(saved.getByRole("heading", { name: text, exact: true })).toBeVisible();
  await expect(saved.getByText("Saved from a link")).toBeVisible();
  await expect(saved.getByTestId("capture-chips")).toContainText("Inbox");
  await expect(page).toHaveURL(/\/capture$/);
  await expect(page.getByTestId("capture-link")).toHaveText(/\/capture\?text=$/);

  await page.goto("/inbox");
  await expect(page.getByTestId("inbox-list").locator("li", { hasText: text })).toHaveCount(1);
  await page.goto("/capture");
  await expect(page.getByTestId("capture-editor")).toBeVisible();
  await page.waitForFunction(async () => {
    await navigator.serviceWorker.ready;
    return !!navigator.serviceWorker.controller;
  });
  await context.setOffline(true);
  await page.goto("/capture?text=" + encodeURIComponent("Buy stamps"));
  await expect(page.getByTestId("capture-saved").getByRole("heading", { name: "Buy stamps" })).toBeVisible();
  await page.goto("/inbox");
  await expect(page.getByTestId("inbox-list").locator("li", { hasText: text })).toHaveCount(1);
  await expect(page.getByTestId("inbox-list").locator("li", { hasText: "Buy stamps" })).toHaveCount(1);
  await page.goto("/tasks");
  await expect(page.getByRole("button", { name: /^Call the bank/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Buy stamps/ })).toHaveCount(0);
});

test("an over-limit shortcut capture falls back to the editor", async ({ page }) => {
  const longText = `A long capture ${"x".repeat(2400)}`;
  await startEmpty(page, "/capture?text=" + encodeURIComponent(longText));
  const editor = page.getByTestId("capture-editor");
  await expect(editor).toBeVisible();
  await expect(editor.locator("textarea").first()).toHaveValue(longText);
  await expect(page.getByTestId("capture-saved")).toHaveCount(0);
});

test("an over-limit shortcut link can be removed before saving", async ({ page }) => {
  const longUrl = `https://example.com/${"x".repeat(2050)}`;
  await startEmpty(page, `/capture?kind=inbox&text=Recipe ideas&url=${encodeURIComponent(longUrl)}`);
  const editor = page.getByTestId("capture-editor");
  await expect(editor).toBeVisible();
  await expect(editor.getByTestId("capture-url")).toBeVisible();
  await editor.getByRole("button", { name: "Remove link" }).click();
  await editor.locator("textarea").first().press("ControlOrMeta+Enter");
  await expect(page.getByTestId("capture-saved").getByRole("heading", { name: "Recipe ideas" })).toBeVisible();
});

test("undoing an Inbox capture removes it completely", async ({ page }) => {
  await startEmpty(page, "/capture?text=" + encodeURIComponent("Accidental capture"));
  await page.getByTestId("capture-saved").getByRole("button", { name: "Undo" }).click();
  await expect(page.getByTestId("capture-editor")).toBeVisible();
  await page.goto("/inbox");
  await expect(page.getByText("Accidental capture")).toHaveCount(0);
  await expect(page.getByText("Inbox zero")).toBeVisible();
});

test("the capture editor can deliberately save to Inbox", async ({ page }) => {
  await startEmpty(page, "/capture");
  const editor = page.getByTestId("capture-editor");
  await editor.getByRole("radio", { name: "Inbox", exact: true }).click();
  const draft = editor.getByRole("textbox", { name: "Capture it first — file it later" });
  await draft.fill("Research summer trains");
  await draft.press("ControlOrMeta+Enter");
  const saved = page.getByTestId("capture-saved");
  await expect(saved.getByRole("heading", { name: "Research summer trains" })).toBeVisible();
  await saved.getByRole("link", { name: "Open" }).click();
  await expect(page).toHaveURL(/\/inbox$/);
  await expect(page.getByTestId("inbox-list").locator("li", { hasText: "Research summer trains" })).toHaveCount(1);
});

test("a shared page opens in the note editor, and undo removes it", async ({ page }) => {
  await startEmpty(page, "/capture?title=" + encodeURIComponent("Calm interfaces") + "&url=" + encodeURIComponent("https://example.com/calm"));
  const editor = page.getByTestId("capture-editor");
  await expect(editor.getByRole("radio", { name: "Note", exact: true })).toBeChecked();
  const draft = editor.getByRole("textbox", { name: /Title on the first line/ });
  await expect(draft).toHaveValue("Calm interfaces");
  await draft.press("ControlOrMeta+Enter");
  const saved = page.getByTestId("capture-saved");
  await expect(saved.getByRole("heading", { name: "Calm interfaces" })).toBeVisible();
  await expect(saved.getByTestId("capture-chips")).toContainText("example.com");
  await saved.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByTestId("capture-editor")).toBeVisible();
  await page.goto("/notes");
  await expect(page.getByText("Calm interfaces")).toHaveCount(0);
  await page.getByRole("button", { name: "Quick capture" }).first().click();
  await page.getByRole("dialog", { name: "Quick capture" }).getByRole("link", { name: "Capture from anywhere" }).click();
  await expect(page).toHaveURL(/\/capture$/);
  await expect(page.getByTestId("capture-anywhere")).toBeVisible();
});

test("the manifest offers a share target and a New capture shortcut", async ({ request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.share_target).toMatchObject({ action: "/share", method: "POST", enctype: "multipart/form-data", params: { title: "title", text: "text", url: "url", files: [{ name: "files" }] } });
  expect(manifest.shortcuts[0]).toMatchObject({ url: "/capture" });
});
