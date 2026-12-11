/* Personal OS service worker: makes the app shell load offline. User data lives in IndexedDB, not here. */
const VERSION = new URL(self.location.href).searchParams.get("build") ?? "legacy";
const PAGES = `pos-pages-${VERSION}`;
const ASSETS = `pos-assets-${VERSION}`;
const RUNTIME = `pos-runtime-${VERSION}`;
const ROUTES = ["/", "/capture", "/inbox", "/calendar", "/tasks", "/projects", "/notes", "/expert", "/habits", "/goals", "/journal", "/reviews", "/decision-lab", "/health", "/health/import", "/health/correlations", "/learning", "/people", "/clients", "/documents", "/money", "/monthly-close", "/invoices", "/offers", "/packages", "/jobs", "/time", "/expenses", "/contracts", "/trips", "/assets", "/launches", "/github", "/snippets", "/status", "/cashflow", "/taxes", "/records", "/assistant", "/assistant/client-reports", "/finance", "/market-calendar", "/omp", "/budget", "/meet", "/subscriptions", "/pricing", "/settings"];
const MAX_ASSETS = 300;

const count = (value) => Number.isInteger(value) && value >= 0 && value <= 999;

// Pushes carry only a type and, if the device opted out of private mode, three counts; never titles or amounts.
function pushBody(data, cs) {
  if (data.type === "test") return cs ? "Testovací oznámení funguje." : "Test notification works.";
  if (![data.tasks, data.habits, data.meetings].every(count)) {
    return cs ? "Otevřete Personal OS a zkontrolujte dnešní plán." : "Open Personal OS to check today's plan.";
  }
  return cs ? `Dnes: úkoly ${data.tasks}, návyky ${data.habits}, schůzky ${data.meetings}.`
    : `Today: ${data.tasks} tasks, ${data.habits} habits, ${data.meetings} meetings.`;
}

self.addEventListener("push", (event) => {
  let data;
  try { data = event.data?.json(); } catch { return; }
  if (data?.type !== "daily" && data?.type !== "test") return;
  const cs = self.navigator.language?.toLowerCase().startsWith("cs");
  const show = async () => {
    await self.registration.showNotification("Personal OS", {
      body: pushBody(data, cs),
      tag: `personal-os-${data.type}`,
      icon: "/icons/icon-192.png",
      data: { url: data.type === "test" ? "/settings#reminders" : "/" },
    });
    if (data.type !== "daily") return;
    try {
      const receipts = await caches.open("pos-reminder-receipts");
      await receipts.put("/daily-push-receipt", new Response(String(Date.now())));
    } catch { /* The OS notification was already shown. */ }
  };
  event.waitUntil(self.navigator.locks ? self.navigator.locks.request("personal-os:reminders:v1", show) : show());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const target = new URL(event.notification.data?.url ?? "/", self.location.origin);
    const url = target.origin === self.location.origin ? target.href : new URL("/", self.location.origin).href;
    const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const client = clients.find((client) => new URL(client.url).origin === self.location.origin);
    if (client) {
      await client.focus();
      if (client.url !== url) await client.navigate?.(url).catch(() => {});
    } else {
      await self.clients.openWindow(url);
    }
  })());
});

