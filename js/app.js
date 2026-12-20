import * as store from "./store.js";
import * as sync from "./sync.js";
import * as sound from "./sound.js";

const ROUND_SIZE = 10;
const WRITE_PER_ROUND = 3;   // Schreibfragen pro Runde
const STICKERS_PER_SECTION = 4;
const root = document.getElementById("app");
let topics = [];          // geladene Themenpakete
let current = null;       // aktuelle Ansicht { view, ...params }
let round = null;         // laufende Quizrunde

// ---------- kleine Helfer ----------
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style") el.style.cssText = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function go(view, params = {}, push = true) {
  current = { view, ...params };
  if (push) history.pushState(current, "");
  render();
  window.scrollTo(0, 0);
}

window.addEventListener("popstate", (e) => {
  round = null;
  current = e.state || { view: "home" };
  render();
});

// ---------- Fortschritt ----------
function sectionQuestions(topic, sectionId) {
  return topic.questions.filter((q) => !sectionId || q.section === sectionId);
}

function masteredCount(topic, sectionId) {
  return sectionQuestions(topic, sectionId).filter((q) => store.isMastered(topic.id, q.id)).length;
}

function pct(topic, sectionId) {
  const total = sectionQuestions(topic, sectionId).length;
  return total ? masteredCount(topic, sectionId) / total : 0;
}

function stickersUnlocked(topic, sectionId) {
  return Math.min(STICKERS_PER_SECTION, Math.floor(pct(topic, sectionId) * STICKERS_PER_SECTION + 1e-9));
}

function progressBar(p, color) {
  return h("div", { class: "bar" },
    h("div", { class: "bar-fill", style: `width:${Math.round(p * 100)}%;background:${color || "var(--accent)"}` }));
}

function header(title, back) {
  const s = store.get();
  return h("header", { class: "top" },
    back ? h("button", { class: "icon-btn", "aria-label": "Zurück", onclick: () => history.back() }, "⬅") : h("span", { class: "logo" }, "🌟"),
    h("div", { class: "top-title" }, title),
    h("div", { class: "top-stars", title: "Deine Sterne" }, "⭐ ", String(store.totalStars())),
    store.dayStreak() >= 2 ? h("div", { class: "top-streak", title: "Tage in Folge geübt" }, "🔥 ", String(store.dayStreak())) : null,
    h("button", { class: "icon-btn", "aria-label": "Elternbereich", onclick: () => go("gate") }, "⚙️"),
  );
}

