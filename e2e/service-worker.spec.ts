import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { once } from "node:events";
import { expect, test } from "@playwright/test";

test("keeps the previous offline release on incomplete installs, then activates a complete update", async ({ page, context }) => {
  const script = await readFile("public/sw.js");
  let release = "one";
  let missingAsset = false;
  const server = createServer((request, response) => {
    const pathname = new URL(request.url!, "http://localhost").pathname;
    response.setHeader("Cache-Control", "no-store");
    if (pathname === "/sw.js") {
      response.setHeader("Content-Type", "text/javascript");
      response.end(script);
    } else if (pathname.startsWith("/_next/static/")) {
      response.statusCode = missingAsset ? 503 : 200;
      response.setHeader("Content-Type", "text/javascript");
      response.end("document.documentElement.dataset.assetLoaded = 'true'");
    } else {
      response.setHeader("Content-Type", "text/html");
      response.end(`<!doctype html><h1>Release ${release}</h1><script src="/_next/static/${release}.js"></script>`);
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test origin unavailable");
  const origin = `http://127.0.0.1:${address.port}`;
  try {
    await page.goto(origin);
    await page.evaluate(() => navigator.serviceWorker.register("/sw.js?build=one").then(() => undefined));
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    release = "two";
    missingAsset = true;
    const status = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.register("/sw.js?build=two");
      const worker = reg.installing;
      if (!worker) return reg.waiting?.state;
      return await new Promise((resolve) => {
        if (worker.state === "redundant" || worker.state === "installed") resolve(worker.state);
        else worker.addEventListener("statechange", () => {
          if (worker.state === "redundant" || worker.state === "installed") resolve(worker.state);
        });
      });
    });
    expect(status).toBe("redundant");
    await context.setOffline(true);
    await page.goto(origin + "/notes");
    await expect(page.getByRole("heading", { name: "Release one" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-asset-loaded", "true");

    await context.setOffline(false);
    missingAsset = false;
    await page.evaluate(() => navigator.serviceWorker.register("/sw.js?build=two").then(() => undefined));
    await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting);
    await page.goto("about:blank");
    await expect.poll(() => context.serviceWorkers().some((worker) => worker.url().endsWith("build=two"))).toBe(true);
    await page.goto(origin);
    await page.waitForFunction(() => navigator.serviceWorker.controller?.scriptURL.endsWith("build=two"));
    await context.setOffline(true);
    await page.goto(origin + "/notes");
    await expect(page.getByRole("heading", { name: "Release two" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-asset-loaded", "true");

    await page.evaluate(async () => (await caches.open("pos-pages-two")).delete("/finance"));
    const offline = await page.goto(origin + "/finance");
    expect(offline?.status()).toBe(503);
    await expect(page.getByText("This page was not saved for offline use.", { exact: false })).toBeVisible();
  } finally {
    await page.close();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
