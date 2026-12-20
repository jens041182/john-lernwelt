// Offline-Unterstützung: App-Dateien aus dem Cache, Themen immer zuerst frisch aus dem Netz.
const VERSION = "lernwelt-v1.0.1";
const SHELL = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "css/style.css",
  "js/app.js",
  "js/store.js",
  "js/sync.js",
  "js/sound.js",
  "js/config.js",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "topics/index.json",
  "topics/weltreligionen.json",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(req) {
  const cache = await caches.open(VERSION);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw new Error("offline");
  }
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(req, { ignoreSearch: true });
  const fresh = fetch(req).then((res) => {
    if (res.ok || res.type === "opaque") cache.put(req, res.clone());
    return res;
  }).catch(() => hit);
  return hit || fresh;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Firebase-Datenbank und Anmeldung nie aus dem Cache
  if (url.hostname.includes("googleapis.com") || url.hostname.includes("firebaseio.com")) return;
  if (url.pathname.includes("/topics/") || req.mode === "navigate") {
    e.respondWith(networkFirst(req));
  } else if (url.origin === location.origin || url.hostname === "www.gstatic.com") {
    e.respondWith(staleWhileRevalidate(req));
  }
});
