import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { fillDate } from "./date";

async function empty(page: Page) {
  await page.goto("/jobs");
  await page.getByRole("button", { name: "Start empty" }).click();
}

async function create(page: Page, title = "Website delivery", withRate = true) {
  await page.getByRole("button", { name: "New job", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New job" });
  await expect(dialog.getByRole("button", { name: "Create job", exact: true })).toBeInViewport();
  await expect(dialog.getByRole("button", { name: "Cancel", exact: true })).toBeInViewport();
  await dialog.getByLabel("Job name", { exact: true }).fill(title);
  await dialog.getByRole("combobox", { name: "Client", exact: true }).fill("Studio Nova");
  await dialog.getByLabel("Price excluding VAT", { exact: true }).fill("60000");
  await dialog.getByLabel("Planned hours", { exact: true }).fill("50");
  if (withRate) await dialog.getByLabel("Internal hourly cost", { exact: true }).fill("650");
  await dialog.getByLabel("Included scope and revisions", { exact: true }).fill("Five pages, two rounds of revisions");
  await fillDate(dialog.getByLabel("Baseline deadline", { exact: true }), "2026-12-01");
  await dialog.getByRole("button", { name: "Create job", exact: true }).click();
  // The overview renders a matching h2 before the detail navigation commits.
  await expect(page).toHaveURL(/\/jobs\?job=/);
  await expect(page.getByRole("heading", { name: title, exact: true, level: 1 })).toBeVisible();
}

async function tab(page: Page, name: string) {
  await page.getByRole("radiogroup").getByText(name, { exact: true }).click();
  await expect(page.getByRole("radio", { name, exact: true })).toBeChecked();
}

test("forecasts fixed-price margin, records only evidenced approvals and exports a client-safe brief", async ({ page, context }) => {
  await empty(page);
  await create(page);
  const url = page.url();
  await expect(page.getByTestId("job-metrics")).toContainText("Not enough data");
  await page.getByLabel("Estimated remaining minutes", { exact: true }).fill("1200");
  await page.getByLabel("Projected direct expenses (CZK)", { exact: true }).fill("3700");
  await page.getByRole("button", { name: "Save forecast" }).click();
  await tab(page, "Work log");
  for (const date of ["2026-11-01", "2026-11-02", "2026-11-03"]) {
    await fillDate(page.getByLabel("Date", { exact: true }), date);
    await page.getByLabel("Minutes", { exact: true }).fill("840");
    await page.getByLabel("Work description (internal)", { exact: true }).fill("PRIVATE work notes");
    await page.getByRole("button", { name: "Log work", exact: true }).click();
  }
  await tab(page, "Budget & scope");
  await expect(page.getByTestId("job-metrics")).toContainText("62 h");
  await expect(page.getByTestId("job-metrics")).toContainText("26.7 %");
  await expect(page.getByTestId("job-progress")).toContainText("12 h over plan");

  await tab(page, "Extra work & output");
  await page.getByLabel("Requested change", { exact: true }).fill("Second language");
  await page.getByLabel("Price excluding VAT (CZK)", { exact: true }).fill("8000");
  await page.getByLabel("Additional planned minutes", { exact: true }).fill("480");
  await page.getByLabel("Deadline impact (calendar days)", { exact: true }).fill("3");
  await page.getByRole("button", { name: "Propose extra work", exact: true }).click();
  const change = page.getByTestId("job-change");
  await expect(change.getByRole("button", { name: "Record approval" })).toBeDisabled();
  await expect(page.getByTestId("job-client-output")).not.toContainText("Second language");
  await change.getByLabel("Decision evidence or reason").fill("Client email, 22 November");
  await change.getByRole("button", { name: "Record approval" }).click();
  await expect(change).toContainText("Approved");
  await expect(change.getByRole("button", { name: "Record rejection" })).toHaveCount(0);
  const output = page.getByTestId("job-client-output");
  await expect(output).toContainText("Second language");
  await expect(output).not.toContainText("PRIVATE");
  const downloaded = page.waitForEvent("download");
  await output.getByRole("button", { name: "Download billing brief" }).click();
  const file = await downloaded;
  const brief = await readFile((await file.path())!, "utf8");
  expect(brief).toContain("68,000");
  expect(brief).not.toMatch(/PRIVATE|650|3,700/);

  const other = await context.newPage();
  await other.goto(url);
  await expect(other.getByTestId("job-metrics")).toContainText("68,000");
  await other.getByLabel("Estimated remaining minutes", { exact: true }).fill("60");
  await other.getByRole("button", { name: "Save forecast" }).click();
  await tab(page, "Budget & scope");
  await expect(page.getByTestId("job-metrics")).toContainText("43 h");
  await page.reload();
  await expect(page.getByLabel("Estimated remaining minutes", { exact: true })).toHaveValue("60");
  await other.close();
  await page.getByRole("button", { name: "Mark completed" }).click();
  await expect(page.getByTestId("job-metrics")).toContainText("42 h");
  await page.getByRole("button", { name: "Reopen job" }).click();
  await expect(page.getByTestId("job-metrics")).toContainText("43 h");
  await page.getByRole("button", { name: "Mark completed" }).click();
  await page.getByRole("link", { name: "All jobs", exact: true }).click();
  await expect(page.getByTestId("jobs-list")).not.toContainText("Website delivery");
  await tab(page, "Completed");
  await page.getByRole("link", { name: /Website delivery/ }).click();
  await page.getByRole("button", { name: "Delete job", exact: true }).click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Website delivery", exact: true })).toBeVisible();
});

test("maps work CSV with duplicate protection and preserves stored rates", async ({ page }) => {
  await empty(page);
  await create(page);
  await tab(page, "Work log");
  await page.getByText("Import work CSV", { exact: true }).click();
  const csv = "date,minutes,note\n2026-11-01,60,Design\n2026-11-01,60,Design\n2026-02-30,60,Bad date";
  await page.getByLabel("CSV contents", { exact: true }).fill(csv);
  await expect(page.getByRole("status").filter({ hasText: "1 ready" })).toContainText("1 duplicates · 1 invalid rows");
  await page.getByRole("button", { name: "Import previewed entries" }).click();
  await page.getByLabel("CSV contents", { exact: true }).fill(csv);
  await expect(page.getByRole("button", { name: "Import previewed entries" })).toBeDisabled();
  await tab(page, "Budget & scope");
  await page.getByLabel("Internal hourly cost (CZK)", { exact: true }).fill("900");
  await page.getByRole("button", { name: "Save forecast" }).click();
  await tab(page, "Work log");
  await expect(page.getByText(/Stored hourly cost:.*650/)).toBeVisible();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name: "Internal work CSV" }).click();
  const file = await downloaded;
  expect(await readFile((await file.path())!, "utf8")).toContain("2026-11-01,60,Design,650,CZK");
});

