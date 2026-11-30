// Visual audit: screenshot every module in light/dark x desktop/mobile with the Sklo look.
// Usage: node scripts/visual-audit.mjs [outdir] [--mobile-only|--desktop-only] [route-filter]
import { chromium } from "@playwright/test";

const ROUTES = [
  "/", "/tasks", "/notes", "/habits", "/journal", "/reviews", "/health", "/learning",
  "/people", "/documents", "/invoices", "/cashflow", "/taxes", "/records", "/clients",
  "/offers", "/jobs", "/time", "/expenses", "/contracts", "/trips", "/meet", "/assets",
  "/github", "/snippets", "/status", "/launches", "/assistant", "/finance", "/market-calendar",
  "/omp", "/budget", "/subscriptions", "/settings",
];

const args = process.argv.slice(2);
const out = args[0] && !args[0].startsWith("--") && !args[0].startsWith("/") ? args[0] : "test-results/visual-audit";
const filter = args.find((a) => a.startsWith("/"));
const mobileOnly = args.includes("--mobile-only");
const desktopOnly = args.includes("--desktop-only");

const routes = filter ? ROUTES.filter((r) => r === filter || r.startsWith(filter)) : ROUTES;
const browser = await chromium.launch();

async function shoot({ width, height, theme, tag }) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.goto("http://localhost:3100/");
  const sampleBtn = page.getByRole("button", { name: "Try sample data", exact: true });
  if (await sampleBtn.isVisible({ timeout: 8000 }).catch(() => false)) {
    await sampleBtn.click();
    await page.waitForFunction(() => !document.body.innerText.includes("Welcome to Personal OS"), null, { timeout: 15000 }).catch(() => undefined);
    await page.waitForTimeout(800);
  }
  await page.evaluate((theme) => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.look = "glass";
  }, theme);
  for (const route of routes) {
    await page.goto(`http://localhost:3100${route}`);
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
