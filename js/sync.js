// Abgleich des Spielstands über die REST-Schnittstelle von Firebase
// (kein SDK, keine Anmeldung: Der Kinderfilter auf dem Fire-Tablet blockiert
// die Google-Anmeldung und firestore.googleapis.com).
// Bevorzugt: Realtime Database, Eintrag families/{Familien-Code} = JSON-Text.
// Sonst: Firestore, Dokument families/{Familien-Code} mit { data, updatedAt }.
import { firebaseConfig } from "./config.js";
import * as store from "./store.js";

let status = "aus";   // aus | verbinde | ok | offline | fehler
let lastError = "";
let timer = null;
const listeners = new Set();

const useRtdb = () => !!firebaseConfig.databaseURL;
export const enabled = () => useRtdb() || !!(firebaseConfig.apiKey && firebaseConfig.projectId);
export const getStatus = () => ({ status, lastError, lastSync: store.get().lastSync });
export function onStatus(fn) { listeners.add(fn); }
function setStatus(s, err = "") {
  status = s; lastError = err;
  for (const fn of listeners) fn(getStatus());
}

function docUrl(code, params = {}) {
  const base = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents/families/${code}`;
  const q = new URLSearchParams({ key: firebaseConfig.apiKey, ...params });
  return `${base}?${q}`;
}

// --- Realtime Database: einfache Anfragen ohne Zusatz-Header (kein CORS-Preflight).
// Gleichzeitige Schreibvorgänge sind unkritisch: Jedes Gerät behält seine eigenen
// Werte lokal und führt sie beim nächsten Abgleich wieder zusammen.
function rtdbUrl(code) {
  return `${firebaseConfig.databaseURL.replace(/\/$/, "")}/families/${code}.json`;
}

async function rtdbRead(code) {
  const res = await fetch(rtdbUrl(code), { cache: "no-store" });
  if (!res.ok) throw new Error(`Lesen fehlgeschlagen (HTTP ${res.status})`);
  const text = await res.json(); // null, wenn noch nichts gespeichert ist
  try { return text ? JSON.parse(text) : null; } catch { return null; }
}

async function rtdbWrite(code, shared) {
  const res = await fetch(rtdbUrl(code), { method: "PUT", body: JSON.stringify(JSON.stringify(shared)) });
  if (!res.ok) throw new Error(`Speichern fehlgeschlagen (HTTP ${res.status})`);
}

// --- Firestore
async function readRemote(code) {
  const res = await fetch(docUrl(code), { cache: "no-store" });
  if (res.status === 404) return { data: null, updateTime: null };
  if (!res.ok) throw new Error(`Lesen fehlgeschlagen (HTTP ${res.status})`);
  const doc = await res.json();
  let data = null;
  try { data = JSON.parse(doc.fields?.data?.stringValue || "null"); } catch { data = null; }
  return { data, updateTime: doc.updateTime };
}

// Schreibt nur, wenn das Dokument seit dem Lesen unverändert ist (sonst neuer Versuch)
async function writeRemote(code, shared, updateTime) {
  const pre = updateTime ? { "currentDocument.updateTime": updateTime } : { "currentDocument.exists": "false" };
  const res = await fetch(docUrl(code, pre), {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields: {
      data: { stringValue: JSON.stringify(shared) },
      updatedAt: { integerValue: String(Date.now()) },
    } }),
  });
  if (res.ok) return true;
  if (res.status === 400 || res.status === 409 || res.status === 412) return false; // jemand war schneller
  throw new Error(`Speichern fehlgeschlagen (HTTP ${res.status})`);
}

async function syncOnce() {
  if (!enabled()) { setStatus("aus"); return false; }
  if (!navigator.onLine) { setStatus("offline"); return false; }
  setStatus("verbinde");
  try {
    const code = store.get().familyCode;
    if (useRtdb()) {
      const remote = await rtdbRead(code);
      const merged = store.sharedPart(store.merge(store.get(), remote));
      await rtdbWrite(code, merged);
      store.applyShared(merged);
      setStatus("ok");
      return true;
    }
    for (let attempt = 0; attempt < 4; attempt++) {
      const remote = await readRemote(code);
      const merged = store.sharedPart(store.merge(store.get(), remote.data));
      if (await writeRemote(code, merged, remote.updateTime)) {
        store.applyShared(merged);
        setStatus("ok");
        return true;
      }
    }
    throw new Error("Zu viele gleichzeitige Änderungen, bitte gleich nochmal versuchen");
  } catch (e) {
    console.warn("Abgleich fehlgeschlagen", e);
    const msg = String((e && e.message) || e);
    const blocked = /Failed to fetch|NetworkError|Load failed/i.test(msg);
    setStatus(navigator.onLine ? "fehler" : "offline",
      blocked ? "Keine Verbindung zur Datenbank (vielleicht vom Kinderfilter blockiert)" : msg);
    return false;
  }
}

// Läuft schon ein Abgleich, wird danach genau ein weiterer angehängt.
let running = null;
let again = false;
export async function syncNow() {
  if (running) { again = true; return running; }
  running = (async () => {
    let ok;
    do { again = false; ok = await syncOnce(); } while (again);
    return ok;
  })();
  try { return await running; } finally { running = null; }
}

// Abgleich kurz verzögert anstoßen (z. B. nach jeder Runde)
export function scheduleSync(delay = 1500) {
  if (!enabled()) return;
  clearTimeout(timer);
  timer = setTimeout(syncNow, delay);
}

export function start() {
  if (!enabled()) { setStatus("aus"); return; }
  syncNow();
  window.addEventListener("online", () => scheduleSync(500));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") scheduleSync(500);
    else syncNow();
  });
}
