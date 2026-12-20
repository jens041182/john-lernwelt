// Abgleich des Spielstands über Firebase Firestore.
// Dokument: families/{Familien-Code} mit { data: JSON-Text, updatedAt }.
import { firebaseConfig } from "./config.js";
import * as store from "./store.js";

const SDK = "https://www.gstatic.com/firebasejs/10.12.2/";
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
  const [{ initializeApp }, auth, fs] = await Promise.all([
    import(SDK + "firebase-app.js"),
    import(SDK + "firebase-auth.js"),
    import(SDK + "firebase-firestore.js"),
  ]);
  const app = initializeApp(firebaseConfig);
  const a = auth.getAuth(app);
  if (!a.currentUser) await auth.signInAnonymously(a);
  fb = { db: fs.getFirestore(app), fs };
  return fb;
}

// Lokalen und entfernten Stand zusammenführen und beidseitig speichern.
export async function syncNow() {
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
