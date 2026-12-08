# Das Layout von Bauablauf-Studio

Bauablauf-Studio hat ein Layout, **Standard**, nach dem LV-Studio-Designsystem, und einen
**Präsentationsmodus**. Das Layout ist nur eine Schicht zum Navigieren: jede Funktion steckt im Kern
(`kern.js`) und in den Komponenten (`komponenten/`). Das Layout legt fest, **wo** etwas sitzt und
**wie** man dorthin kommt; ein Test sichert, dass jede Funktion erreichbar ist.

## Aufbau

```
┌ Kopfleiste (dunkel, 26 px): ☰ · Name · Stationen als Reiter ───── ↶ ↷ Speichern Präsentation ☾ ⛶ ┐
│L│ Fenster links │ Station: Hauptfenster(e) mit Kopf 22 px │ Fenster rechts      │R│
│e│ Gliederung    │ (Werkzeuge der Komponente, rechts ⛶)    │ Eigenschaften       │e│
│i│ Szenarien     │                                          │ Hinweise            │i│
│s│ Ablage        │                                          │ Kästen der Station  │s│
│t│               │                                          │                     │t│
└ Statusleiste (dunkel, 20 px): Projekt · Stichtag · Gewerke ─────────────── Kennzahlen ┘
```

- **Kopfleiste:** ☰ (Projekt öffnen, speichern unter, Zwischenstand speichern, Sprache, Einstellungen, Anleitung, Über), der
  Name, die **Stationen** *Modell · Bauabschnitte · Terminplan · Takt · Mengen · Kosten · Filme* als
  Reiter mit Kennzahl; rechts ↶ ↷ (gesperrt, wenn nichts da ist), Speichern, Präsentation,
  Hell/Dunkel (gemerkt), Vollbild ↔ Verkleinern. Strg+Z/Y/S gelten überall (`tastenkuerzel()` in
  `layouts.js`, in Eingabefeldern gehören Strg+Z/Y dem Feld).
- **Leisten** (44 px, das oberste Symbol klappt auf 156 px aus): links Modell-Gliederung, Szenarien,
  Ablage, unten das Logo (ein eigenes aus den Einstellungen, sonst der Platzhalter); rechts
  Eigenschaften, Hinweise, Anleitung, Einstellungen. ☰ und Vollbild stehen fest in Ecken von der
  Breite der eingeklappten Leiste, auf der Achse der Leisten-Symbole; ausgeklappt behalten die
  Symbole diese Achse (rechts steht der Name links vom Symbol). Wo Fenster aneinanderstoßen, lässt
  sich die **Fuge** ziehen (`fugen.js`). Ein
  Symbol öffnet sein **Fenster** oben in seiner Spalte und ist markiert, solange es offen ist. Ohne
  Sperre ersetzt das neue Fenster das offene derselben Spalte; mit Sperre (Schloss im Kopf) stapelt
  es sich darunter.
- **Station:** das Hauptfenster in der Mitte (Kopf 22 px mit den Werkzeugen der Komponente; nur auf
  der Station Filme rechts Vollbild: die Spalten treten zurück), die **Kästen** der Station in der
  rechten Spalte unter den Fenstern, jeder zum Auf- und Zuklappen (der erste ist offen).
- **Statusleiste:** links Projekt, Stichtag, Gewerke bei der Arbeit; rechts die Kennzahlen.
- **Präsentationsmodus:** Knopf in der Kopfleiste, `Esc` (oder × in der Ecke) zurück zu Standard auf
  dieselbe Station. Die 3D-Ansicht als Bühne ohne eigene Leisten; großes Datum mit den Gewerken,
  Legende, Ansichten als Knöpfe, Farbe, Schalter, Abspielen, die Gewerke-Zeitleiste.