// ---------- Ansichten ----------
const views = {
  welcome() {
    const input = h("input", { class: "big-input", placeholder: "Dein Name", maxlength: 20, autocomplete: "off" });
    const start = () => {
      if (!input.value.trim()) { input.focus(); return; }
      store.setName(input.value);
      sync.scheduleSync(200);
      go("home", {}, false);
      history.replaceState(current, "");
    };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") start(); });
    setTimeout(() => input.focus(), 50);
    return h("main", { class: "center welcome" },
      h("div", { class: "hero-emoji" }, "🌍"),
      h("h1", {}, "Willkommen in deiner Lernwelt!"),
      h("p", { class: "lead" }, "Wie heißt du?"),
      input,
      h("button", { class: "btn primary big", onclick: start }, "Los geht's! 🚀"),
    );
  },

  home() {
    const s = store.get();
    return h("div", {},
      header(`Hallo ${s.name}!`),
      h("main", { class: "wrap" },
        h("p", { class: "lead" }, "Was möchtest du heute üben?"),
        h("div", { class: "grid" },
          topics.map((t) => {
            const p = pct(t);
            return h("button", { class: "card topic-card", style: `--c:${t.color || "#4aa3df"}`, onclick: () => go("topic", { topicId: t.id }) },
              h("div", { class: "card-emoji" }, t.icon || "📚"),
              h("div", { class: "card-title" }, t.title),
              h("div", { class: "card-sub" }, t.subject || ""),
              progressBar(p, t.color),
              h("div", { class: "card-sub" }, `${masteredCount(t)} von ${t.questions.length} Fragen gemeistert`),
            );
          }),
        ),
      ),
    );
  },

  topic({ topicId }) {
    const t = topics.find((x) => x.id === topicId);
    if (!t) return views.home();
    return h("div", {},
      header(t.title, true),
      h("main", { class: "wrap" },
        h("div", { class: "sea" },
          t.sections.map((sec) => {
            const p = pct(t, sec.id);
            const done = p >= 1;
            return h("button", { class: "card island" + (done ? " done" : ""), style: `--c:${sec.color}`, onclick: () => startRound(t, sec.id) },
              done ? h("div", { class: "badge-done" }, "🏅") : null,
              h("div", { class: "island-emoji" }, sec.icon),
              h("div", { class: "card-title" }, sec.title),
              progressBar(p, sec.color),
              h("div", { class: "card-sub" }, `${Math.round(p * 100)} %`),
              h("div", { class: "mini-stickers" },
                sec.stickers.map((st, i) => h("span", { class: i < stickersUnlocked(t, sec.id) ? "" : "locked" }, i < stickersUnlocked(t, sec.id) ? st.emoji : "❔"))),
            );
          }),
        ),
        h("div", { class: "row-btns" },
          h("button", { class: "btn primary big", onclick: () => startRound(t, null) }, "🎲 Mix aus allen"),
          h("button", { class: "btn big", onclick: () => go("album", { topicId: t.id }) }, "📒 Sticker-Album"),
        ),
        h("p", { class: "hint" }, `Insgesamt ${masteredCount(t)} von ${t.questions.length} Fragen gemeistert. Eine Frage ist gemeistert, wenn du sie zweimal hintereinander richtig beantwortest.`),
      ),
    );
  },

  album({ topicId }) {
    const t = topics.find((x) => x.id === topicId);
    return h("div", {},
      header("Sticker-Album", true),
      h("main", { class: "wrap" },
        t.sections.map((sec) => {
          const n = stickersUnlocked(t, sec.id);
          return h("section", { class: "album-sec", style: `--c:${sec.color}` },
            h("h2", {}, sec.icon, " ", sec.title),
            h("div", { class: "album-row" },
              sec.stickers.map((st, i) => i < n
                ? h("div", { class: "sticker" }, h("div", { class: "sticker-emoji" }, st.emoji), h("div", {}, st.name))
                : h("div", { class: "sticker locked" }, h("div", { class: "sticker-emoji" }, "❔"), h("div", {}, `ab ${(i + 1) * 25} %`)))),
            n >= STICKERS_PER_SECTION
              ? h("button", { class: "btn", onclick: () => go("certificate", { topicId: t.id, sectionId: sec.id }) }, "📜 Meine Urkunde")
              : null,
          );
        }),
      ),
    );
  },

  certificate({ topicId, sectionId }) {
    const t = topics.find((x) => x.id === topicId);
    const sec = t.sections.find((s) => s.id === sectionId);
    const date = new Date().toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" });
    return h("div", {},
      h("div", { class: "no-print" }, header("Urkunde", true)),
      h("main", { class: "wrap" },
        h("div", { class: "certificate", style: `--c:${sec.color}` },
          h("div", { class: "cert-emoji" }, sec.icon),
          h("h1", {}, "Urkunde"),
          h("p", {}, "Hiermit wird bestätigt, dass"),
          h("div", { class: "cert-name" }, store.get().name),
          h("p", {}, "alle Fragen zum Thema"),
          h("div", { class: "cert-topic" }, sec.title),
          h("p", {}, "gemeistert hat und jetzt ein echter Profi ist!"),
          h("div", { class: "cert-stickers" }, sec.stickers.map((s) => s.emoji).join(" ")),
          h("p", { class: "cert-date" }, date),
        ),
        h("div", { class: "row-btns no-print" }, h("button", { class: "btn primary big", onclick: () => window.print() }, "🖨️ Drucken")),
      ),
    );
  },

  quiz() {
    if (!round) return views.home();
    const item = round.queue[round.pos];
    const q = item.q;
    const total = round.queue.length;
    const body = h("div", { class: "quiz-body" });
    const wrapEl = h("div", {},
      h("header", { class: "top quiz-top" },
        h("button", { class: "icon-btn", "aria-label": "Runde beenden", onclick: () => history.back() }, "✖"),
        h("div", { class: "dots" }, round.queue.map((it, i) =>
          h("span", { class: "dot" + (i < round.pos ? (it.ok ? " ok" : " bad") : i === round.pos ? " now" : "") }))),
        h("div", { class: "top-stars", id: "round-stars" }, "⭐ ", String(store.totalStars())),
      ),
      h("main", { class: "wrap quiz" },
        h("div", { class: "q-meta", style: `--c:${round.sectionColor(q)}` }, round.sectionLabel(q), item.retry ? " · Noch einmal!" : "", ` · Frage ${round.pos + 1} von ${total}`),
        body,
      ),
    );
    renderQuestion(q, body, (correct, extra) => onAnswered(item, correct, body, extra));
    return wrapEl;
  },

  result() {
    const r = current.result;
    const t = topics.find((x) => x.id === r.topicId);
    const great = r.firstCorrect >= Math.ceil(r.count * 0.8);
    return h("div", {},
      header("Geschafft!", false),
      h("main", { class: "center" },
        h("div", { class: "hero-emoji" }, great ? "🏆" : r.firstCorrect >= r.count / 2 ? "🎉" : "💪"),
        h("h1", {}, `${r.firstCorrect} von ${r.count} richtig!`),
        h("p", { class: "lead" }, great ? "Super gemacht!" : r.firstCorrect >= r.count / 2 ? "Gut gemacht!" : "Weiter so, Übung macht den Meister!"),
        h("div", { class: "earned" }, `+${r.stars} ⭐`),
        r.newStickers.length ? h("div", { class: "new-stickers" },
          h("h2", {}, "Neue Sticker für dein Album!"),
          h("div", { class: "album-row" }, r.newStickers.map((st) => h("div", { class: "sticker pop" }, h("div", { class: "sticker-emoji" }, st.emoji), h("div", {}, st.name))))) : null,
        r.newCertificates.map((sec) => h("div", { class: "cert-note" }, `📜 Neue Urkunde: ${sec.title}! Du findest sie im Sticker-Album.`)),
        h("div", { class: "row-btns" },
          h("button", { class: "btn primary big", onclick: () => startRound(t, r.sectionId, true) }, "Noch eine Runde 🔁"),
          h("button", { class: "btn big", onclick: () => history.back() }, "Zur Inselkarte 🗺️"),
        ),
      ),
    );
  },

  gate() {
    const a = 3 + Math.floor(Math.random() * 7), b = 3 + Math.floor(Math.random() * 7);
    const input = h("input", { class: "big-input", inputmode: "numeric", autocomplete: "off" });
    const msg = h("p", { class: "hint" });
    const check = () => {
      if (Number(input.value) === a * b) { go("parents", {}, false); history.replaceState(current, ""); }
      else { msg.textContent = "Leider falsch."; input.value = ""; input.focus(); }
    };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") check(); });
    setTimeout(() => input.focus(), 50);
    return h("div", {},
      header("Elternbereich", true),
      h("main", { class: "center" },
        h("p", { class: "lead" }, "Für Eltern: Wie viel ist"),
        h("h1", {}, `${a} × ${b} ?`),
        input,
        h("button", { class: "btn primary big", onclick: check }, "Öffnen"),
        msg,
      ),
    );
  },

  parents() {
    const s = store.get();
    const nameInput = h("input", { class: "input", value: s.name, maxlength: 20 });
    const codeInput = h("input", { class: "input", placeholder: "XXXX-XXXX-XXXX-XXXX", autocomplete: "off" });
    const codeMsg = h("p", { class: "hint" });
    // Mehrzeiliges Feld, damit der ganze Schlüssel sichtbar ist und Tippfehler auffallen
    const tokenInput = h("textarea", { class: "input token", rows: 3, placeholder: "github_pat_…", autocomplete: "off", autocapitalize: "off", autocorrect: "off", spellcheck: "false" });
    tokenInput.value = s.ghToken || "";
    const tokenCount = h("p", { class: "hint token-count" });
    const updateCount = () => {
      const t = store.cleanToken(tokenInput.value);
      const ok = t.startsWith("github_pat_") && t.length === 93;
      tokenCount.textContent = `${t.length} von 93 Zeichen` + (t && !t.startsWith("github_pat_") ? " · muss mit „github_pat_“ beginnen" : "") + (ok ? " ✔" : "");
      tokenCount.style.color = ok ? "var(--good)" : "";
    };
    tokenInput.addEventListener("input", updateCount);
    updateCount();
    const st = sync.getStatus();
    const statusText = !sync.enabled() ? "Noch nicht eingerichtet: Fortschritt wird nur auf diesem Gerät gespeichert."
      : st.status === "ok" ? `Abgeglichen${st.lastSync ? " um " + new Date(st.lastSync).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : ""}.`
      : st.status === "schluessel" ? "Noch kein GitHub-Schlüssel eingetragen: Fortschritt wird nur auf diesem Gerät gespeichert."
      : st.status === "verbinde" ? "Verbinde …"
      : st.status === "offline" ? "Gerade offline. Der Abgleich passiert automatisch, sobald Internet da ist."
      : st.status === "fehler" ? `Abgleich fehlgeschlagen: ${st.lastError}` : "";

    // Übungstage der letzten 14 Tage
    const days = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const key = store.todayKey(d);
      days.push({ label: d.toLocaleDateString("de-DE", { weekday: "short", day: "numeric" }), min: Math.round(store.practiceSecondsOn(key) / 60), practiced: !!s.days[key] });
    }
    const maxMin = Math.max(10, ...days.map((d) => d.min));

    // schwierige Fragen
    const hard = [];
    for (const t of topics) for (const q of t.questions) {
      const qs = store.qState(t.id, q.id);
      if (qs.w > 0) hard.push({ q, t, qs, rate: qs.w / qs.n });
    }
    hard.sort((x, y) => y.qs.w - x.qs.w || y.rate - x.rate);

    let confirmReset = false;
    const resetBtn = h("button", { class: "btn danger", onclick: () => {
      if (!confirmReset) { confirmReset = true; resetBtn.textContent = "Wirklich alles löschen? Nochmal tippen"; return; }
      store.resetProgress(); sync.scheduleSync(100); go("home", {}, false);
    } }, "Fortschritt zurücksetzen");

    return h("div", {},
      header("Elternbereich", true),
      h("main", { class: "wrap parents" },
        h("section", { class: "panel" },
          h("h2", {}, "Überblick"),
          h("p", {}, `⭐ ${store.totalStars()} Sterne · 🔥 ${store.dayStreak()} ${store.dayStreak() === 1 ? "Tag" : "Tage"} in Folge`),
          topics.map((t) => h("div", {},
            h("h3", {}, t.title),
            t.sections.map((sec) => h("div", { class: "stat-row" },
              h("span", {}, `${sec.icon} ${sec.title}`),
              progressBar(pct(t, sec.id), sec.color),
              h("span", { class: "stat-num" }, `${masteredCount(t, sec.id)}/${sectionQuestions(t, sec.id).length}`))))),
        ),
        h("section", { class: "panel" },
          h("h2", {}, "Übungszeit (letzte 14 Tage)"),
          h("div", { class: "days" }, days.map((d) =>
            h("div", { class: "day" },
              h("div", { class: "day-bar-wrap" }, h("div", { class: "day-bar" + (d.practiced ? "" : " none"), style: `height:${Math.max(d.practiced ? 6 : 2, (d.min / maxMin) * 100)}%` })),
              h("div", { class: "day-min" }, d.practiced ? `${d.min}′` : ""),
              h("div", { class: "day-label" }, d.label)))),
        ),
        h("section", { class: "panel" },
          h("h2", {}, "Häufig falsch beantwortet"),
          hard.length ? h("ol", { class: "hard" }, hard.slice(0, 10).map((x) =>
            h("li", {}, h("strong", {}, x.q.prompt), h("span", { class: "hint" }, ` ${x.qs.w}× falsch, ${x.qs.r}× richtig`))))
            : h("p", { class: "hint" }, "Noch keine Fehler, prima!"),
        ),
        h("section", { class: "panel" },
          h("h2", {}, "Rechner und Tablet verbinden"),
          h("p", {}, statusText),
          sync.mode() === "github" ? [
            h("p", { class: "hint" }, s.ghToken
              ? "GitHub-Schlüssel ist auf diesem Gerät eingetragen. Auf beiden Geräten muss derselbe Schlüssel stehen."
              : "Trag hier den GitHub-Schlüssel ein (beginnt mit github_pat_). Auf beiden Geräten derselbe Schlüssel."),
            tokenInput, tokenCount,
            h("div", { class: "inline" },
              h("button", { class: "btn", onclick: async () => {
                const t = tokenInput.value.trim();
                if (!t) { codeMsg.textContent = "Bitte den Schlüssel einfügen."; return; }
                store.setGhToken(t);
                codeMsg.textContent = "Gespeichert. Gleiche ab …";
                await sync.syncNow();
                render();
              } }, "Speichern")),
            s.ghToken ? h("button", { class: "btn", onclick: () => { store.setGhToken(""); render(); } }, "Schlüssel entfernen") : null,
          ] : [
            h("p", {}, "Familien-Code dieses Geräts:"),
            h("div", { class: "code" }, store.formatCode(s.familyCode)),
            h("p", { class: "hint" }, "Auf dem zweiten Gerät hier denselben Code eingeben. Der Fortschritt beider Geräte wird dabei zusammengeführt."),
            h("div", { class: "inline" }, codeInput,
              h("button", { class: "btn", onclick: async () => {
                const c = store.normalizeCode(codeInput.value);
                if (c.length !== 16) { codeMsg.textContent = "Der Code hat 16 Zeichen."; return; }
                store.setFamilyCode(c);
                codeMsg.textContent = "Verbunden. Gleiche ab …";
                await sync.syncNow();
                render();
              } }, "Verbinden")),
          ],
          codeMsg,
          sync.enabled() ? h("button", { class: "btn", onclick: async () => { await sync.syncNow(); render(); } }, "🔄 Jetzt abgleichen") : null,
        ),
        h("section", { class: "panel" },
          h("h2", {}, "Einstellungen"),
          h("div", { class: "inline" }, h("label", {}, "Name: "), nameInput,
            h("button", { class: "btn", onclick: () => { if (nameInput.value.trim()) { store.setName(nameInput.value); sync.scheduleSync(); render(); } } }, "Speichern")),
          h("label", { class: "check" },
            h("input", { type: "checkbox", checked: s.sound ? true : null, onchange: (e) => store.setSound(e.target.checked) }), " Töne an"),
          h("p", {}, resetBtn),
          h("p", { class: "hint" }, `Version ${window.APP_VERSION || ""}`),
        ),
      ),
    );
  },
};

