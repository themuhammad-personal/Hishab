/*
 * Hishab service worker.
 *  - App pages: network-first (3s budget so a bad connection never blocks the app), cached copy as fallback.
 *  - Static build assets (/_next/static, fonts, icons): cache-first; they are content-hashed.
 *  - /api/* is never touched: ledger data lives on the device and is synced by the app itself.
 *  - Every build registers /sw.js?v=<buildId>; activation deletes caches of older builds.
 */
const BUILD = new URL(self.location.href).searchParams.get("v") || "dev";
const CACHE = `hishab-${BUILD}`;
const ROUTES = ["/", "/transactions", "/dues", "/wallets", "/shopping", "/budget", "/reports", "/categories", "/assistant", "/settings"];
const EXTRA = ["/icon.svg", "/manifest.webmanifest"];
const NET_TIMEOUT = 3000;

const assetsIn = (html) => {
  const out = new Set();
  for (const m of html.matchAll(/\/_next\/static\/[^"'\\\s<>)]+/g)) out.add(m[0]);
  for (const m of html.matchAll(/static\\?\/(?:chunks|css|media)\\?\/[^"'\\\s<>)]+\.(?:js|css|woff2)/g)) {
    out.add("/_next/" + m[0].replace(/\\/g, ""));
  }
  return [...out];
};

async function cacheAssets(cache, urls) {
  await Promise.allSettled(
    urls.map(async (u) => {
      if (await cache.match(u)) return;
      const res = await fetch(u);
      if (res.ok) await cache.put(u, res);
    }),
  );
}

async function precachePage(cache, path) {
  const res = await fetch(path, { cache: "reload", credentials: "same-origin" });
  if (!res.ok) return;
  const html = await res.clone().text();
  await cache.put(path, res);
  await cacheAssets(cache, assetsIn(html));
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await Promise.allSettled([...ROUTES.map((r) => precachePage(cache, r)), cacheAssets(cache, EXTRA)]);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith("hishab-") && k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  const d = event.data;
  if (!d || d.type !== "WARM") return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const urls = (d.urls || []).filter((u) => typeof u === "string" && u.startsWith("/_next/static/"));
      await cacheAssets(cache, urls);
    })(),
  );
});

function networkFirst(req, url) {
  return new Promise((resolve) => {
    let settled = false;
    const fallback = async () => {
      const cache = await caches.open(CACHE);
      return (await cache.match(url.pathname)) || (await cache.match("/")) || Response.error();
    };
    const timer = setTimeout(async () => {
      if (settled) return;
      const hit = await caches.open(CACHE).then((c) => c.match(url.pathname));
      if (hit && !settled) {
        settled = true;
        resolve(hit);
      }
    }, NET_TIMEOUT);
    fetch(req)
      .then(async (res) => {
        clearTimeout(timer);
        if (res.ok && res.type === "basic") {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(url.pathname, copy));
        }
        if (!settled) {
          settled = true;
          resolve(res);
        }
      })
      .catch(async () => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          resolve(await fallback());
        }
      });
  });
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/") || url.pathname === "/sw.js") return;

  if (req.mode === "navigate") {
    event.respondWith(networkFirst(req, url));
    return;
  }

  if (url.pathname.startsWith("/_next/static/") || /\.(?:woff2?|ttf|svg|png|ico|webmanifest)$/.test(url.pathname)) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      }),
    );
  }
});