test("validates CSV quoting and dialect before booking work", async ({ page }) => {
  await empty(page);
  await create(page);
  await tab(page, "Work log");
  await page.getByText("Import work CSV", { exact: true }).click();
  const csv = page.getByRole("textbox", { name: "CSV contents", exact: true });
  await csv.fill('date,minutes,note\n2026-11-02,60,"Unclosed\n2026-11-03,120,Later');
  await expect(page.getByRole("alert").filter({ hasText: "unclosed CSV quote" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Import previewed entries" })).toHaveCount(0);
  await csv.fill("date;minutes;note\n2026-11-02;60;-One, two, three, four, five");
  await expect(page.getByRole("status").filter({ hasText: "1 ready" })).toBeVisible();
  await page.getByRole("button", { name: "Import previewed entries" }).click();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name: "Internal work CSV" }).click();
  const file = await downloaded;
  await csv.fill(await readFile((await file.path())!, "utf8"));
  await expect(page.getByRole("status").filter({ hasText: "0 ready" })).toContainText("1 duplicates");
  await expect(page.getByRole("button", { name: "Import previewed entries" })).toBeDisabled();
});

test("preserves jobs when an older cached client rewrites only known workspace fields", async ({ page }) => {
  await empty(page);
  await create(page, "Version-safe job");
  await expect.poll(() => page.evaluate(() => new Promise<boolean>((resolve) => {
    const open = indexedDB.open("keyval-store");
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("keyval", "readonly");
      const read = tx.objectStore("keyval").get("personal-os:jobs:v1");
      read.onsuccess = () => resolve(Array.isArray(read.result) && read.result.length === 1);
      tx.oncomplete = () => db.close();
    };
  }))).toBe(true);
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open("keyval-store");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("keyval", "readwrite");
      const store = tx.objectStore("keyval");
      const read = store.get("personal-os:v1");
      read.onsuccess = () => {
        const workspace = read.result;
        delete workspace.jobs;
        workspace.stamp = "simulated-older-tab-save";
        store.put(workspace, "personal-os:v1");
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Version-safe job", exact: true })).toBeVisible();
  await page.getByLabel("Estimated remaining minutes", { exact: true }).fill("60");
  await page.getByRole("button", { name: "Save forecast" }).click();
  await page.reload();
  await expect(page.getByLabel("Estimated remaining minutes", { exact: true })).toHaveValue("60");
});

test("creates and reloads a brand-new job offline and fits a phone", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await empty(page);
  await page.waitForFunction(async () => { await navigator.serviceWorker.ready; return !!navigator.serviceWorker.controller; });
  await context.setOffline(true);
  await create(page, "Offline job", false);
  await expect(page.getByTestId("job-metrics")).toContainText("Not enough data");
  await page.getByLabel("Estimated remaining minutes", { exact: true }).fill("60");
  await page.getByRole("button", { name: "Save forecast" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Offline job", exact: true })).toBeVisible();
  await expect(page.getByLabel("Estimated remaining minutes", { exact: true })).toHaveValue("60");
  for (const name of ["Budget & scope", "Work log", "Extra work & output"]) {
    await tab(page, name);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.getByRole("button", { name: "Delete job", exact: true }).click();
  await expect(page.getByTestId("jobs-list")).not.toContainText("Offline job");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Offline job", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Estimated remaining minutes", { exact: true })).toHaveValue("60");
});
