// Measures how long the workspace save transaction takes for one Journal edit in a large
// workspace. Run against a production server: `npm run build && npm start -- --port 3100`,
// then `node scripts/save-benchmark.mjs [baseURL]`.
import { chromium } from "@playwright/test";

const baseURL = process.argv[2] ?? "http://127.0.0.1:3100";
const EDITS = 15;

const browser = await chromium.launch();
const context = await browser.newContext({ baseURL, locale: "en-US" });
await context.addInitScript(() => {
  const log = [];
  Reflect.set(window, "saveLog", log);
  const transaction = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function (names, mode, ...rest) {
    const tx = transaction.call(this, names, mode, ...rest);
    if (mode === "readwrite" && this.name === "keyval-store") {
      const entry = { start: performance.now(), keys: [] };
      Reflect.set(tx, "saveEntry", entry);
      tx.addEventListener("complete", () => log.push({ ms: performance.now() - entry.start, keys: entry.keys }));
    }
    return tx;
  };
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (value, key) {
    Reflect.get(this.transaction, "saveEntry")?.keys.push(key);
    return put.call(this, value, key);
  };
});
const page = await context.newPage();
await page.goto("/journal");
await page.getByRole("button", { name: "Start empty" }).click();
await page.getByTestId("journal-editor").waitFor();
await page.waitForFunction(() => Reflect.get(window, "saveLog").length > 0);

// A workspace a few years in: 6,000 tasks, 1,500 notes, 3 years of journal and health days.
await page.evaluate(() => new Promise((resolve, reject) => {
  const open = indexedDB.open("keyval-store");
  open.onsuccess = () => {
    const db = open.result;
    const tx = db.transaction("keyval", "readwrite");
    const store = tx.objectStore("keyval");
    {
      const text = (n) => "Lorem ipsum dolor sit amet, consectetur adipiscing elit. ".repeat(n);
      const at = new Date(2024, 0, 1).toISOString();
      const day = (i) => new Date(Date.UTC(2023, 0, 1 + i)).toISOString().slice(0, 10);
      const workspace = {
        projects: Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, name: `Project ${i}`, color: "blue", createdAt: at })),
        tasks: Array.from({ length: 6000 }, (_, i) => ({ id: `t${i}`, title: `Task ${i}`, note: text(2), status: i % 3 ? "done" : "todo", priority: i % 4, projectId: `p${i % 40}`, due: day(i % 1000), createdAt: at, order: i })),
        notes: Array.from({ length: 1500 }, (_, i) => ({ id: `n${i}`, title: `Note ${i}`, body: text(30), tags: ["work"], createdAt: at, updatedAt: at })),
        habits: [], goals: [], chat: [],
        diary: Array.from({ length: 1000 }, (_, i) => ({ id: `d${i}`, date: day(i), mood: 3, text: text(4), createdAt: at, updatedAt: at })),
        settings: { locale: "en" },
        stamp: "benchmark-seed",
      };
      const keys = store.getAllKeys();
      keys.onsuccess = () => {
        for (const key of keys.result) if (String(key).startsWith("personal-os:") && key !== "personal-os:calendar-feeds:v1") store.delete(key);
        store.put(workspace, "personal-os:v1");
      };
    };
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onabort = () => reject(tx.error);
  };
}));
await page.reload();
const editor = page.getByTestId("journal-editor");
await editor.waitFor();
await page.waitForTimeout(2000);
const firstLoad = await page.evaluate(() => Reflect.get(window, "saveLog").splice(0));

const times = [];
let lastKeys = [];
for (let i = 0; i < EDITS; i++) {
  await editor.getByRole("radio", { name: i % 2 ? "Good" : "Okay" }).click();
  await editor.getByRole("textbox").fill(`Benchmark entry ${i}`);
  await editor.getByRole("button", { name: "Save" }).click();
  await page.waitForFunction(() => Reflect.get(window, "saveLog").length > 0);
  await page.waitForTimeout(400);
  const log = await page.evaluate(() => Reflect.get(window, "saveLog").splice(0));
  times.push(...log.map((entry) => entry.ms));
  lastKeys = log.flatMap((entry) => entry.keys);
}
const sizes = await page.evaluate(() => new Promise((resolve) => {
  const open = indexedDB.open("keyval-store");
  open.onsuccess = () => {
    const store = open.result.transaction("keyval").objectStore("keyval");
    const keys = store.getAllKeys();
    const values = store.getAll();
    values.onsuccess = () => resolve(Object.fromEntries(keys.result.map((key, i) => [key, JSON.stringify(values.result[i] ?? null).length])));
  };
}));
times.sort((a, b) => a - b);
const median = times[Math.floor(times.length / 2)];
console.log(JSON.stringify({
  firstLoadWrites: firstLoad.map((entry) => ({ ms: Math.round(entry.ms), keys: entry.keys.length })),
  saves: times.length,
  medianMs: Math.round(median * 10) / 10,
  p90Ms: Math.round(times[Math.floor(times.length * 0.9)] * 10) / 10,
  keysPerSave: lastKeys.length,
  writtenKBPerSave: Math.round(lastKeys.reduce((sum, key) => sum + (sizes[key] ?? 0), 0) / 1000),
  storedMB: Math.round(Object.values(sizes).reduce((a, b) => a + b, 0) / 1e4) / 100,
  workspaceKeyKB: Math.round((sizes["personal-os:v1"] ?? 0) / 1000),
}, null, 2));
await browser.close();