// ---------- Quiz ----------
function pickQuestions(topic, sectionId) {
  const pool = sectionQuestions(topic, sectionId);
  const scored = pool.map((q) => {
    const st = store.qState(topic.id, q.id);
    let prio;
    if (st.n > 0 && st.s === 0) prio = 4;        // zuletzt falsch
    else if (st.n === 0) prio = 3;               // neu
    else if (st.s === 1) prio = 2.5;             // fast gemeistert
    else prio = 0.5;                             // gemeistert: nur zur Auffrischung
    return { q, score: prio + Math.random() * 1.2 };
  });
  scored.sort((a, b) => b.score - a.score);
  const size = Math.min(ROUND_SIZE, pool.length);
  // In jeder Runde ein paar Schreibfragen (Rechtschreibung üben), Rest gemischt
  const writes = scored.filter((x) => x.q.type === "write").slice(0, Math.min(WRITE_PER_ROUND, size));
  const others = scored.filter((x) => x.q.type !== "write").slice(0, size - writes.length);
  const picked = [...others, ...writes];
  if (picked.length < size) picked.push(...scored.filter((x) => !picked.includes(x)).slice(0, size - picked.length));
  return shuffle(picked).map((x) => x.q);
}

function startRound(topic, sectionId, replace = false) {
  const qs = pickQuestions(topic, sectionId);
  const secById = Object.fromEntries(topic.sections.map((s) => [s.id, s]));
  round = {
    topic, sectionId,
    queue: qs.map((q) => ({ q, retry: false, ok: null })),
    pos: 0, firstCorrect: 0, stars: 0, count: qs.length,
    stickersBefore: Object.fromEntries(topic.sections.map((s) => [s.id, stickersUnlocked(topic, s.id)])),
    sectionLabel: (q) => `${secById[q.section]?.icon || ""} ${secById[q.section]?.title || ""}`,
    sectionColor: (q) => secById[q.section]?.color || "var(--accent)",
  };
  store.markPracticedToday();
  store.save();
  if (replace) { go("quiz", {}, false); history.replaceState(current, ""); }
  else go("quiz");
}

