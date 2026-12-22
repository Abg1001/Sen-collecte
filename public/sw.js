// Hors ligne : la page de collecte et ses fichiers sont gardés sur le téléphone. Les données passent par IndexedDB.
const CACHE = "sen-collecte-v1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener("message", (e) => { if (e.data?.skip) self.skipWaiting(); if (e.data?.cache) e.waitUntil(caches.open(CACHE).then((c) => c.addAll(e.data.cache)).catch(() => {})); });
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  // ouvrir le lien sans réseau : un enquêteur déjà connecté retrouve son espace de collecte (gardé lors d'une visite avec réseau)
  if (e.request.mode === "navigate" && url.pathname !== "/collecte") {
    e.respondWith(fetch(e.request).catch(async () => (await caches.match("/collecte", { ignoreVary: true })) || new Response("<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'><body style='font-family:sans-serif;padding:2rem'><h1>Hors ligne</h1><p>Connectez-vous une première fois avec du réseau pour pouvoir collecter sans connexion.</p>", { status: 503, headers: { "content-type": "text/html; charset=utf-8" } })));
    return;
  }
  const keep = url.pathname === "/collecte" || url.pathname.startsWith("/_next/static/") || /\.(png|svg|webmanifest)$/.test(url.pathname);
  if (!keep) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (url.pathname.startsWith("/_next/static/")) { const hit = await cache.match(e.request); if (hit) return hit; }
    try {
      const res = await fetch(e.request);
      if (res.ok && !res.redirected) cache.put(e.request, res.clone());
      return res;
    } catch (err) {
      const hit = await cache.match(e.request, { ignoreVary: true });
      if (hit) return hit;
      throw err;
    }
  })());
});
