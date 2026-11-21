import { expect, test, type Page } from "@playwright/test";
import { createBackup, type FinanceBackup } from "../src/lib/backup";
import { DEFAULT_SETTINGS, emptyData } from "../src/lib/seed";

// Block external quote feeds during tests; workspace state and the PWA use the real production server.
test.beforeEach(async ({ context }) => {
  await context.route("**/api/market/**", (route) => route.fulfill({ json: { quotes: {} } }));
});

const titleField = (page: Page) => page.getByRole("textbox", { name: "Note title" });
const bodyField = (page: Page) => page.getByRole("textbox", { name: "Note text" });
const note = (title: string, body = "") => ({ id: "test-note", title, body, tags: [], createdAt: "2026-11-21T12:00:00.000Z", updatedAt: "2026-11-21T12:00:00.000Z" });
const finance: FinanceBackup = {
  positions: [{ id: "test-position", symbol: "AAPL", quantity: 8777, avgCost: 1234 }],
  alerts: [{ id: "test-alert", symbol: "AAPL", direction: "above", target: 999, createdAt: 1000, triggeredAt: null, triggeredPrice: null }],
  customTickers: [{ id: "AMD", name: "AMD", assetClass: "stock", currency: "USD", unit: "share", custom: true }],
};
const focus = { log: { "2026-11-21": { sessions: 4, minutes: 100 } } };
const backup = (title: string) => createBackup({ ...emptyData({ ...DEFAULT_SETTINGS, locale: "en" }), notes: [note(title)] }, new Date(), finance, focus);

async function restore(page: Page, data: object) {
  await page.locator('input[type="file"]').setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(data)) });
  const dialog = page.getByRole("dialog", { name: "Restore from backup?" });
  await expect(dialog.getByRole("button", { name: "Export current data" })).toBeVisible();
  await dialog.getByRole("button", { name: "Replace data" }).click();
}

async function createNote(page: Page, title: string, body: string) {
  await page.getByRole("button", { name: "New note", exact: true }).click();
  await titleField(page).fill(title);
  await bodyField(page).fill(body);
}

test("creates a recurring task and undoes completion and its next occurrence", async ({ page }) => {
  await page.goto("/tasks");
  const input = page.getByRole("textbox", { name: "Add a task…" });
  await input.fill("Water basil");
  await input.press("Enter");
  const task = page.getByRole("button", { name: /Water basil/ });
  await task.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Repeat").selectOption("daily");
  await dialog.getByRole("button", { name: "Close" }).click();
  await task.locator("..").getByRole("checkbox", { name: "Mark as done" }).click();
  await expect(page.getByText(/Water basil · Next occurrence/i)).toBeVisible();
  await expect(task.getByText("Tomorrow", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(task).toHaveCount(1);
  await expect(task.getByText("Today", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Done \d+ Show/ })).toHaveCount(0);
});

test("keeps a note edit across an offline reload", async ({ page, context }) => {
  await page.goto("/notes");
  await createNote(page, "Offline note", "Original");
  await page.waitForFunction(async () => {
    await navigator.serviceWorker.ready;
    return !!navigator.serviceWorker.controller;
  });
  await context.setOffline(true);
  await bodyField(page).fill("Written and saved offline");
  await page.reload();
  await page.getByText("Offline note", { exact: true }).first().click();
  await expect(bodyField(page)).toHaveValue("Written and saved offline");
});

test("keeps tabs in sync without overwriting simultaneous local edits", async ({ page, context }) => {
  await page.goto("/settings");
  await expect(page.getByText("Workspace saved", { exact: true })).toBeVisible();
  const other = await context.newPage();
  await Promise.all([page.goto("/notes"), other.goto("/notes")]);
  await createNote(page, "Shared note", "First tab");
  await other.getByText("Shared note", { exact: true }).first().click();
  await expect(bodyField(other)).toHaveValue("First tab");

  // Hold IndexedDB writes in both tabs until both are editing from the same saved stamp.
  for (const tab of [page, other]) {
    await tab.evaluate(() => {
      const original = IDBDatabase.prototype.transaction;
      Object.assign(window, { holdWrites: true });
      IDBDatabase.prototype.transaction = function (stores, mode, options) {
        if (mode === "readwrite" && Reflect.get(window, "holdWrites")) throw new DOMException("Test write hold", "InvalidStateError");
        return original.call(this, stores, mode, options);
      };
    });
  }
  await bodyField(page).fill("Version from tab one");
  await bodyField(other).fill("Version from tab two");
  for (const tab of [page, other]) {
    await expect(tab.getByRole("alert").getByText("Could not save the workspace on this device.")).toBeVisible();
    await tab.evaluate(() => Reflect.set(window, "holdWrites", false));
  }
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.getByRole("alert").getByText("Could not save the workspace on this device.")).toHaveCount(0);
  await other.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(other.getByRole("alert").getByText(/Another tab changed/)).toBeVisible();
  await expect(bodyField(other)).toHaveValue("Version from tab two");
  const rescue = other.waitForEvent("download");
  await other.getByRole("button", { name: "Download rescue backup" }).click();
  expect((await rescue).suggestedFilename()).toMatch(/^personal-os-backup-.*\.json$/);
  await page.reload();
  await page.getByText("Shared note", { exact: true }).first().click();
  await expect(bodyField(page)).toHaveValue("Version from tab one");
});