function renderQuestion(q, body, done) {
  if (q.visual) body.append(h("div", { class: "q-visual" }, q.visual));
  if (q.type === "tf") body.append(h("div", { class: "q-kicker" }, "Richtig oder falsch?"));
  if (q.type === "write") body.append(h("div", { class: "q-kicker" }, "✏️ Schreib die Antwort!"));
  body.append(h("h2", { class: "q-prompt" }, q.prompt));

  if (q.type === "write") {
    renderWrite(q, body, done);
  } else if (q.type === "mc" || q.type === "tf") {
    const opts = q.type === "tf"
      ? [{ label: "👍 Richtig", value: true }, { label: "👎 Falsch", value: false }]
      : shuffle(q.options).map((o) => ({ label: o, value: o }));
    const list = h("div", { class: "answers" + (q.type === "tf" ? " tf" : "") });
    let locked = false;
    const buttons = opts.map((o) => {
      const b = h("button", { class: "answer", onclick: () => {
        if (locked) return;
        locked = true;
        const correct = o.value === q.answer;
        b.classList.add(correct ? "right" : "wrong");
        if (!correct) buttons.find((x) => x._value === q.answer)?.classList.add("right");
        buttons.forEach((x) => x.classList.add("locked"));
        done(correct);
      } }, o.label);
      b._value = o.value;
      return b;
    });
    list.append(...buttons);
    body.append(list);
  } else if (q.type === "match") {
    body.append(h("p", { class: "hint" }, "Tippe links und dann rechts auf das passende Paar."));
    const left = q.pairs.map(([l, r]) => ({ l, r }));
    const rights = shuffle(q.pairs.map(([, r]) => r));
    let selected = null, mistakes = 0, matched = 0;
    const colL = h("div", { class: "match-col" });
    const colR = h("div", { class: "match-col" });
    const lBtns = left.map((p) => {
      const b = h("button", { class: "answer match", onclick: () => {
        if (b.classList.contains("right")) return;
        sound.tap();
        lBtns.forEach((x) => x.classList.remove("sel"));
        b.classList.add("sel");
        selected = p;
      } }, p.l);
      b._pair = p;
      return b;
    });
    const rBtns = rights.map((r) => {
      const b = h("button", { class: "answer match", onclick: () => {
        if (!selected || b.classList.contains("right")) return;
        const lb = lBtns.find((x) => x._pair === selected);
        if (selected.r === r) {
          lb.classList.remove("sel"); lb.classList.add("right", "locked");
          b.classList.add("right", "locked");
          sound.tap();
          selected = null; matched += 1;
          if (matched === left.length) done(mistakes === 0);
        } else {
          mistakes += 1;
          sound.wrong();
          for (const x of [lb, b]) { x.classList.remove("shake"); void x.offsetWidth; x.classList.add("shake"); }
        }
      } }, r);
      return b;
    });
    colL.append(...lBtns); colR.append(...rBtns);
    body.append(h("div", { class: "match-grid" }, colL, colR));
  }
}

