# Johns Lernwelt

Lernquiz für Kinder mit Sternen, Stickern, Urkunden und Lernfortschritt. Läuft als Web-App (PWA) auf dem Windows-Rechner und im Browser des Fire-Kids-Tablets. Erstes Thema: **Weltreise der Religionen** (Ethik, Klasse 3).

## Aufbau

- `index.html`, `css/`, `js/`: die App, ohne Build-Schritt (reines HTML/CSS/JavaScript)
- `topics/index.json`: Liste der Themen. Ein neues Thema = neue JSON-Datei in `topics/` + Eintrag hier
- `topics/<thema>.json`: Abschnitte (Inseln mit Stickern) und Fragen
- `js/config.js`: Firebase-Zugangsdaten für den gemeinsamen Fortschritt (leer = nur lokal)
- `firestore.rules`: Sicherheitsregeln für Firestore
- `sw.js`: Offline-Cache. Bei Änderungen an App-Dateien `VERSION` erhöhen

## Fragetypen

| type | Felder |
|---|---|
| `mc` | `prompt`, `options` (3), `answer`, optional `visual` (Emoji) |
| `tf` | `prompt` (Aussage), `answer` (`true`/`false`) |
| `match` | `prompt`, `pairs` (Liste von `[links, rechts]`) |
| `write` | `prompt`, `answer` (Wort zum Eintippen, Buchstaben werden als Kästchen angezeigt), optional `accept` (weitere richtige Schreibweisen). Groß-/Kleinschreibung zählt als richtig, wird aber angemerkt. Pro Runde kommen bis zu 3 Schreibfragen vor. |

Jede Frage hat `id`, `section` und `explain` (wird nach der Antwort gezeigt).

## Fortschritt

- Eine Frage ist gemeistert, wenn sie zweimal hintereinander beim ersten Versuch richtig beantwortet wurde.
- Pro Abschnitt gibt es 4 Sticker (ab 25/50/75/100 %), bei 100 % eine Urkunde zum Drucken.
- Sterne: 2 bei richtiger Antwort im ersten Versuch, 1 bei richtiger Wiederholung.
- Der Spielstand liegt im Browser (localStorage) und wird über Firebase unter dem Familien-Code abgeglichen.

## Lokal starten

```
python3 -m http.server 8000
```

Dann http://localhost:8000 öffnen.