async function precache() {
  const pages = await caches.open(PAGES);
  const assets = await caches.open(ASSETS);
  const urls = new Set();
  // Fail the installation instead of replacing a usable offline build with an incomplete one.
  try {
    for (const route of ROUTES) {
      const res = await fetch(route, { cache: "reload", credentials: "same-origin" });
      if (!res.ok || res.redirected || !res.headers.get("content-type")?.includes("text/html")) throw new Error("Missing offline page");
      const html = await res.clone().text();
      for (const url of html.match(/\/_next\/static\/[^"'\\\s)]+/g) ?? []) urls.add(url);
      await pages.put(route, res);
    }
    if (urls.size === 0) throw new Error("Missing offline assets");
    // Worker bootstraps and their dependencies are referenced by route JS, not
    // HTML. Follow same-origin hashed chunk references before declaring ready.
    for (const url of urls) {
      if (urls.size > MAX_ASSETS) throw new Error("Too many offline assets");
      const res = await fetch(url, { cache: "reload" });
      if (!res.ok || res.redirected) throw new Error("Missing offline asset");
      if (url.endsWith(".js")) {
        const code = await res.clone().text();
        for (const match of code.matchAll(/["'](?:\/_next\/)?(static\/chunks\/[^"'\s?]+\.js)["']/g)) urls.add(`/_next/${match[1]}`);
      }
      await assets.put(url, res);
    }
  } catch (error) {
    await Promise.all([caches.delete(PAGES), caches.delete(ASSETS)]);
    throw error;
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => /^pos-(pages|assets|runtime)-/.test(k) && ![PAGES, ASSETS, RUNTIME].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map((k) => cache.delete(k)));
}

async function networkFirst(request, cacheKey) {
  try {
    return await fetch(request);
  } catch {
    const fallback = await (await caches.open(PAGES)).match(cacheKey, { ignoreVary: true }).catch(() => undefined);
    return fallback ?? new Response(
      "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'><title>Personal OS · Offline</title><h1>Offline</h1><p>This page was not saved for offline use. Reconnect and retry.</p><p>Stránka není uložená pro použití offline. Připoj se a zkus to znovu.</p><p><a href='/'>Personal OS</a></p>",
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  }
}

async function cacheFirst(request) {
  // Hashed static paths identify immutable assets; worker bootstrap queries
  // contain execution parameters, not different script content.
  const precached = await (await caches.open(ASSETS)).match(request, { ignoreSearch: true });
  if (precached) {
    // A cached Response retains its original URL without query/fragment config.
    // A new Response has no URL, preserving the requested worker bootstrap URL.
    return new Response(precached.body, { status: precached.status, statusText: precached.statusText, headers: precached.headers });
  }
  const cache = await caches.open(RUNTIME);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) {
    await cache.put(request, res.clone()).then(() => trim(RUNTIME, MAX_ASSETS)).catch(() => {});
  }
  return res;
}

// Web Share Target: the OS posts shared text/files to /share. A shared receipt
// photo or PDF is stashed in the "pos-share" cache and Capture picks it up via
// the Cache API; a text share falls back to the classic GET parameters.
const SHARED_RECEIPT_URL = "/__shared-receipt";
async function handleShare(request) {
  try {
    const form = await request.formData();
    const file = form.get("files");
    if (file instanceof File && file.size > 0) {
      const cache = await caches.open("pos-share");
      await cache.put(SHARED_RECEIPT_URL, new Response(file, {
        headers: { "content-type": file.type, "x-receipt-name": encodeURIComponent(file.name) },
      }));
      return Response.redirect("/capture?receipt=shared", 303);
    }
    const target = new URL("/capture", self.location.origin);
    for (const key of ["title", "text", "url"]) {
      const value = form.get(key);
      if (typeof value === "string" && value) target.searchParams.set(key, value);
    }
    return Response.redirect(target.href, 303);
  } catch {
    return Response.redirect("/capture", 303);
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method === "POST" && url.origin === self.location.origin && url.pathname === "/share") {
    event.respondWith(handleShare(request));
    return;
  }
  if (url.origin === self.location.origin && url.pathname === SHARED_RECEIPT_URL) {
    event.respondWith((async () => (await caches.open("pos-share")).match(SHARED_RECEIPT_URL))().then((r) => r || new Response(null, { status: 404 })));
    return;
  }
  if (request.method !== "GET") return;
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/") || url.pathname === "/sw.js"
    || url.pathname === "/portal" || url.pathname.startsWith("/portal/")) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, url.pathname));
    return;
  }
  // Client-side navigation payloads: never serve them from cache; offline they fail and Next falls back to a full
  // navigation, which the branch above answers from the cached page.
  if (request.headers.has("rsc") || url.searchParams.has("_rsc")) return;

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request));
    return;
  }
  if (url.pathname.startsWith("/icons/") || url.pathname === "/manifest.webmanifest") {
    event.respondWith(cacheFirst(request));
  }
});
