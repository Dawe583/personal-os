import { expect, test, type Page } from "@playwright/test";
import { createBackup, type FinanceBackup } from "../src/lib/backup";
import { encryptBackup } from "../src/lib/backup-crypto";
import { DEFAULT_SETTINGS, emptyData } from "../src/lib/seed";
import { dateValue } from "./date";

// Block external quote feeds during tests; workspace state and the PWA use the real production server.
test.beforeEach(async ({ context }) => {
  await context.route("**/api/market/**", (route) => route.fulfill({ json: { quotes: [], errors: [] } }));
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

async function openEmpty(page: Page, path: string) {
  await page.goto(path);
  await page.getByRole("button", { name: "Start empty" }).click();
}

async function restore(page: Page, data: object) {
  await page.locator('input[type="file"]').setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(data)) });
  const dialog = page.getByRole("dialog", { name: "Restore from backup?" });
  await expect(dialog.getByRole("button", { name: "Export current data" })).toBeVisible();
  await dialog.getByRole("button", { name: "Replace data" }).click();
}

async function storedWorkspaceValue<T>(page: Page, key: string): Promise<T | undefined> {
  return page.evaluate((key) => new Promise<T | undefined>((resolve, reject) => {
    const open = indexedDB.open("keyval-store");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const read = db.transaction("keyval").objectStore("keyval").get(key);
      read.onerror = () => { db.close(); reject(read.error); };
      read.onsuccess = () => { db.close(); resolve(read.result); };
    };
  }), key);
}

async function createNote(page: Page, title: string, body: string) {
  await page.getByLabel("New note", { exact: true }).click();
  await titleField(page).fill(title);
  await bodyField(page).fill(body);
}

test("creates a recurring task and undoes completion and its next occurrence", async ({ page }) => {
  await openEmpty(page, "/tasks");
  const input = page.getByRole("textbox", { name: "Add a task…" });
  await input.fill("Water basil");
  await input.press("Enter");
  const task = page.getByRole("button", { name: /Water basil/ });
  await task.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Repeat").selectOption("daily");
  await page.keyboard.press("Escape");
  await task.locator("..").getByRole("checkbox", { name: "Mark as done" }).click();
  await expect(page.getByText("Water basil · Next: Tomorrow", { exact: true })).toBeVisible();
  await expect(task.getByText("Tomorrow", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(task).toHaveCount(1);
  await expect(task.getByText("Tomorrow", { exact: true })).toHaveCount(0);
  await expect(task.locator("..").getByRole("checkbox", { name: "Mark as done" })).not.toBeChecked();
});

test("recovers a task after its IndexedDB save is interrupted", async ({ page }) => {
  await openEmpty(page, "/tasks");
  await expect.poll(() => storedWorkspaceValue(page, "personal-os:v1")).toMatchObject({ format: 2, stamp: expect.any(String) });
  await page.evaluate(() => {
    const original = IDBDatabase.prototype.transaction;
    Object.assign(window, { holdWorkspaceWrites: true });
    IDBDatabase.prototype.transaction = function (stores, mode, options) {
      if (mode === "readwrite" && Reflect.get(window, "holdWorkspaceWrites")) {
        throw new DOMException("Synthetic interrupted write", "InvalidStateError");
      }
      return original.call(this, stores, mode, options);
    };
  });

  const title = "Synthetic task recovered after interrupted save";
  const task = page.getByRole("textbox", { name: "Add a task…" });
  await task.fill(title);
  await task.press("Enter");
  await expect(page.getByRole("button", { name: new RegExp(title) })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "Could not save the workspace on this device." })).toBeVisible();

  const journalTasks = await page.evaluate(() => {
    window.dispatchEvent(new Event("pagehide"));
    return JSON.parse(localStorage.getItem("personal-os:v1:journal")!).data.tasks as { title: string }[];
  });
  expect(journalTasks.some((item) => item.title === title)).toBe(true);

  await page.reload();
  await expect(page.getByRole("button", { name: new RegExp(title) })).toBeVisible();
  await expect.poll(() => storedWorkspaceValue<{ title: string }[]>(page, "personal-os:tasks:v1")).toContainEqual(expect.objectContaining({ title }));
  await page.reload();
  await expect(page.getByRole("button", { name: new RegExp(title) })).toBeVisible();
});