// ---------- Schreibfragen ----------
const isSep = (c) => c === " " || c === "-";
const lettersOnly = (str) => [...String(str)].filter((c) => !isSep(c)).join("");

function renderWrite(q, body, done) {
  const answer = q.answer;
  const chars = [...answer];
  const letterCount = chars.filter((c) => !isSep(c)).length;
  const boxes = chars.map((c) => isSep(c)
    ? h("span", { class: "lbox sep" }, c === "-" ? "-" : "")
    : h("span", { class: "lbox" }));
  const letterBoxes = boxes.filter((b) => !b.classList.contains("sep"));
  const input = h("input", {
    class: "big-input write-input", autocomplete: "off", autocapitalize: "off", autocorrect: "off",
    spellcheck: "false", maxlength: chars.length + 3, "aria-label": "Deine Antwort",
  });
  const check = h("button", { class: "btn primary big" }, "Prüfen ✔");
  const update = () => {
    const typed = [...lettersOnly(input.value)];
    letterBoxes.forEach((b, i) => {
      b.textContent = typed[i] || "";
      b.classList.toggle("filled", !!typed[i]);
    });
    letterBoxes.forEach((b, i) => b.classList.toggle("cursor", i === typed.length));
    counter.textContent = `${Math.min(typed.length, 99)} von ${letterCount} Buchstaben`;
    counter.classList.toggle("over", typed.length > letterCount);
  };
  const counter = h("div", { class: "hint write-count" });
  let locked = false;
  const submit = () => {
    if (locked) return;
    const typed = lettersOnly(input.value.trim());
    if (!typed) { input.focus(); return; }
    locked = true;
    input.disabled = true; check.style.display = "none";
    const accepted = [answer, ...(q.accept || [])].map(lettersOnly);
    const exact = accepted.includes(typed);
    const caseOnly = !exact && accepted.some((a) => a.toLowerCase() === typed.toLowerCase());
    const correct = exact || caseOnly;
    body.querySelector(".lboxes").classList.add(correct ? "right" : "wrong");
    done(correct, caseOnly ? { note: `Achte auf die Groß- und Kleinschreibung: „${answer}“` } : null);
  };
  input.addEventListener("input", update);
  // preventDefault: sonst löst dieselbe Enter-Taste gleich auch „Weiter“ aus
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } });
  check.addEventListener("click", submit);
  body.append(
    h("div", { class: "lboxes", onclick: () => input.focus() }, boxes),
    counter, input, h("div", { class: "row-btns" }, check),
  );
  update();
  setTimeout(() => input.focus(), 80);
}

