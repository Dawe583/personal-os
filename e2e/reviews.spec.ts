import { expect, test, type Page } from "@playwright/test";
import { freezeDate } from "./fixed-date";

/** Screenshots wait for the entrance and period animations: every ancestor of both fully opaque. */
async function settled(page: Page) {
  await page.waitForFunction(() => {
    for (const id of ["review-period", "review-reflection"]) for (let el = document.querySelector(`[data-testid="${id}"]`); el; el = el.parentElement) if (getComputedStyle(el).opacity !== "1") return false;
    return true;
  });
}

async function sample(page: Page) {
  // Fix the reporting date without replacing Motion's animation timers.
  await freezeDate(page, new Date("2026-11-24T18:00:00Z"));
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
}

async function reflect(page: Page, wins: string) {
  const reflection = page.getByTestId("review-reflection");
  await reflection.getByRole("button", { name: "Go to question 1" }).click();
  await reflection.getByLabel("What went well?").fill(wins);
  await reflection.getByRole("button", { name: "Next" }).click();
  await reflection.getByLabel("What was hard?").fill("Too many meetings");
  await reflection.getByRole("button", { name: "Go to question 4" }).click();
  await reflection.getByRole("radio", { name: "Good" }).click();
  await reflection.getByRole("button", { name: "Save to journal" }).click();
}

test("reviews a week and a month against the period before and saves a reflection to the journal", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await sample(page);
  await page.goto("/reviews");

  await expect(page.getByTestId("review-period")).toHaveText("23 Nov – 29 Nov");
  await expect(page.getByText("Day 2 of 7 · compared with the same days before")).toBeVisible();
  for (const metric of ["spent", "tasks", "habits", "mood", "sleep", "time"]) await expect(page.getByTestId(`review-metric-${metric}`)).toBeVisible();
  await page.getByTestId("review-metric-sleep").click();
  await expect(page.getByTestId("review-metric-sleep")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Day by day · Sleep")).toBeVisible();

  await page.getByRole("radio", { name: "Month" }).click();
  await expect(page.getByTestId("review-period")).toHaveText("November 2026");
  await page.getByRole("button", { name: "Previous period" }).click();
  await expect(page.getByTestId("review-period")).toHaveText("October 2026");
  await expect(page.getByText("Compared with the month before")).toBeVisible();
  await page.getByRole("button", { name: "Back to now" }).click();
  await expect(page.getByRole("button", { name: "Next period" })).toBeDisabled();
  await page.getByRole("radio", { name: "Week" }).click();

  await settled(page);
  await page.screenshot({ path: "test-results/reviews-desktop.png", fullPage: true });

  await reflect(page, "Shipped the reviews");
  await expect(page.getByText("Review saved to the journal")).toBeVisible();
  await expect(page.getByTestId("review-saved")).toContainText("Saved in the journal on 24 November");

  await reflect(page, "Shipped the reviews twice");
  await page.goto("/journal");
  const pages = page.getByTestId("journal-pages");
  await expect(pages).toContainText("Shipped the reviews twice");
  await expect(pages.getByText("Weekly review · 2026-11-23 – 2026-11-29")).toHaveCount(1);
});

test("review fits a phone and opens offline", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await sample(page);
  await page.goto("/reviews");
  await expect(page.getByTestId("reviews-view")).toBeVisible();
  await settled(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "test-results/reviews-mobile.png" });
  await page.getByTestId("review-reflection").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/reviews-mobile-reflection.png" });

  await page.waitForFunction(async () => {
    await navigator.serviceWorker.ready;
    return !!navigator.serviceWorker.controller;
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId("review-period")).toHaveText("23 Nov – 29 Nov");
  await page.getByRole("radio", { name: "Month" }).click();
  await expect(page.getByTestId("review-period")).toHaveText("November 2026");
});