test("keeps a note edit across an offline reload", async ({ page, context }) => {
  await openEmpty(page, "/notes");
  await createNote(page, "Offline note", "Original");
  await page.waitForFunction(async () => {
    await navigator.serviceWorker.ready;
    return !!navigator.serviceWorker.controller;
  });
  await context.setOffline(true);
  await bodyField(page).fill("Written and saved offline");
  await page.reload();
  await page.getByText("Offline note", { exact: true }).first().click();
  await page.getByRole("radio", { name: "Edit", exact: true }).click();
  await expect(bodyField(page)).toHaveValue("Written and saved offline");
});

test("migrates a whole-workspace record from an older version on its first save", async ({ page }) => {
  await openEmpty(page, "/notes");
  const legacy = { ...emptyData({ ...DEFAULT_SETTINGS, locale: "en" }), notes: [note("Legacy note", "Before update")], stamp: "legacy" };
  const storage = (seed?: object) => page.evaluate((seed) => new Promise<Record<string, unknown>>((resolve, reject) => {
    const open = indexedDB.open("keyval-store");
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("keyval", "readwrite");
      const store = tx.objectStore("keyval");
      const records: Record<string, unknown> = {};
      const keys = store.getAllKeys();
      keys.onsuccess = () => {
        for (const key of keys.result as string[]) {
          if (!seed) store.get(key).onsuccess = (event) => { records[key] = (event.target as IDBRequest).result; };
          else if (key.startsWith("personal-os:") && key !== "personal-os:calendar-feeds:v1") store.delete(key);
        }
        if (seed) store.put(seed, "personal-os:v1");
      };
      tx.oncomplete = () => { db.close(); resolve(records); };
      tx.onabort = () => reject(tx.error);
    };
  }), seed);
  await storage(legacy);
  await page.reload();
  await page.getByText("Legacy note", { exact: true }).first().click();
  await page.getByRole("radio", { name: "Edit", exact: true }).click();
  await bodyField(page).fill("After update");
  await expect.poll(async () => ((await storage())["personal-os:notes:v1"] as { body: string }[] | undefined)?.[0]?.body).toBe("After update");
  const records = await storage();
  expect(records["personal-os:v1"]).toEqual({ format: 2, stamp: expect.any(String) });
  expect(records["personal-os:settings:v1"]).toMatchObject({ locale: "en" });
  await page.reload();
  await page.getByText("Legacy note", { exact: true }).first().click();
  await page.getByRole("radio", { name: "Edit", exact: true }).click();
  await expect(bodyField(page)).toHaveValue("After update");
});

test("keeps tabs in sync without overwriting simultaneous local edits", async ({ page, context }) => {
  await openEmpty(page, "/settings");
  await expect(page.getByText("Workspace saved", { exact: true })).toBeVisible();
  const other = await context.newPage();
  await Promise.all([page.goto("/notes"), other.goto("/notes")]);
  await createNote(page, "Shared note", "First tab");
  await other.getByText("Shared note", { exact: true }).first().click();
  await other.getByRole("radio", { name: "Edit", exact: true }).click();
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
    await expect(tab.getByRole("alert").filter({ hasText: "Could not save the workspace on this device." })).toBeVisible();
  }
  await page.evaluate(() => Reflect.set(window, "holdWrites", false));
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect.poll(() => page.evaluate(() => new Promise<string | undefined>((resolve, reject) => {
    const open = indexedDB.open("keyval-store");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const read = db.transaction("keyval").objectStore("keyval").get("personal-os:notes:v1");
      read.onerror = () => { db.close(); reject(read.error); };
      read.onsuccess = () => {
        db.close();
        resolve(read.result?.find((note: { title: string }) => note.title === "Shared note")?.body);
      };
    };
  }))).toBe("Version from tab one");
  await other.evaluate(() => Reflect.set(window, "holdWrites", false));
  await other.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(other.getByRole("alert").filter({ hasText: "Another tab changed" })).toBeVisible();
  await expect(bodyField(other)).toHaveValue("Version from tab two");
  const rescue = other.waitForEvent("download");
  await other.getByRole("button", { name: "Download rescue backup" }).click();
  expect((await rescue).suggestedFilename()).toMatch(/^personal-os-backup-.*\.json$/);
  await page.reload();
  await page.getByText("Shared note", { exact: true }).first().click();
  await page.getByRole("radio", { name: "Edit", exact: true }).click();
  await expect(bodyField(page)).toHaveValue("Version from tab one");
});

