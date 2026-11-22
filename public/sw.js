/* Personal OS service worker: makes the app shell load offline. User data lives in IndexedDB, not here. */
const VERSION = new URL(self.location.href).searchParams.get("build") ?? "legacy";
const PAGES = `pos-pages-${VERSION}`;
const ASSETS = `pos-assets-${VERSION}`;
const RUNTIME = `pos-runtime-${VERSION}`;
const ROUTES = ["/", "/tasks", "/notes", "/habits", "/journal", "/health", "/learning", "/people", "/documents", "/invoices", "/offers", "/jobs", "/assistant", "/finance", "/market-calendar", "/omp", "/budget", "/subscriptions", "/settings"];
const MAX_ASSETS = 300;

self.addEventListener("push", (event) => {
  let data;
  try { data = event.data?.json(); } catch { return; }
  if (data?.type !== "daily") return;
  const cs = self.navigator.language?.toLowerCase().startsWith("cs");
  const show = async () => {
    await self.registration.showNotification("Personal OS", {
      body: cs ? "Otevřete Personal OS a zkontrolujte dnešní plán." : "Open Personal OS to check today's plan.",
      tag: "personal-os-daily",
      icon: "/icons/icon-192.png",
      data: { url: "/" },
    });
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
    await assets.addAll([...urls].map((url) => new Request(url, { cache: "reload" })));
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
  const precached = await (await caches.open(ASSETS)).match(request);
  if (precached) return precached;
  const cache = await caches.open(RUNTIME);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) {
    await cache.put(request, res.clone()).then(() => trim(RUNTIME, MAX_ASSETS)).catch(() => {});
  }
  return res;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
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
