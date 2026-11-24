import { expect, test, type Page } from "@playwright/test";
import { decryptBackup, readEncryptedBackup } from "../src/lib/backup-crypto";

const DAY = 86_400_000;

async function openEmpty(page: Page, path: string) {
  await page.goto(path);
  await page.getByRole("button", { name: "Start empty" }).click();
}

test("writes encrypted daily backups to a chosen folder", async ({ page }) => {
  // The native folder picker can't be driven by Playwright; hand the app a real directory from the origin-private file system.
  await page.addInitScript(() => {
    Object.assign(window, {
      showDirectoryPicker: async () => (await navigator.storage.getDirectory()).getDirectoryHandle("Backups", { create: true }),
    });
  });
  await openEmpty(page, "/settings");
  const card = page.locator("#backup");
  await expect(card.getByTestId("backup-age")).toHaveText("Never on this device");
  await card.getByRole("button", { name: "Choose folder" }).click();
  const dialog = page.getByRole("dialog", { name: "Encrypt automatic backups" });
  await dialog.getByLabel("Password", { exact: true }).fill("correct horse");
  await dialog.getByLabel("Repeat password").fill("correct horse");
  await dialog.getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByText("Encrypted backup saved to the folder")).toBeVisible();
  await expect(card.getByTestId("backup-age")).toHaveText("today");
  await expect(card.getByText(/Encrypted daily copies go to “Backups”/)).toBeVisible();

  const files = await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("Backups");
    const out: Record<string, string> = {};
    for await (const [name, handle] of dir as unknown as AsyncIterable<[string, FileSystemFileHandle]>) out[name] = await (await handle.getFile()).text();
    return out;
  });
  const names = Object.keys(files);
  expect(names).toHaveLength(1);
  expect(names[0]).toMatch(/^personal-os-auto-\d{4}-\d{2}-\d{2}\.json$/);
  const text = files[names[0]];
  expect(text).not.toContain("tasks");
  const plain = await decryptBackup(readEncryptedBackup(text)!, "correct horse");
  expect(JSON.parse(plain)).toMatchObject({ app: "personal-os" });

  await card.getByRole("button", { name: "Turn off" }).click();
  await expect(card.getByRole("button", { name: "Choose folder" })).toBeVisible();
});

test("nudges with the backup age where the browser can't back up on its own", async ({ page }) => {
  const now = Date.now();
  await page.addInitScript(({ lastAt, firstSeenAt }) => {
    delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker;
    if (!localStorage.getItem("personal-os:backup-health:v1")) {
      localStorage.setItem("personal-os:backup-health:v1", JSON.stringify({ state: { lastAt, firstSeenAt, history: [lastAt] }, version: 0 }));
    }
  }, { lastAt: now - 9 * DAY, firstSeenAt: now - 30 * DAY });
  await openEmpty(page, "/notes");
  const nudge = page.getByRole("region", { name: "Backups" });
  await expect(nudge.getByText("Last backup 9 days ago")).toBeVisible();
  await expect(nudge.getByRole("link", { name: "Back up automatically" })).toHaveCount(0);

  const download = page.waitForEvent("download");
  await nudge.getByRole("button", { name: "Download backup" }).click();
  expect((await download).suggestedFilename()).toMatch(/^personal-os-backup-.*\.json$/);
  await expect(nudge).toHaveCount(0);

  await page.goto("/settings");
  const card = page.locator("#backup");
  await expect(card.getByTestId("backup-age")).toHaveText("today");
  await expect(card.getByText(/can't save to a folder on its own/)).toBeVisible();
});

test("snoozes the backup reminder", async ({ page }) => {
  await page.addInitScript((firstSeenAt) => {
    if (!localStorage.getItem("personal-os:backup-health:v1")) {
      localStorage.setItem("personal-os:backup-health:v1", JSON.stringify({ state: { firstSeenAt, history: [] }, version: 0 }));
    }
  }, Date.now() - 8 * DAY);
  await openEmpty(page, "/notes");
  const nudge = page.getByRole("region", { name: "Backups" });
  await expect(nudge.getByText("No backup on this device yet")).toBeVisible();
  await nudge.getByRole("button", { name: "Remind me later" }).click();
  await expect(nudge).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(nudge).toHaveCount(0);
});