function onAnswered(item, correct, body, extra) {
  const firstTry = !item.retry;
  store.recordAnswer(round.topic.id, item.q.id, correct, firstTry);
  item.ok = correct;
  let gained = 0;
  if (correct) {
    gained = firstTry ? 2 : 1;
    store.addStars(gained);
    round.stars += gained;
    if (firstTry) round.firstCorrect += 1;
    sound.correct();
    confetti();
  } else {
    sound.wrong();
    if (firstTry) round.queue.push({ q: item.q, retry: true, ok: null });
  }
  store.save();
  const starsEl = document.getElementById("round-stars");
  if (starsEl) starsEl.textContent = "⭐ " + store.totalStars();

  const q = item.q;
  const solution = q.type === "tf" ? (q.answer ? "Richtig" : "Falsch") : (q.type === "mc" || q.type === "write") ? q.answer : null;
  const next = h("button", { class: "btn primary big", onclick: () => nextQuestion() }, round.pos + 1 < round.queue.length ? "Weiter ➜" : "Fertig 🏁");
  body.append(h("div", { class: "feedback " + (correct ? "good" : "bad") },
    h("div", { class: "fb-title" }, correct ? (firstTry ? "Super! +2 ⭐" : "Jetzt stimmt's! +1 ⭐") : "Nicht ganz."),
    !correct && solution ? h("div", { class: "fb-solution" }, "Richtig ist: ", h("strong", {}, solution)) : null,
    extra && extra.note ? h("div", { class: "fb-solution" }, extra.note) : null,
    q.explain ? h("p", {}, q.explain) : null,
    !correct && firstTry ? h("p", { class: "hint" }, "Diese Frage kommt gleich noch einmal.") : null,
    next,
  ));
  setTimeout(() => next.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50);
  setTimeout(() => next.focus({ preventScroll: true }), 300);
}

