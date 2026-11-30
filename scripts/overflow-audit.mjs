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
for (const theme of ["light", "dark"]) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto("http://localhost:3100/");
  const b = page.locator("main button");
  await b.first().waitFor({ state: "visible", timeout: 10000 }).catch(() => {});
  if (await b.count() === 2) { await b.last().click(); await page.waitForTimeout(1500); }
  await page.evaluate((t) => {
    localStorage.setItem("personal-os:theme", JSON.stringify({ theme: t, look: "glass" }));
    document.documentElement.dataset.theme = t;
    document.documentElement.dataset.look = "glass";
  }, theme);
  for (const route of ROUTES) {
    await page.goto(`http://localhost:3100${route}`);
    await page.waitForTimeout(800);
    const res = await page.evaluate(() => {
      const de = document.documentElement;
      const overflow = de.scrollWidth - de.clientWidth;
      let worst = null;
      if (overflow > 0) {
        const els = [...document.querySelectorAll("body *")];
        const w = de.clientWidth;
        for (const el of els) {
          const r = el.getBoundingClientRect();
          if (r.right > w + 1 || r.left < -1) { worst = `${el.tagName}.${(el.className||"").toString().split(" ").slice(0,2).join(".")} right=${Math.round(r.right)}`; break; }
        }
      }
      return { overflow, worst };
    });
    if (res.overflow > 0) console.log(`MOBILE-${theme} ${route}: +${res.overflow}px ${res.worst}`);
  }
  await ctx.close();
}
await browser.close();
console.log("overflow audit done");
