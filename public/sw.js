/* Personal OS service worker: makes the app shell load offline. User data lives in IndexedDB, not here. */
const VERSION = "v1";
const PAGES = `pos-pages-${VERSION}`;
const ASSETS = `pos-assets-${VERSION}`;
const ROUTES = ["/", "/tasks", "/notes", "/habits", "/assistant", "/finance", "/settings"];
const MAX_ASSETS = 300;

/** Caches a route's HTML and the build assets it references, so the route opens offline even if never visited. */
async function precacheRoute(route) {
  const res = await fetch(route, { credentials: "same-origin" });
  if (!res.ok) return;
  const html = await res.clone().text();
  await (await caches.open(PAGES)).put(route, res);
  const assets = [...new Set(html.match(/\/_next\/static\/[^"'\\\s)]+/g) ?? [])];
  const cache = await caches.open(ASSETS);
  await Promise.allSettled(assets.map(async (url) => (await cache.match(url)) ?? cache.add(url)));
}

self.addEventListener("install", (event) => {
  event.waitUntil(Promise.allSettled(ROUTES.map(precacheRoute)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("pos-") && k !== PAGES && k !== ASSETS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map((k) => cache.delete(k)));
}

async function networkFirst(request, cacheKey) {
  const cache = await caches.open(PAGES);
  try {
    const res = await fetch(request);
    if (res.ok) cache.put(cacheKey, res.clone());
    return res;
  } catch {
    return (await cache.match(cacheKey, { ignoreVary: true })) ?? (await cache.match("/", { ignoreVary: true })) ?? Response.error();
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) {
    cache.put(request, res.clone());
    trim(ASSETS, MAX_ASSETS);
  }
  return res;
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(request);
  const refresh = fetch(request)
    .then((res) => {
      if (res.ok) cache.put(request, res.clone());
      return res;
    })
    .catch(() => hit ?? Response.error());
  return hit ?? refresh;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/") || url.pathname === "/sw.js") return;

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
    event.respondWith(staleWhileRevalidate(request));
  }
});