for (const version of [1, 2, 3, 4]) {
  test(`restores a v${version} backup and verifies it after reload`, async ({ page }) => {
    const existing = backup("Before restore");
    await openEmpty(page, "/settings");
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
  await openEmpty(page, "/settings");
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
  await expect(page.getByRole("region", { name: "Note library", exact: true }).getByText("Prior note", { exact: true })).toBeVisible();
  await expect(page.getByText("Should not appear")).toHaveCount(0);
  const portfolio = await page.evaluate(() => JSON.parse(localStorage.getItem("personal-os:finance:portfolio:v1")!).state);
  expect(portfolio.positions).toEqual(finance.positions);
});

test("does not overwrite existing data when IndexedDB is unreadable", async ({ page }) => {
  await openEmpty(page, "/settings");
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
  await expect(page.getByRole("alert").filter({ hasText: "Could not read your saved workspace" })).toBeVisible();
  await page.evaluate(() => Reflect.set(window, "blockRead", false));
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.getByRole("region", { name: "Note library", exact: true }).getByText("Keep me", { exact: true })).toBeVisible();
});

test("cloud chat sends only messages from its separate opt-in session", async ({ page, context }) => {
  await openEmpty(page, "/settings");
  await restore(page, backup("Private workspace title"));
  await expect(page.getByText("Data imported", { exact: true })).toBeVisible();
  const requests: { url: string; body: string | null }[] = [];
  context.on("request", (outgoing) => requests.push({ url: outgoing.url(), body: outgoing.postData() }));
  const cloudBodies: unknown[] = [];
  await context.route("**/api/assistant", (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { configured: true } });
    cloudBodies.push(route.request().postDataJSON());
    return route.fulfill({ json: { reply: "Cloud reply" } });
  });
  await page.goto("/assistant");
  const cloud = page.getByRole("button", { name: "Cloud chat", exact: true });
  await expect(cloud).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "Portfolio summary" }).click();
  await expect(page.getByText(/Positions: 1/)).toBeVisible();
  await page.getByRole("button", { name: "Daily summary" }).click();
  await expect(page.getByText("Answered on this device")).toHaveCount(2);
  expect(cloudBodies).toHaveLength(0);
  await cloud.click();
  await expect(page.getByText(/only the modules you share below. Local chat and portfolio summaries are not included/)).toBeVisible();
  await expect(page.getByText(/Positions: 1/)).toHaveCount(0);
  await page.getByLabel("Cloud access token").fill("test_access_token".repeat(2));
  const composer = page.getByRole("textbox", { name: /^Ask/ });
  await composer.fill("My cloud question");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Cloud reply", { exact: true })).toBeVisible();
  await composer.fill("Follow-up");
  await composer.press("Enter");
  await expect(page.getByText("Cloud reply", { exact: true })).toHaveCount(2);
  expect(cloudBodies).toEqual([
    { locale: "en", messages: [{ role: "user", content: "My cloud question" }] },
    { locale: "en", messages: [
      { role: "user", content: "My cloud question" },
      { role: "assistant", content: "Cloud reply" },
      { role: "user", content: "Follow-up" },
    ] },
  ]);
  expect(JSON.stringify(requests)).not.toMatch(/8777|Private workspace title|Positions: 1/);
  await cloud.click();
  await expect(page.getByText(/Positions: 1/)).toBeVisible();
  await cloud.click();
  await expect(page.getByLabel("Cloud access token")).toHaveValue("");
  await expect(page.getByText("Cloud reply", { exact: true })).toHaveCount(0);
});

