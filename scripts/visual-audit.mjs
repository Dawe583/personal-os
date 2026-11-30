// Visual audit: screenshot every module in light/dark x desktop/mobile with the Sklo look.
// Usage: node scripts/visual-audit.mjs [outdir] [--mobile-only|--desktop-only] [route-filter]
import { chromium } from "@playwright/test";

const ROUTES = [
  "/", "/tasks", "/notes", "/habits", "/journal", "/reviews", "/health", "/learning",
  "/people", "/documents", "/invoices", "/cashflow", "/taxes", "/records", "/clients",
  "/offers", "/jobs", "/time", "/expenses", "/contracts", "/trips", "/meet", "/assets",
  "/github", "/snippets", "/status", "/launches", "/assistant", "/finance", "/market-calendar",
  "/omp", "/budget", "/subscriptions", "/settings", "/capture", "/assistant/client-reports",
  "/health/correlations", "/health/import",
];

const args = process.argv.slice(2);
const positional = args.filter((a) => !a.startsWith("--"));
const routeArg = positional.find((a) => ROUTES.some((route) => route === a || route.startsWith(a)));
const filter = routeArg;
const out = positional.find((a) => a !== routeArg) ?? "test-results/visual-audit";
const mobileOnly = args.includes("--mobile-only");
const desktopOnly = args.includes("--desktop-only");

const routes = filter ? ROUTES.filter((r) => r === filter || r.startsWith(filter)) : ROUTES;
const browser = await chromium.launch();

async function shoot({ width, height, theme, tag }) {
  // The app re-applies its stored settings on hydration, so a dark pass has to
  // run as theme "system" under an emulated dark prefers-color-scheme instead of
  // forcing data-theme (applyAppearance would flip it back to light).
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, colorScheme: theme });
  const page = await ctx.newPage();
  await page.goto("http://localhost:3100/");
  const onboardingButtons = page.locator("main button");
  await onboardingButtons.first().waitFor({ state: "visible", timeout: 10000 }).catch(() => undefined);
  if (await onboardingButtons.count() === 2) {
    await onboardingButtons.last().click();
    await page.waitForFunction(() => document.querySelectorAll("main button").length !== 2, null, { timeout: 15000 }).catch(() => undefined);
    await page.waitForTimeout(800);
  }
  await page.evaluate((theme) => {
    const saved = JSON.parse(localStorage.getItem("personal-os:theme") || "{}");
    localStorage.setItem("personal-os:theme", JSON.stringify({ ...saved, theme, look: "glass" }));
  }, theme);
  await page.reload();
  await page.evaluate((theme) => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.look = "glass";
  }, theme);
  for (const route of routes) {
    await page.goto(`http://localhost:3100${route}`);
    await page.evaluate((theme) => {
      document.documentElement.dataset.theme = theme;
      document.documentElement.dataset.look = "glass";
    }, theme);
    await page.waitForTimeout(900);
    // Wait out the entrance animations before judging the layout.
    await page.waitForFunction(() => new Promise((res) => {
      requestAnimationFrame(() => requestAnimationFrame(() => res(true)));
    }));
    const name = route === "/" ? "today" : route.slice(1).replaceAll("/", "-");
    await page.screenshot({ path: `${out}/${tag}-${name}.png` });
    console.log(`${tag}-${name}`);
  }
  await ctx.close();
}

const combos = [];
if (!mobileOnly) {
  combos.push({ width: 1440, height: 1000, theme: "light", tag: "desktop-light" });
  combos.push({ width: 1440, height: 1000, theme: "dark", tag: "desktop-dark" });
}
if (!desktopOnly) {
  combos.push({ width: 390, height: 844, theme: "light", tag: "mobile-light" });
  combos.push({ width: 390, height: 844, theme: "dark", tag: "mobile-dark" });
}
for (const c of combos) await shoot(c);
await browser.close();
console.log("done");