function nextQuestion() {
  round.pos += 1;
  if (round.pos < round.queue.length) {
    current = { view: "quiz" };
    history.replaceState(current, "");
    render();
    window.scrollTo(0, 0);
    return;
  }
  finishRound();
}

function finishRound() {
  const t = round.topic;
  const newStickers = [], newCertificates = [];
  for (const sec of t.sections) {
    const before = round.stickersBefore[sec.id];
    const after = stickersUnlocked(t, sec.id);
    for (let i = before; i < after; i++) newStickers.push(sec.stickers[i]);
    if (before < STICKERS_PER_SECTION && after >= STICKERS_PER_SECTION) newCertificates.push(sec);
  }
  const result = { topicId: t.id, sectionId: round.sectionId, firstCorrect: round.firstCorrect, count: round.count, stars: round.stars, newStickers, newCertificates };
  round = null;
  sync.scheduleSync(300);
  if (newStickers.length || newCertificates.length) sound.fanfare();
  current = { view: "result", result };
  history.replaceState(current, "");
  render();
  if (result.firstCorrect >= Math.ceil(result.count * 0.8)) confetti(80);
}

function confetti(n = 30) {
  const colors = ["#f6c90e", "#e05a47", "#2aa56b", "#3a6fd8", "#9b59b6", "#f0a020"];
  const layer = h("div", { class: "confetti" });
  for (let i = 0; i < n; i++) {
    layer.append(h("span", { style: `left:${Math.random() * 100}%;background:${colors[i % colors.length]};animation-delay:${Math.random() * 0.3}s;animation-duration:${1 + Math.random() * 0.8}s;transform:rotate(${Math.random() * 360}deg)` }));
  }
  document.body.append(layer);
  setTimeout(() => layer.remove(), 2200);
}

