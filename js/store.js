// Spielstand: lokal gespeichert, geräteübergreifend zusammenführbar.
// Jedes Gerät zählt seine eigenen Sterne und Übungszeiten; beim Abgleich
// gewinnt pro Wert der höhere Stand bzw. der neuere Zeitstempel.

const KEY = "lernwelt-state-v1";
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function randomCode(len) {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += CODE_ALPHABET[b % CODE_ALPHABET.length];
  return s;
}

export function newFamilyCode() {
  return randomCode(16);
}

export function formatCode(code) {
  return (code || "").replace(/(.{4})(?=.)/g, "$1-");
}

export function normalizeCode(input) {
  return (input || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function todayKey(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function emptyState() {
  return {
    version: 1,
    name: "",
    nameT: 0,
    deviceId: randomCode(10),
    familyCode: newFamilyCode(),
    sound: true,
    devices: {},   // deviceId -> { stars }
    q: {},         // "topic:frage" -> { s: Serie richtig, n: gesehen, r: richtig, w: falsch, t: Zeit }
    days: {},      // "JJJJ-MM-TT" -> { deviceId: Sekunden }
    lastSync: 0,
  };
}

let state = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...emptyState(), ...JSON.parse(raw) };
  } catch (e) {
    console.warn("Spielstand konnte nicht gelesen werden", e);
  }
  const s = emptyState();
  localStorage.setItem(KEY, JSON.stringify(s));
  return s;
}

const listeners = new Set();
export function onChange(fn) { listeners.add(fn); }

export function save() {
  localStorage.setItem(KEY, JSON.stringify(state));
  for (const fn of listeners) fn(state);
}

export function get() { return state; }

export function setName(name) {
  state.name = name.trim();
  state.nameT = Date.now();
  save();
}

export function setSound(on) { state.sound = !!on; save(); }

export function setFamilyCode(code) { state.familyCode = code; save(); }

// Zugangsschlüssel für das GitHub-Daten-Repository (nur auf diesem Gerät gespeichert)
// Leerzeichen, Zeilenumbrüche und unsichtbare Zeichen entfernen; falls mehr Text mitkopiert
// wurde, nur den eigentlichen Schlüssel (github_pat_… bzw. ghp_…) übernehmen.
export function cleanToken(token) {
  const t = String(token || "").replace(/[\s\u200B-\u200D\uFEFF]+/g, "");
  const m = t.match(/(github_pat_[A-Za-z0-9_]+|ghp_[A-Za-z0-9]+)/);
  return m ? m[1] : t;
}
export function setGhToken(token) { state.ghToken = cleanToken(token); save(); }

export function totalStars() {
  return Object.values(state.devices).reduce((sum, d) => sum + (d.stars || 0), 0);
}

export function addStars(n) {
  const d = state.devices[state.deviceId] || (state.devices[state.deviceId] = { stars: 0 });
  d.stars += n;
}

export function qKey(topicId, qid) { return `${topicId}:${qid}`; }

export function qState(topicId, qid) {
  return state.q[qKey(topicId, qid)] || { s: 0, n: 0, r: 0, w: 0, t: 0 };
}

export function isMastered(topicId, qid) {
  return qState(topicId, qid).s >= 2;
}

// firstTry: erste Antwort auf diese Frage in der Runde (Wiederholungen zählen nicht für die Serie)
export function recordAnswer(topicId, qid, correct, firstTry) {
  const k = qKey(topicId, qid);
  const st = { s: 0, n: 0, r: 0, w: 0, t: 0, ...state.q[k] };
  st.n += 1;
  if (correct) {
    st.r += 1;
    if (firstTry) st.s += 1;
  } else {
    st.w += 1;
    st.s = 0;
  }
  st.t = Date.now();
  state.q[k] = st;
}

export function addPracticeSeconds(sec) {
  const day = todayKey();
  const d = state.days[day] || (state.days[day] = {});
  d[state.deviceId] = (d[state.deviceId] || 0) + sec;
}

export function markPracticedToday() {
  const day = todayKey();
  if (!state.days[day]) state.days[day] = {};
  if (state.days[day][state.deviceId] === undefined) state.days[day][state.deviceId] = 0;
}

export function practiceSecondsOn(day) {
  const d = state.days[day];
  if (!d) return 0;
  return Object.values(d).reduce((a, b) => a + b, 0);
}

// Übungstage in Folge (heute oder gestern endend)
export function dayStreak() {
  let streak = 0;
  const d = new Date();
  if (!state.days[todayKey(d)]) d.setDate(d.getDate() - 1);
  while (state.days[todayKey(d)]) {
    streak += 1;
    d.setDate(d.getDate() - 1);
  }
  return streak;
}

export function resetProgress() {
  const keep = { name: state.name, nameT: state.nameT, deviceId: state.deviceId, familyCode: state.familyCode, sound: state.sound, ghToken: state.ghToken };
  state = { ...emptyState(), ...keep, resetT: Date.now() };
  save();
}

// Zwei Spielstände zusammenführen (für den Abgleich zwischen Geräten)
export function merge(a, b) {
  if (!b) return a;
  const out = { ...a };
  // Zurücksetzen auf einem Gerät gilt für alle: ältere Daten verwerfen
  const resetT = Math.max(a.resetT || 0, b.resetT || 0);
  const fresh = (x) => (x.resetT || 0) >= resetT;
  const A = fresh(a) ? a : { devices: {}, q: {}, days: {} };
  const B = fresh(b) ? b : { devices: {}, q: {}, days: {} };
  out.resetT = resetT || undefined;

  if ((b.nameT || 0) > (a.nameT || 0)) { out.name = b.name; out.nameT = b.nameT; }

  out.devices = {};
  for (const id of new Set([...Object.keys(A.devices || {}), ...Object.keys(B.devices || {})])) {
    out.devices[id] = { stars: Math.max(A.devices?.[id]?.stars || 0, B.devices?.[id]?.stars || 0) };
  }

  out.q = {};
  for (const k of new Set([...Object.keys(A.q || {}), ...Object.keys(B.q || {})])) {
    const x = A.q?.[k], y = B.q?.[k];
    out.q[k] = !x ? y : !y ? x : (y.t > x.t ? y : x);
  }

  out.days = {};
  for (const day of new Set([...Object.keys(A.days || {}), ...Object.keys(B.days || {})])) {
    const x = A.days?.[day] || {}, y = B.days?.[day] || {};
    const m = {};
    for (const id of new Set([...Object.keys(x), ...Object.keys(y)])) m[id] = Math.max(x[id] || 0, y[id] || 0);
    out.days[day] = m;
  }
  return out;
}

// Nur die geteilten Daten (ohne gerätespezifische Einstellungen)
export function sharedPart(s = state) {
  return { name: s.name, nameT: s.nameT, devices: s.devices, q: s.q, days: s.days, resetT: s.resetT };
}

export function applyShared(shared) {
  const merged = merge(state, shared);
  state = { ...state, ...sharedPart(merged), lastSync: Date.now() };
  save();
}
