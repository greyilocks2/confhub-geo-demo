const prefix = "lyme-geo-field-";
const version = prefix + "v1";
const required = [
  "./index.html", "./field.css", "./field.js", "./geometry.mjs", "./manifest.webmanifest", "./sw.js",
  "./icon-192.png", "./icon-512.png", "./map-credits.txt",
  "./vendor/leaflet.css", "./vendor/leaflet.js", "./vendor/Leaflet-LICENSE.txt",
  "./vendor/images/layers.png", "./vendor/images/layers-2x.png", "./vendor/images/marker-icon.png",
  "./vendor/images/marker-icon-2x.png", "./vendor/images/marker-shadow.png",
  "./maps/settings.js", "./maps/lyme.geojson", "./maps/overview.webp", "./maps/detail.webp",
].map(path => new URL(path, self.registration.scope).href);
const requiredURLs = new Set(required);
const entry = new URL("index.html", self.registration.scope).href;

self.addEventListener("install", event => {
  event.waitUntil(caches.open(version).then(cache =>
    cache.addAll(required.map(url => new Request(url, { cache: "reload" }))),
  ).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith(prefix) && key !== version).map(key => caches.delete(key)),
  )).then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  if (event.request.mode === "navigate" &&
      [self.registration.scope, entry].includes(new URL(event.request.url).origin + new URL(event.request.url).pathname)) {
    event.respondWith(caches.open(version).then(cache => cache.match(entry)).then(cached => cached || fetch(event.request)));
  } else if (requiredURLs.has(event.request.url)) {
    event.respondWith(caches.open(version).then(cache => cache.match(event.request)).then(cached => cached || fetch(event.request)));
  }
});

self.addEventListener("message", event => {
  if (event.data !== "check-offline" || !event.ports[0]) return;
  event.waitUntil(caches.open(version).then(async cache => {
    const missing = (await Promise.all(required.map(async url => {
      if (await cache.match(url)) return null;
      try {
        await cache.add(new Request(url, { cache: "reload" }));
        return null;
      } catch {
        return new URL(url).pathname.split("/").pop();
      }
    }))).filter(Boolean);
    event.ports[0].postMessage({ missing, count: required.length });
  }).catch(() => event.ports[0].postMessage({ missing: ["cache unavailable"], count: 0 })));
});
