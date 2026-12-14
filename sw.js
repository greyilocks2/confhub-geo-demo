importScripts("./catalog.js");

const prefix = "lyme-geo-field-";
const version = prefix + "v5";
const absolute = path => new URL(path, self.registration.scope).href;
const catalog = absolute("maps/catalog.json");
const entry = absolute("index.html");
const base = [
  "index.html", "field.css", "field.js", "geometry.mjs", "catalog.js", "calibration.mjs",
  "calibration-panel.mjs", "gps.mjs", "map-view.mjs", "records.mjs", "replay.mjs", "manifest.webmanifest",
  "icon-192.png", "icon-512.png", "map-credits.txt",
  "vendor/leaflet.css", "vendor/leaflet.js", "vendor/Leaflet-LICENSE.txt",
  "vendor/images/layers.png", "vendor/images/layers-2x.png", "vendor/images/marker-icon.png",
  "vendor/images/marker-icon-2x.png", "vendor/images/marker-shadow.png",
].map(absolute);
const refresh = url => new Request(url, { cache: "reload" });
function required(config) {
  const credits = config.map(map => map.source.details).filter(Boolean).map(absolute)
    .filter(url => url.startsWith(self.registration.scope));
  return [...new Set([...base, catalog, ...config.map(map => absolute(map.file)), ...credits])];
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const config = await fetch(refresh(catalog));
    if (!config.ok) throw new Error("Map catalogue unavailable");
    const urls = required(globalThis.readFieldCatalog(await config.clone().json()));
    const cache = await caches.open(version);
    try {
      await cache.addAll(urls.filter(url => url !== catalog).map(refresh));
      await cache.put(catalog, config);
    } catch (error) {
      await caches.delete(version);
      throw error;
    }
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== version).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET" || !request.url.startsWith(self.registration.scope)) return;
  const url = new URL(request.url);
  const key = request.mode === "navigate" && url.href.split(/[?#]/)[0] === self.registration.scope ? entry : request;
  event.respondWith(caches.open(version).then(cache => cache.match(key)).then(response => response || fetch(request)));
});

self.addEventListener("message", event => {
  if (event.data === "release-info" && event.ports[0]) {
    event.ports[0].postMessage({ version });
    return;
  }
  if (event.data !== "check-offline" || !event.ports[0]) return;
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(version);
      const response = await cache.match(catalog);
      const urls = required(response ? globalThis.readFieldCatalog(await response.json()) : []);
      const results = await Promise.all(urls.map(async url => await cache.match(url) ? null : new URL(url).pathname));
      event.ports[0].postMessage({ missing: results.filter(Boolean), count: urls.length });
    } catch {
      event.ports[0].postMessage({ missing: ["cache unavailable"], count: 0 });
    }
  })());
});
