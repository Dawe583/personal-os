// Measure layout metrics per route: container width, header margins, card radius/padding.
import { chromium } from "@playwright/test";
const ROUTES = [
  "/", "/tasks", "/notes", "/habits", "/journal", "/reviews", "/health", "/learning",
  "/people", "/documents", "/invoices", "/cashflow", "/taxes", "/records", "/clients",
  "/offers", "/jobs", "/time", "/expenses", "/contracts", "/trips", "/meet", "/assets",
  "/github", "/snippets", "/status", "/launches", "/assistant", "/finance", "/market-calendar",
  "/omp", "/budget", "/subscriptions", "/settings", "/capture", "/assistant/client-reports",
  "/health/correlations", "/health/import",
];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await ctx.newPage();
await page.goto("http://localhost:3100/");
const b = page.locator("main button");
await b.first().waitFor({ state: "visible", timeout: 10000 }).catch(() => {});
if (await b.count() === 2) { await b.last().click(); await page.waitForTimeout(1500); }
for (const route of ROUTES) {
  await page.goto(`http://localhost:3100${route}`);
  await page.waitForTimeout(700);
  const m = await page.evaluate(() => {
    const page_ = document.querySelector(".workspace-page");
    const header = document.querySelector(".page-heading");
    const cs = (el, prop) => el ? getComputedStyle(el)[prop] : null;
    const cards = [...document.querySelectorAll("section, .card, [class*='card']")].filter(el => {
      const r = getComputedStyle(el).borderRadius;
      return r && r !== "0px";
    }).slice(0, 6).map(el => ({ r: getComputedStyle(el).borderRadius, p: getComputedStyle(el).padding }));
    return {
      maxW: cs(page_, "maxWidth"), headerMB: cs(header, "marginBottom"),
      h1: (() => { const h = document.querySelector("h1"); return h ? getComputedStyle(h).fontSize : null; })(),
      cards,
    };
  });
  console.log(route, JSON.stringify(m));
}
await browser.close();
