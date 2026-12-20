// Kleine Töne, direkt erzeugt (keine Audiodateien nötig).
import * as store from "./store.js";

let ctx = null;
function ac() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

function tone(freq, start, dur, type = "sine", vol = 0.18) {
  const c = ac();
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, c.currentTime + start);
  g.gain.linearRampToValueAtTime(vol, c.currentTime + start + 0.02);
  g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + start + dur);
  o.connect(g).connect(c.destination);
  o.start(c.currentTime + start);
  o.stop(c.currentTime + start + dur + 0.05);
}

function play(fn) {
  if (!store.get().sound) return;
  try { fn(); } catch { /* Ton ist nicht wichtig */ }
}

export const correct = () => play(() => { tone(660, 0, 0.15); tone(880, 0.12, 0.25); });
export const wrong = () => play(() => { tone(300, 0, 0.18, "triangle", 0.12); tone(240, 0.15, 0.25, "triangle", 0.12); });
export const tap = () => play(() => tone(520, 0, 0.06, "sine", 0.08));
export const fanfare = () => play(() => {
  [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.13, 0.3));
  tone(1047, 0.6, 0.6);
});