for (const version of [1, 2, 3, 4]) {
  test(`restores a v${version} backup and verifies it after reload`, async ({ page }) => {
    const existing = backup("Before restore");
    await page.goto("/settings");
    await restore(page, existing);
    await expect(page.getByText("Data imported", { exact: true })).toBeVisible();
    const incoming = backup(`Restored from v${version}`);
    await restore(page, {
      ...incoming, version,
      finance: version >= 2 ? { ...finance, positions: [], alerts: [] } : undefined,
      focus: version >= 3 ? { log: {} } : undefined,
    });
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText("Workspace saved", { exact: true })).toBeVisible();
    await page.goto("/notes");
    await expect(page.getByText(`Restored from v${version}`, { exact: true })).toBeVisible();
    await expect(page.getByText("Before restore", { exact: true })).toHaveCount(0);
    const values = await page.evaluate(() => ({
      portfolio: JSON.parse(localStorage.getItem("personal-os:finance:portfolio:v1")!).state,
      focus: JSON.parse(localStorage.getItem("personal-os:focus:v1")!).state.log,
    }));
    expect(values.portfolio.positions).toHaveLength(version === 1 ? 1 : 0);
    expect(values.portfolio.alerts).toHaveLength(version === 1 ? 1 : 0);
    expect(values.focus).toEqual(version <= 2 ? focus.log : {});
  });
}

test("does not report a successful restore if a device-specific write fails", async ({ page }) => {
  await page.goto("/settings");
  await restore(page, backup("Prior note"));
  await expect(page.getByText("Data imported", { exact: true })).toBeVisible();
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "personal-os:focus:v1") throw new DOMException("Test quota", "QuotaExceededError");
      return original.call(this, key, value);
    };
  });
  await restore(page, { ...backup("Should not appear"), finance: { positions: [], alerts: [], customTickers: [] } });
  await expect(page.getByText(/Could not confirm the entire restore/)).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Restore from backup?" })).toBeVisible();
  await page.goto("/notes");
  await expect(page.getByText("Prior note", { exact: true })).toBeVisible();
  await expect(page.getByText("Should not appear")).toHaveCount(0);
  const portfolio = await page.evaluate(() => JSON.parse(localStorage.getItem("personal-os:finance:portfolio:v1")!).state);
  expect(portfolio.positions).toEqual(finance.positions);
});

test("does not overwrite existing data when IndexedDB is unreadable", async ({ page }) => {
  await page.goto("/settings");
  await restore(page, backup("Keep me"));
  await expect(page.getByText("Data imported", { exact: true })).toBeVisible();
  await page.addInitScript(() => {
    const original = IDBFactory.prototype.open;
    Object.assign(window, { blockRead: true });
    IDBFactory.prototype.open = function (name, version) {
      if (Reflect.get(window, "blockRead")) throw new DOMException("Test unavailable storage", "SecurityError");
      return original.call(this, name, version);
    };
  });
  await page.goto("/notes");
  await expect(page.getByRole("alert").getByText(/Could not read your saved workspace/)).toBeVisible();
  await page.evaluate(() => Reflect.set(window, "blockRead", false));
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.getByText("Keep me", { exact: true })).toBeVisible();
});

test("finance summaries and subsequent prompts do not make a model request", async ({ page, context, request }) => {
  await page.goto("/settings");
  await restore(page, backup("Private workspace title"));
  await expect(page.getByText("Data imported", { exact: true })).toBeVisible();
  const requests: { url: string; body: string | null }[] = [];
  context.on("request", (outgoing) => requests.push({ url: outgoing.url(), body: outgoing.postData() }));
  await page.goto("/assistant");
  await page.getByRole("button", { name: "Portfolio summary" }).click();
  await expect(page.getByText(/Positions: 1/)).toBeVisible();
  await page.getByRole("button", { name: "Daily summary" }).click();
  await expect(page.getByText("Answered on this device")).toHaveCount(2);
  expect(requests.some(({ url }) => new URL(url).pathname === "/api/assistant")).toBe(false);
  expect(JSON.stringify(requests)).not.toMatch(/8777|Private workspace title|Positions: 1/);
  expect((await request.post("/api/assistant", { data: { messages: [] } })).status()).toBe(404);
});
