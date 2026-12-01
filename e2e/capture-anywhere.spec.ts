import { expect, test } from "@playwright/test";
import { freezeDate } from "./fixed-date";

async function startEmpty(page: import("@playwright/test").Page, path: string) {
  await page.goto(path);
  await page.getByRole("button", { name: "Start empty" }).click();
}

test("a Shortcuts or Siri link saves a parsed task once, offline too", async ({ page, context }) => {
  await freezeDate(page, new Date("2026-11-21T12:00:00"));
  await startEmpty(page, "/capture?text=" + encodeURIComponent("Call the bank tomorrow at 9:30 !!!"));
  const saved = page.getByTestId("capture-saved");
  await expect(saved.getByRole("heading", { name: "Call the bank", exact: true })).toBeVisible();
  await expect(saved.getByText("Saved from a link")).toBeVisible();
  await expect(saved.getByTestId("capture-chips")).toContainText(["Tomorrow", "09:30", "High"].join(""));
  await expect(page).toHaveURL(/\/capture$/);
  await expect(page.getByTestId("capture-link")).toHaveText(/\/capture\?text=$/);

  await page.reload();
  await expect(page.getByTestId("capture-editor")).toBeVisible();
  await page.waitForFunction(async () => {
    await navigator.serviceWorker.ready;
    return !!navigator.serviceWorker.controller;
  });
  await context.setOffline(true);
  await page.goto("/capture?text=" + encodeURIComponent("Buy stamps"));
  await expect(page.getByTestId("capture-saved").getByRole("heading", { name: "Buy stamps" })).toBeVisible();
  await page.goto("/tasks");
  await expect(page.getByRole("button", { name: /^Call the bank/ })).toHaveCount(1);
  await expect(page.getByRole("button", { name: /^Buy stamps/ })).toHaveCount(1);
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