| Wort | Bedeutung |
|---|---|
| Station | ein Reiter der Kopfleiste, also das, was man auf einmal sieht |
| Baustein | ein Teil einer Station oder des Rahmens; weiß nicht, wo er sitzt |
| Gruppe | ein beweglicher Teil eines Bausteins (z. B. die Farbe der 3D-Ansicht) |
| Rahmen | die Aufteilung in Bereiche (`RAHMEN`, CSS-Klassen `sd-<bereich>`, im Präsentationsmodus `pm-<bereich>`) |
| Bereich / Blatt | ein Platz im Rahmen; Bausteine nur in Blättern; ein Blatt mit `fenster` ist ein Fenster einer Leiste |
| Belegung | welche Bausteine in welchem Bereich sitzen (`STANDARD`, `PRAESENTATION`) |
| Token | eine CSS-Variable mit dem Namen aus `tokens.json` von LV-Studio |

```
layout-beschreibungen.js   Rahmen, Belegungen STANDARD und PRAESENTATION, Stationen (SEITEN), Bausteine,
                           Funktionen (FUNKTIONEN, BUEHNE); zusammensetzen() mit Auffangen (ohne DOM)
bausteine.js               was ein Baustein auf den Bildschirm bringt (mit DOM)
symbole.js                 eigene Linien-Symbole (16 px, currentColor) und das Logo
layouts.js                 der Baumeister: Stationen, Fenster der Leisten, Vollbild des Hauptfensters,
                           Standard ↔ Präsentationsmodus, Tastenkürzel
tipps.js                   der Tipp-Katalog je Station und Baustein, Abdeckung, Regeln (ohne DOM)
hilfen.js                  Tipps auf dem Bildschirm, Anleitung (mit Tipps an/aus), das gemerkte eigene Logo
fugen.js                   verschiebbare Fugen zwischen Fenstern (setzen eine CSS-Variable, im Browser gemerkt)
studio.html                die Tokens (hell, dunkel) und das CSS
tests/layouts.test.mjs     Rahmen, Belegungen, Auffangen, Vollständigkeit (FUNKTIONEN, BUEHNE)
tests/tipps.test.mjs       jede Station und jeder Baustein hat einen Tipp, DE und EN
```

## Belegung

```js
export const STANDARD = { rahmen: "standard",
  stationen: { liste: ["modell", "abschnitte", …], kennzahl: true },
  bereiche: { links: ["menue", …], reiter: ["stationen"], rechts: ["verlauf", "speichern", …],
    flaeche: ["seite"], eigenschaften: ["eigenschaften"], kaesten: ["kaesten"], leiste: [...], … } };
```

Ein Eintrag in einem Bereich ist `"id"` oder `{ b: "id", als, offen, klasse, … }` (`als`: `kasten`
oder `fach`). Drei Plätze sind besonders: `stationen` (die Reiter), `seite` (dort erscheint das
Hauptfenster der Station) und `kaesten` (ihre Kästen, rechte Spalte). Ein Baustein, der fest in einem
Bereich sitzt (etwa die Konflikte im Fenster Hinweise), fehlt auf den Stationen.

**Auffangen.** `zusammensetzen()` prüft, ob jede Funktion aus `FUNKTIONEN` erreichbar ist. Was fehlt,
kommt in die Leiste (kleine Bausteine) oder auf eine Station **Weitere** (Komponenten). Standard
selbst fängt nichts auf; der Test hält das fest. Der Präsentationsmodus fängt nicht auf
(`auffangen: false`): er muss `BUEHNE` erreichen, alles andere ist mit `Esc` in Standard.

## Gestaltung

Farben, Schrift, Maße, Ecken und Schatten stehen nur als CSS-Variablen oben in `studio.html`, mit
den Namen aus LV-Studios `tokens.json` (`--frame`, `--app-bg`, `--panel`, `--panel-head`, `--field`,
`--field-ro`, `--line`, `--line-soft`, `--ink`, `--accent` …), hell und dunkel (`data-theme="dunkel"`).
Dazu eigene Werte von Bauablauf-Studio (`--viewer`, `--balken`, `--ist-*`, `--s1` … `--s6`). Das CSS
der Komponenten und ihre Zeichenflächen nutzen nur diese Variablen; ein Skin setzt sie und dazu Formen (Ecken, Linien, Schatten), nie Größen.
Die Schrift Inter (OFL) ist in die gebaute Seite eingebettet (`scripts/app_bauen.py`).
