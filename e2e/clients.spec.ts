import { expect, test, type Page } from "@playwright/test";

const NOVA = "/clients?c=Studio%20Nova%20s.r.o.";

/** Screenshots wait for the entrance animation: every ancestor of the hero fully opaque. */
async function settled(page: Page) {
  await page.waitForFunction(() => {
    for (let el = document.querySelector('[data-testid="client-hero"]'); el; el = el.parentElement) if (getComputedStyle(el).opacity !== "1") return false;
    return true;
  });
}

async function sample(page: Page) {
  await page.clock.install({ time: new Date("2026-11-24T18:00:00Z") });
  await page.goto("/");
  await page.getByRole("button", { name: "Try sample data", exact: true }).click();
}

test("gathers a client's jobs, invoices, time, contracts and meetings with backlinks", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await sample(page);
  await page.goto("/jobs?job=job-demo");
  await page.getByTestId("client-link").first().click();
  await expect(page).toHaveURL(/\/clients\?c=Studio/);

  await expect(page.getByTestId("client-hero").getByRole("heading", { name: "Studio Nova s.r.o." })).toBeVisible();
  const modules = page.getByTestId("client-modules");
  for (const m of ["Jobs", "Invoices", "Time", "Contracts", "Meetings"]) await expect(modules.getByRole("button", { name: new RegExp(m) })).toBeEnabled();
  await expect(page.getByTestId("client-chart")).toBeVisible();
  await expect(page.getByTestId("client-upcoming")).toContainText("Call – Studio Nova");

  const timeline = page.getByTestId("client-timeline");
  await timeline.getByRole("button", { name: "Invoices", exact: true }).click();
  await expect(timeline.getByTestId("client-event").first()).toContainText(/Invoice issued|Payment received/);
  await expect(timeline.getByTestId("client-event").filter({ hasText: /^Time/ })).toHaveCount(0);
  // Filtered rows stay inside the timeline card instead of keeping the old list's height.
  const card = (await timeline.boundingBox())!;
  const last = (await timeline.getByTestId("client-event").last().boundingBox())!;
  expect(last.y + last.height).toBeLessThanOrEqual(card.y + card.height);
  await page.setViewportSize({ width: 1440, height: 1300 });
  await settled(page);
  await page.screenshot({ path: "test-results/clients-desktop.png" });

  await timeline.getByRole("button", { name: "All", exact: true }).click();
  await page.getByRole("link", { name: "All clients" }).click();
  await expect(page.getByTestId("client-card").filter({ hasText: "Studio Nova s.r.o." })).toBeVisible();
  await page.getByLabel("Search clients").fill("jan");
  await expect(page.getByTestId("client-card")).toHaveCount(1);
  await page.getByTestId("client-card").click();
  await expect(page.getByTestId("client-hero")).toContainText("jan@example.com");
  await page.getByTestId("client-hero").getByRole("link", { name: "People" }).click();
  await expect(page.getByTestId("people-detail").getByRole("heading", { name: "Jan Svoboda" })).toBeVisible();
  await expect(page.getByTestId("people-detail").getByTestId("client-link")).toHaveAttribute("href", "/clients?c=Jan%20Svoboda");
});

test("client page fits a phone and works offline", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await sample(page);
  await page.goto(NOVA);
  await expect(page.getByTestId("client-hero")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await settled(page);
  await page.screenshot({ path: "test-results/clients-mobile.png" });
  await page.getByTestId("client-timeline").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/clients-mobile-timeline.png" });

  await page.waitForFunction(async () => {
    await navigator.serviceWorker.ready;
    return !!navigator.serviceWorker.controller;
  });
  await page.goto("/clients");
  await page.goto(NOVA);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId("client-hero").getByRole("heading", { name: "Studio Nova s.r.o." })).toBeVisible();
  await page.getByRole("link", { name: "All clients" }).click();
  await expect(page.getByTestId("client-card").first()).toBeVisible();
});