test("restores a password-encrypted backup only with the right password", async ({ page }) => {
  await openEmpty(page, "/settings");
  const envelope = await encryptBackup(JSON.stringify(backup("Encrypted note")), "correct horse", 1000);
  await page.locator('input[type="file"]').setInputFiles({ name: "vault.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(envelope)) });
  const unlock = page.getByRole("dialog", { name: "Unlock backup" });
  await unlock.getByLabel("Password").fill("wrong horse");
  await unlock.getByRole("button", { name: "Unlock" }).click();
  await expect(unlock.getByRole("alert")).toHaveText("Wrong password, or the file is damaged.");
  await unlock.getByLabel("Password").fill("correct horse");
  await unlock.getByRole("button", { name: "Unlock" }).click();
  const dialog = page.getByRole("dialog", { name: "Restore from backup?" });
  await expect(dialog.getByText("vault.json")).toBeVisible();
  await dialog.getByRole("button", { name: "Replace data" }).click();
  await expect(page.getByText("Data imported", { exact: true })).toBeVisible();
  await page.goto("/notes");
  await expect(page.getByText("Encrypted note").first()).toBeVisible();
});

test("exports an encrypted backup that hides workspace contents", async ({ page }) => {
  await openEmpty(page, "/settings");
  await page.getByRole("button", { name: "Export encrypted" }).click();
  const dialog = page.getByRole("dialog", { name: "Encrypt backup" });
  const confirm = dialog.getByRole("button", { name: "Encrypt and download" });
  await dialog.getByLabel("Password", { exact: true }).fill("short");
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel("Password", { exact: true }).fill("correct horse");
  await dialog.getByLabel("Repeat password").fill("correct hors");
  await expect(dialog.getByRole("alert")).toHaveText("The passwords do not match.");
  await dialog.getByLabel("Repeat password").fill("correct horse");
  const download = page.waitForEvent("download");
  await confirm.click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^personal-os-backup-.*-encrypted\.json$/);
  const text = await (await file.createReadStream()).toArray().then((chunks) => Buffer.concat(chunks).toString());
  expect(JSON.parse(text)).toMatchObject({ app: "personal-os", format: "encrypted", cipher: { name: "AES-GCM" } });
  expect(text).not.toContain("tasks");
});

test("fills Quick capture fields from a natural-language task", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-21T12:00:00") });
  await openEmpty(page, "/");
  await page.getByRole("button", { name: "Quick capture" }).first().click();
  const capture = page.getByRole("dialog", { name: "Quick capture" });
  const draft = capture.getByRole("textbox", { name: "What needs to be done?" });
  await draft.fill("Pay rent every month 1.12. !!");
  await expect(dateValue(capture.getByLabel("Due date"))).toContainText("01/12/2026");
  await expect(capture.getByLabel("Repeat")).toHaveValue("monthly");
  // Confirm an already-suggested priority, then remove its shorthand. The
  // explicit choice must survive re-parsing instead of reverting to none.
  const priority = capture.getByRole("radiogroup", { name: "Priority", exact: true });
  await expect(priority.getByRole("radio", { name: "Medium", exact: true })).toBeChecked();
  await priority.getByRole("radio", { name: "Medium", exact: true }).click();
  await draft.fill("Pay rent every month 1.12.");
  await expect(priority.getByRole("radio", { name: "Medium", exact: true })).toBeChecked();
  await capture.getByLabel("Repeat").selectOption("weekly");
  await draft.press("Enter");
  await page.goto("/tasks");
  const task = page.getByRole("button", { name: /^Pay rent/ });
  await expect(task).toBeVisible();
  await task.click();
  await expect(dateValue(page.getByRole("dialog").getByLabel("Due date"))).toContainText("01/12/2026");
  await expect(page.getByRole("dialog").getByRole("radio", { name: "Medium", exact: true })).toBeChecked();
});
