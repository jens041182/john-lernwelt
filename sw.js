// Offline-Unterstützung: Dateien zuerst aus dem Netz, ohne Internet aus dem Cache.
const VERSION = "lernwelt-v1.2.2";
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
  "topics/waldtiere.json",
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
    // "no-cache": am Browser-Zwischenspeicher vorbei beim Server nachfragen,
    // damit nach einem Update alle Dateien gleichzeitig neu sind.
    const res = await fetch(req, { cache: "no-cache" });
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw new Error("offline");
  }
}


self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Firebase-Datenbank und Anmeldung nie aus dem Cache
  if (url.hostname.includes("googleapis.com") || url.hostname.includes("firebaseio.com")) return;
  // Eigene Dateien immer zuerst frisch laden (Updates kommen sofort an), offline aus dem Cache.
  if (url.origin === location.origin) e.respondWith(networkFirst(req));
});
