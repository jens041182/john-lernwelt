// Abgleich des Spielstands über Firebase Firestore.
// Dokument: families/{Familien-Code} mit { data: JSON-Text, updatedAt }.
import { firebaseConfig } from "./config.js";
import * as store from "./store.js";

let fb = null;        // geladene SDK-Funktionen + db
let status = "aus";   // aus | verbinde | ok | offline | fehler
let lastError = "";
let timer = null;
const listeners = new Set();

export const enabled = () => !!firebaseConfig.apiKey;
export const getStatus = () => ({ status, lastError, lastSync: store.get().lastSync });
export function onStatus(fn) { listeners.add(fn); }
function setStatus(s, err = "") {
  status = s; lastError = err;
  for (const fn of listeners) fn(getStatus());
}

async function init() {
  if (fb) return fb;
  // Firebase liegt gebündelt in der App (js/vendor/firebase.js),
  // damit Kinderfilter keine fremde Skript-Adresse blockieren.
  const fs = await import("./vendor/firebase.js");
  const app = fs.initializeApp(firebaseConfig);
  // Keine Anmeldung nötig: Der 16-stellige Familien-Code ist der Schlüssel.
  // (Der Kinderfilter auf dem Fire-Tablet blockiert die Google-Anmeldung.)
  fb = { db: fs.getFirestore(app), fs };
  return fb;
}

// Lokalen und entfernten Stand zusammenführen und beidseitig speichern.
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

async function syncOnce() {
  if (!enabled()) { setStatus("aus"); return false; }
  if (!navigator.onLine) { setStatus("offline"); return false; }
  setStatus("verbinde");
  try {
    const { db, fs } = await init();
    const code = store.get().familyCode;
    const ref = fs.doc(db, "families", code);
    await fs.runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      let remote = null;
      if (snap.exists()) {
        try { remote = JSON.parse(snap.data().data); } catch { remote = null; }
      }
      const merged = store.sharedPart(store.merge(store.get(), remote));
      tx.set(ref, { data: JSON.stringify(merged), updatedAt: Date.now() });
      store.applyShared(merged);
    });
    setStatus("ok");
    return true;
  } catch (e) {
    console.warn("Abgleich fehlgeschlagen", e);
    setStatus(navigator.onLine ? "fehler" : "offline", String(e && e.message || e));
    return false;
  }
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
