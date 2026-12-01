import { expect, test, type Page } from "@playwright/test";
import { freezeDate } from "./fixed-date";

const TODAY = "2026-11-24";
const day = (n: number) => new Date(Date.parse(`${TODAY}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

async function sample(page: Page) {
  await freezeDate(page, new Date(`${TODAY}T18:00:00Z`));
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
  await expect.poll(() => readKey(page, "personal-os:diary:v1").then((d) => (d as unknown[] | undefined)?.length)).toBe(3);
}

const readKey = (page: Page, key: string) => page.evaluate((key) => new Promise<unknown>((resolve) => {
  const request = indexedDB.open("keyval-store");
  request.onsuccess = () => {
    const tx = request.result.transaction("keyval", "readonly");
    const read = tx.objectStore("keyval").get(key);
    read.onsuccess = () => resolve(read.result);
    tx.oncomplete = () => request.result.close();
  };
}), key);

/** Two months where longer nights come before better moods and more focus, logged straight into storage. */
async function twoMonths(page: Page) {
  const days = Array.from({ length: 60 }, (_, i) => i + 1).map((n) => {
    const sleep = 6 + ((n * 7) % 5) * 0.5;
    return { n, date: day(n), sleep, mood: Math.min(5, Math.max(1, Math.round(sleep - 4 + ((n % 3) - 1) * 0.6))), workout: n % 3 === 0 ? 20 + (n % 4) * 10 : 0, focus: Math.round(sleep * 12 + (n % 4) * 5) };
  });
  await page.evaluate((days) => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open("keyval-store");
    request.onsuccess = () => {
      const tx = request.result.transaction("keyval", "readwrite");
      const store = tx.objectStore("keyval");
      const at = new Date().toISOString();
      store.put({ goals: { sleep: 8, activeMinutes: 150 }, days: days.map((d) => ({ date: d.date, sleep: d.sleep, workouts: d.workout ? [{ id: `w${d.n}`, kind: "run", minutes: d.workout }] : [], updatedAt: at })) }, "personal-os:health:v1");
      store.put(days.map((d) => ({ id: `d${d.n}`, date: d.date, mood: d.mood, text: "", createdAt: at, updatedAt: at })), "personal-os:diary:v1");
      tx.oncomplete = () => { request.result.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
    const focus = JSON.parse(localStorage.getItem("personal-os:focus:v1") ?? '{"state":{},"version":0}');
    focus.state.log = Object.fromEntries(days.map((d) => [d.date, { sessions: 2, minutes: d.focus }]));
    localStorage.setItem("personal-os:focus:v1", JSON.stringify(focus));
  }), days);
  await page.reload();
}

/** Screenshots wait for the entrance animations: the detail, the open day and their ancestors fully opaque. */
async function settled(page: Page) {
  await page.waitForFunction(() => {
    for (const id of ["correlation-detail", "correlation-day"]) for (let el = document.querySelector(`[data-testid="${id}"]`); el; el = el.parentElement) if (getComputedStyle(el).opacity !== "1") return false;
    return true;
  });
}

test("says honestly when there are too few days, then finds a link and drills into the days behind it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await sample(page);
  await page.goto("/health");
  await page.getByRole("link", { name: "Correlations" }).click();
  await expect(page).toHaveURL(/\/health\/correlations$/);

  const sleepMood = page.getByTestId("correlation-sleep-mood");
  await expect(sleepMood).toContainText("Needs data");
  await sleepMood.click();
  await expect(page.getByTestId("correlation-headline")).toHaveText("Only 3 of 10 days have both sleep and mood.");
  await expect(page.getByTestId("correlation-days").getByRole("button")).toHaveCount(3);

  await twoMonths(page);
  await expect(page.getByTestId("correlation-summary")).toContainText("of 8 checks have enough days");
  await sleepMood.click();
  await expect(sleepMood).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("correlation-headline")).toHaveText("Strong link: sleep and mood rise together.");
  await expect(page.getByTestId("correlation-detail")).toContainText("· 60 days");
  await expect(page.getByTestId("correlation-chart").locator(".recharts-scatter-symbol")).toHaveCount(60);

  await page.getByRole("radio", { name: "30 days" }).click();
  await sleepMood.click();
  await expect(page.getByTestId("correlation-detail")).toContainText("· 30 days");
  const days = page.getByTestId("correlation-days").getByRole("button");
  await expect(days).toHaveCount(30);
  await page.getByRole("radio", { name: /^Days with sleep at least/ }).click();
  expect(await days.count()).toBeLessThan(30);
  await days.first().click();
  const whole = page.getByTestId("correlation-day");
  await expect(whole).toContainText("The whole day");
  await expect(whole).toContainText("Sleep");
  await expect(whole).toContainText("Focus time");

  await page.getByTestId("correlation-chart").locator(".recharts-scatter-symbol").last().click();
  await expect(whole).toBeVisible();
  // A full-page capture resizes the viewport under the chart, so the screenshot uses a tall viewport instead.
  await page.setViewportSize({ width: 1440, height: 1400 });
  await settled(page);
  await page.screenshot({ path: "test-results/correlations-desktop.png" });
  await page.getByRole("button", { name: "Close day" }).click();
  await expect(whole).toBeHidden();
});

test("correlations fit a phone and open offline", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await sample(page);
  await twoMonths(page);
  await page.goto("/health/correlations");
  await expect(page.getByTestId("correlation-list")).toBeVisible();
  await settled(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "test-results/correlations-mobile.png" });
  await page.getByTestId("correlation-sleep-mood").click();
  await page.getByTestId("correlation-days").getByRole("button").first().click();
  await expect(page.getByTestId("correlation-day")).toBeVisible();
  await settled(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByTestId("correlation-headline").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/correlations-mobile-detail.png" });

  await page.waitForFunction(async () => {
    await navigator.serviceWorker.ready;
    return !!navigator.serviceWorker.controller;
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId("correlation-sleep-mood")).toContainText("Strong link");
});
