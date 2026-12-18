/* Service worker de la app de conducción: la app y las vías descargadas funcionan sin conexión. */
const SHELL = "consigna-app-v0.6.0";
const DATA = "consigna-datos-v1";
const FILES = ["./", "index.html", "conducir.html", "engine.js", "manifest.webmanifest", "icon.svg", "icon-192.png", "icon-512.png", "data/index.json"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith("consigna-app-") && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  const isLayer = /\/data\/[^/]+\.json$/.test(url.pathname) && !url.pathname.endsWith("/index.json");
  if (isLayer) {
    // Capas de vía: primero la copia guardada; si no está, se descarga y se guarda.
    e.respondWith(
      caches.open(DATA).then(async (c) => {
        const hit = await c.match(req, { ignoreSearch: true });
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) c.put(req, res.clone());
        return res;
      }),
    );
    return;
  }
  // App e índice: primero la red (para recibir versiones nuevas) y, sin conexión, la copia.
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) caches.open(SHELL).then((c) => c.put(req, res.clone()));
        return res;
      })
      .catch(async () => (await caches.match(req, { ignoreSearch: true })) ?? (await caches.match("conducir.html"))),
  );
});
