// Abgleich des Spielstands zwischen Rechner und Tablet.
//
// Hauptweg: eine Datei in einem privaten GitHub-Repository (config.js → githubData).
// Der Amazon-Kinderfilter auf dem Fire-Tablet blockiert Firebase-Adressen,
// lässt api.github.com aber durch. Zugang über einen Schlüssel (Fine-grained Token),
// der nur für dieses Repo gilt und pro Gerät im Elternbereich eingetragen wird.
//
// Ersatzweg ohne GitHub-Konfiguration: Firebase Realtime Database (databaseURL),
// Eintrag families/{Familien-Code}.
import { firebaseConfig, githubData } from "./config.js";
import * as store from "./store.js";

let status = "aus";   // aus | schluessel | verbinde | ok | offline | fehler
let lastError = "";
let timer = null;
const listeners = new Set();

export const mode = () => (githubData && githubData.repo ? "github" : firebaseConfig.databaseURL ? "rtdb" : "aus");
export const enabled = () => mode() !== "aus";
export const getStatus = () => ({ status, lastError, lastSync: store.get().lastSync });
export function onStatus(fn) { listeners.add(fn); }
function setStatus(s, err = "") {
  status = s; lastError = err;
  for (const fn of listeners) fn(getStatus());
}

// Schlüsselreihenfolge vereinheitlichen, um unnötige Schreibvorgänge zu erkennen
function canonical(v) {
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === "object") {
    return Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => [k, canonical(v[k])]));
  }
  return v;
}
const same = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

// ---------- GitHub ----------
function b64encode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function b64decode(b64) {
  const bin = atob(b64.replace(/\s/g, ""));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function ghUrl() {
  const { owner, repo, path } = githubData;
  return `https://api.github.com/repos/${owner}/${repo}/contents/${path}`;
}
function ghHeaders() {
  return {
    Authorization: `Bearer ${store.get().ghToken}`,
    Accept: "application/vnd.github+json",
  };
}

async function ghRead() {
  const res = await fetch(`${ghUrl()}?ref=${githubData.branch || "main"}&t=${Date.now()}`, { headers: ghHeaders(), cache: "no-store" });
  if (res.status === 404) return { data: null, sha: undefined };
  if (res.status === 401) {
    const t = store.get().ghToken || "";
    const hint = t.startsWith("github_pat_") && t.length === 93 ? "Länge stimmt (93 Zeichen), aber GitHub lehnt ihn ab: evtl. ein vertauschtes Zeichen."
      : `Er hat ${t.length} Zeichen und beginnt mit „${t.slice(0, 11)}“, erwartet sind 93 Zeichen mit „github_pat_“ am Anfang.`;
    throw new Error(`Der GitHub-Schlüssel ist ungültig oder abgelaufen. ${hint}`);
  }
  if (res.status === 403) throw new Error("Der GitHub-Schlüssel hat keinen Zugriff auf das Daten-Repository.");
  if (!res.ok) throw new Error(`Lesen fehlgeschlagen (HTTP ${res.status})`);
  const file = await res.json();
  let data = null;
  try { data = JSON.parse(b64decode(file.content || "")); } catch { data = null; }
  return { data, sha: file.sha };
}

async function ghWrite(shared, sha) {
  const res = await fetch(ghUrl(), {
    method: "PUT",
    headers: { ...ghHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify({
      message: `Spielstand ${new Date().toISOString().slice(0, 16).replace("T", " ")}`,
      content: b64encode(JSON.stringify(shared, null, 1)),
      branch: githubData.branch || "main",
      ...(sha ? { sha } : {}),
    }),
  });
  if (res.ok) return true;
  if (res.status === 409 || res.status === 422) return false; // anderes Gerät war schneller
  if (res.status === 401 || res.status === 403) throw new Error("Der GitHub-Schlüssel darf nicht schreiben (Berechtigung „Contents: Read and write“ nötig).");
  throw new Error(`Speichern fehlgeschlagen (HTTP ${res.status})`);
}

async function syncGithub() {
  if (!store.get().ghToken) { setStatus("schluessel"); return false; }
  for (let attempt = 0; attempt < 4; attempt++) {
    const remote = await ghRead();
    const merged = store.sharedPart(store.merge(store.get(), remote.data));
    if (remote.data && same(merged, remote.data)) {
      store.applyShared(merged); // nichts Neues für GitHub
      return true;
    }
    if (await ghWrite(merged, remote.sha)) { store.applyShared(merged); return true; }
  }
  throw new Error("Zu viele gleichzeitige Änderungen, bitte gleich nochmal versuchen.");
}

// ---------- Realtime Database (Ersatzweg) ----------
function rtdbUrl(code) {
  return `${firebaseConfig.databaseURL.replace(/\/$/, "")}/families/${code}.json`;
}
async function syncRtdb() {
  const code = store.get().familyCode;
  const res = await fetch(rtdbUrl(code), { cache: "no-store" });
  if (!res.ok) throw new Error(`Lesen fehlgeschlagen (HTTP ${res.status})`);
  const text = await res.json();
  let remote = null;
  try { remote = text ? JSON.parse(text) : null; } catch { remote = null; }
  const merged = store.sharedPart(store.merge(store.get(), remote));
  const put = await fetch(rtdbUrl(code), { method: "PUT", body: JSON.stringify(JSON.stringify(merged)) });
  if (!put.ok) throw new Error(`Speichern fehlgeschlagen (HTTP ${put.status})`);
  store.applyShared(merged);
  return true;
}

// ---------- Ablauf ----------
async function syncOnce() {
  if (!enabled()) { setStatus("aus"); return false; }
  if (mode() === "github" && !store.get().ghToken) { setStatus("schluessel"); return false; }
  if (!navigator.onLine) { setStatus("offline"); return false; }
  setStatus("verbinde");
  try {
    const ok = mode() === "github" ? await syncGithub() : await syncRtdb();
    if (ok) setStatus("ok");
    return ok;
  } catch (e) {
    console.warn("Abgleich fehlgeschlagen", e);
    const msg = String((e && e.message) || e);
    const blocked = /Failed to fetch|NetworkError|Load failed|Connection failed/i.test(msg);
    setStatus(navigator.onLine ? "fehler" : "offline", blocked ? "Keine Verbindung (vielleicht vom Kinderfilter blockiert)." : msg);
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
  });
}