// ---------- Rendern ----------
function render() {
  const s = store.get();
  if (!s.name && current?.view !== "gate" && current?.view !== "parents") current = { view: "welcome" };
  const fn = views[current?.view] || views.home;
  root.replaceChildren(fn(current || {}));
}

// Übungszeit mitzählen, solange ein Quiz offen und sichtbar ist
setInterval(() => {
  if (current?.view === "quiz" && document.visibilityState === "visible") {
    store.addPracticeSeconds(15);
    store.save();
  }
}, 15000);

// ---------- Start ----------
async function loadTopics() {
  const idx = await (await fetch("topics/index.json", { cache: "no-cache" })).json();
  const loaded = await Promise.all(idx.topics.map(async (t) => {
    try {
      const data = await (await fetch(t.file, { cache: "no-cache" })).json();
      return { ...t, ...data };
    } catch (e) {
      console.warn("Thema konnte nicht geladen werden", t.file, e);
      return null;
    }
  }));
  return loaded.filter(Boolean);
}

async function main() {
  try {
    topics = await loadTopics();
  } catch (e) {
    root.replaceChildren(h("main", { class: "center" }, h("h1", {}, "Hoppla!"), h("p", {}, "Die Fragen konnten nicht geladen werden. Bitte einmal mit Internet öffnen.")));
    return;
  }
  current = { view: "home" };
  history.replaceState(current, "");
  render();
  sync.onStatus(() => { if (current?.view === "parents") render(); });
  let lastStars = store.totalStars();
  store.onChange(() => {
    // Nach einem Abgleich die Startseiten aktualisieren
    if (store.totalStars() !== lastStars && ["home", "topic", "album"].includes(current?.view)) render();
    lastStars = store.totalStars();
  });
  sync.start();
}

if ("serviceWorker" in navigator) {
  // Kommt eine neue Version an, einmal automatisch neu laden (nicht mitten im Quiz).
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController) return;
    if (current?.view === "quiz") window.addEventListener("popstate", () => location.reload(), { once: true });
    else location.reload();
  });
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").then((r) => r.update()).catch(() => {}));
}

main();
