# Layouts in Bauablauf-Studio

Ein Layout ist nur eine Schicht zum Navigieren. Jede Funktion steckt im Kern (`kern.js`) und
in den Komponenten (`komponenten/`). Ein Layout legt nur fest, **wo** etwas sitzt und **wie** man
dorthin kommt. Deshalb hat jedes Layout dieselben Funktionen, und ein Test sichert das.

**Begriffe** (nach LV-Studio 0058): Bauablauf-Studio ist ein Workflow der Phase *Bau*. Sein
**Fahrplan** führt durch die **Stationen** *Modell · Bauabschnitte · Terminplan · Takt · Mengen ·
Kosten · Filme*. Eine Station besteht aus **Bausteinen**. *Stapel* und *Reiter* sind nur Namen von
Layouts. Im Dateiformat heißen sie ebenso: `fahrplan` und `fahrplan.stationen` (bis 06.11.2026
`navigation` und `seiten`; die alten Schlüssel werden weiter gelesen, siehe unten). Im übrigen Code heißt eine Station noch oft `seite`
(`SEITEN`, der Platz `seite`, `springe.seite`).

**Glossar**, gemeinsam mit LV-Studio (gleiche Wörter, kein gemeinsamer Code):

| Wort | Bedeutung |
|---|---|
| Phase | Teil einer Leistungsphase: LV-Erstellung, Vergabe, Bau, projektweit |
| Workflow | ein Ablauf aus Bausteinen mit **Fahrplan** |
| Station | ein Halt im Fahrplan, also das, was man auf einmal sieht |
| Baustein | ein Teil einer Station; weiß nicht, wo er sitzt |
| Gruppe | ein beweglicher Teil eines Bausteins (z. B. eine Leiste) |
| Rahmen | die Aufteilung eines Layouts in Bereiche, mit ihrem Aussehen |
| Bereich / Blatt | ein Platz im Rahmen; Bausteine nur in Blättern |
| Belegung | welche Bausteine in welchem Bereich sitzen (die Layout-Datei) |
| Gestaltung | Palette, Form, Farbe, Schrift, Größe, Maße eines Layouts |
| Layout | Rahmen + Belegung + Gestaltung; Stapel, Reiter … sind Layout-Namen |

```
layout-beschreibungen.js   Rahmen, die eingebauten Layouts als Belegungen (bauablauf-layout/1),
                           Stationen, Bausteine und Funktionen; zusammensetzen() mit Auffangen (ohne DOM)
bausteine.js               was ein Baustein auf den Bildschirm bringt (mit DOM)
layouts.js                 der Baumeister; eigene Layouts im Browser; Auswahlfenster
gestalter.js               der Layout-Gestalter (Seitenleiste mit Live-Vorschau)
tipps.js                   der Tipp-Katalog je Station und Baustein, Abdeckung, Regeln (ohne DOM)
hilfen.js                  Tipps auf dem Bildschirm, Anleitung, Einstellungen
beispiele/                 eine Layout-Datei als Beispiel (Bauleitung)
studio.html                das CSS je Rahmen (Klassen <kürzel>-<bereich>)
tests/layouts.test.mjs     Rahmen, Belegungen, Auffangen, Lesen und Schreiben, Vollständigkeit
tests/tipps.test.mjs       jede Station und jeder Baustein hat einen Tipp, DE und EN
```

## Die Layouts

| Layout | Für | Aufbau |
|---|---|---|
| **Stapel** (`st`) | Alltag | nach LV-Studios Stapel: ruhiges Blatt, Schritt-Schalter oben, Kennzahlen und Stand unten |
| **Reiter** (`rt`) | Alltag | nach LV-Studios Reiter: nummerierte Papierreiter im grauen Rahmen, unten das große Wort der Station |
| **4D-Planungstisch** (`ti`) | Planen | 3D und Terminplan (oder Takt, Mengen, Kosten) nebeneinander, Werkzeuge rechts, Stand und Gewerke-Zeitleiste unten links |
| **4D-Präsentation** (`pr`) | Besprechungen | großes 3D mit großem Datum, den Gewerken bei der Arbeit und der Legende; Ansichten, Farbe und Schalter als Knöpfe; die Schublade *Werkzeuge* zeigt alle übrigen Stationen |
| **Schlicht (Test)** (`sl`) | Beweis | nur eine Belegung und ein paar Zeilen CSS; nicht im Auswahlfenster, nur über `#layout=schlicht` |
| **eigene** (`eigen-…`) | nach Wunsch | aus dem Gestalter oder einer Datei `*.bauablauf-layout.json`, auf einem der Rahmen oder einem **eigenen Raster** (`ra`) |

Jedes Layout gibt es hell und dunkel. Die Wahl bleibt gespeichert und lässt sich unter „Layout“ ändern.

Deep-Link: `#layout=reiter&thema=dunkel&schritt=terminplan&t=0.5&sprache=en&farbe=sollist`.
`schritt` gilt in jedem Layout, dessen Fahrplan die Station kennt. Liegt die Station in einem
verborgenen Bereich (Schublade der Präsentation), wird er geöffnet. `#gestalten=1` öffnet dazu den
Gestalter, `#wahl=1` das Auswahlfenster, `#technisch=1` die technischen Namen (auch **Alt+T**).

## Rahmen und Belegung

Ein **Rahmen** (`RAHMEN`) legt die Bereiche fest: Namen, Verschachtelung, HTML-Tag und damit das
CSS in `studio.html`. Bausteine kommen nur in die **Blätter**, also Bereiche ohne Unterbereiche.
Jeder Rahmen nennt drei Vorgaben: wohin Fahrplan und Station kommen, wenn eine Belegung sie
nicht setzt, und wohin Aufgefangenes kommt (`weitere`).

| Rahmen | Blätter |
|---|---|
| `stapel` | links · mitte · rechts (Kopf) · flaeche · fuss |
| `reiter` | links · rechts (Kopf) · reiter · flaeche · wort (Blatt) |
| `tisch` | links · rechts (Kopf) · 3d · plan · menue · faecher (Werkzeuge) · zeit |
| `praesentation` | buehne · titel · ansichten · unten · ecke · schublade-kopf · schublade-seite (Schublade, verborgen) |
| `schlicht` | kopf · seiten · flaeche · fuss |
| `raster` | aus der Belegung: die Namen in `raster.bereiche` (Vorlage: kopf · haupt · rand · fuss) |

**Eigenes Raster:** Beim Rahmen `raster` bringt die Belegung ihr Raster mit, so wie CSS
`grid-template-areas`:

```json
"raster": { "spalten": "1fr 340px", "zeilen": "auto 1fr 170px", "bereiche": ["kopf kopf", "haupt rand", "fuss rand"] }
```

Jede Zeile nennt die Bereiche ihrer Zellen. Ein Name, der mehrere Zellen füllt, muss ein Rechteck
bilden; `.` lässt eine Zelle leer. Namen sind klein (`a–z`, `0–9`, `-`). Ist das Raster ungültig, gilt
die Vorlage, und es gibt einen Hinweis. Die Vorgaben ergeben sich aus den Namen: Die Station kommt
nach `haupt`/`flaeche`/`seite`/`inhalt`, sonst in den größten Bereich. Der Fahrplan kommt in den
ersten Bereich, Aufgefangenes nach `rand`/`werkzeuge`/`seitenleiste`/`fuss`. Ein Bereich mit einer
Komponente füllt seine Zelle, einer mit Kästen oder Klappen fließt untereinander, alle anderen
reihen ihre Bausteine nebeneinander.

Eine **Belegung** sagt, welche Bausteine in welchem Blatt sitzen. Die eingebauten Layouts sind
selbst Belegungen (`EINGEBAUT`), im selben Format wie eine Datei.

## Das Format `bauablauf-layout/1`

```json
{
  "format": "bauablauf-layout/1",
  "name": "Bauleitung",
  "rahmen": "tisch",
  "fahrplan": { "stationen": ["terminplan", "takt", "kosten", "mengen"], "stil": "pillen", "text": "ti", "kennzahl": true },
  "bereiche": {
    "links": [{ "b": "marke", "text": "Bauleitung" }, "projektname", "stand", "tp-sollist"],
    "menue": ["menue", "tp-austausch"],
    "3d": ["ansicht"],
    "plan": ["seite"]
  }
}
```

Das vollständige Beispiel steht in `beispiele/bauleitung.bauablauf-layout.json`.

- `gestaltung` (frei): `palette` (`hellgrau` · `papier` · `dunkelgrau`), `form` (`rund` · `eckig`),
  `akzent` (`#rrggbb`), `schrift` (`system` · `calibri` · `serif` · `mono`), `groesse` (12–18 px),
  `masse` (siehe unten). Was fehlt, ist „wie der Rahmen“. Eine **Palette** (Werte aus LV-Studios
  Reiter) setzt alle Grundfarben und bestimmt hell oder dunkel; die Wahl „Hell oder dunkel?“ gilt
  dann nicht. Eine Akzentfarbe geht der Palette vor. **Eckig** nimmt alle runden Ecken weg (nicht in
  der Gestalter-Leiste).
- `raster`: nur beim Rahmen `raster`, siehe oben.
- `fahrplan`: der Fahrplan, `fahrplan.stationen` seine Stationen in ihrer Reihenfolge. `fahrplan.stil`: `punkte` · `nummern` · `pillen` · `liste`. `text`: Präfix der Stationsnamen,
  `ti` („Terminplan“) oder `schritt` („terminplan“). `kennzahl`: Kennzahl je Station zeigen.
- Ein Eintrag in einem Bereich ist eine Baustein-Id oder `{ "b": id, … Optionen }`.
- **Lesen ist nachsichtig:** Unbekannte Rahmen werden zu `stapel`. Unbekannte Bausteine, Stationen und
  Bereiche werden übersprungen, und eine Komponente, die doppelt vorkommt, gilt nur einmal. Der
  Gestalter und das Auswahlfenster nennen die Zahl der übersprungenen Angaben. Eine Datei aus einer
  neueren Version bleibt so lesbar.
- **Alte Schlüssel** (bis 06.11.2026) werden weiter gelesen, in Dateien und in gespeicherten eigenen
  Layouts: `navigation` gilt als `fahrplan`, `navigation.seiten` als `fahrplan.stationen`, der Platz
  `navigation` in `bereiche` als `fahrplan`. Stehen alter und neuer Schlüssel beide da, gilt der neue.
  Geschrieben werden nur die neuen. Der Bereich `seiten` im Rahmen `schlicht` ist davon nicht betroffen.
- **Auffangen:** Was eine Belegung nicht erreicht, ergänzt `zusammensetzen()`. Kleine Bausteine
  (Menü, Anleitung …) kommen in das Blatt `weitere` des Rahmens. Komponenten (Terminplan, Kosten …)
  kommen auf eine zusätzliche Station **„Weitere“** des Fahrplans. Eine leere Belegung ergibt damit
  ein vollständiges, wenn auch unschönes Layout.

**Maße** (`gestaltung.masse`), als CSS-Variablen auf `<html>`:

| Id | Wirkt auf | Vorgabe | Rahmen |
|---|---|---|---|
| `seite-breite` | Seitenspalte einer Station | 340 px | alle |
| `seite-breit` | Seitenspalte der Station Mengen | 38 % | alle |
| `modell-zeit` | Zeitleiste der Station Modell | 240 px | alle |
| `ti-3d`, `ti-werkzeuge`, `ti-zeit` | 3D-Breite, Werkzeugspalte, Zeitleiste | 38 %, 300 px, 170 px | tisch |
| `pr-unten`, `pr-schublade` | Zeitleiste, Schublade | 150 px, 72 vw | praesentation |
| `rt-wort` | das große Wort | 3,2 rem | reiter |

Eigene Layouts liegen im Browser (`bauablauf-studio:eigene-layouts`) und als Datei, nicht in der
Projektdatei: Ein Layout ist die Vorliebe einer Person, das Projekt gehört allen.

## Die gemeinsame Gestaltung `studio-gestaltung/1`

Eine kleine Datei, die Bauablauf-Studio und LV-Studio beide lesen sollen: So stellt ein Büro sein
Aussehen einmal ein. Sie enthält nur, was beide Apps kennen, keine Maße (die hängen am Rahmen):

```json
{ "format": "studio-gestaltung/1", "name": "Büro", "palette": "papier", "form": "eckig",
  "akzent": "#7a3b22", "schrift": "system", "groesse": 14 }
```

- **Als Hausgestaltung:** *Layout-Datei öffnen …* im Auswahlfenster erkennt eine solche Datei. Sie
  gilt dann für **alle** Layouts (im Browser, `bauablauf-studio:gestaltung`); was ein Layout selbst
  gestaltet, geht vor. Das Auswahlfenster zeigt sie, „entfernen“ nimmt sie zurück.
- **Im Gestalter:** *Gestaltung laden …* übernimmt sie in das Layout (die Maße bleiben),
  *Gestaltung als Datei …* schreibt die Gestaltung des Layouts als `<Name>.studio-gestaltung.json`.
- **Lesen ist nachsichtig:** Unbekanntes wird übersprungen. LV-Studios Schriften (`tight`, `inter`,
  `helv`) werden zu `system`, weil Inter hier nicht mitgeliefert wird.

## Bausteine

Die großen Komponenten gibt es nur einmal (`einmal: true`). Sie werden beim ersten Bau montiert
und wandern zwischen den Orten. Das gilt auch für die 3D-Ansicht, denn es gibt nur einen
WebGL-Zusammenhang.

| Baustein | Inhalt |
|---|---|
| `ansicht` | 3D mit Soll-Ist-Rückmeldung; enthält die Gruppen `3d-…` |
| `terminplan` | Tabelle und Gantt mit Gliederung, Filter, Zoom; enthält die Gruppen `tp-…` |
| `mengen`, `kosten` | Mengenermittlung; Kosten (5D) |
| `takt` | Linienplan und Auslastung |
| `regeln`, `konflikte` | Gewerkefolge; Konfliktliste |
| `zeitleiste` | Gewerke-Zeitleiste, ein Klick setzt den Stichtag |
| `abschnitte`, `kolonnen`, `leistung`, `kalender` | Bauabschnitte, Kolonnen, Leistungswerte, Arbeitskalender |
| `szenarien`, `filme` | Szenarien mit Vergleich und Variieren; Filme |

**Gruppen** sind Teile der Leisten von 3D-Ansicht und Terminplan. Solange ein Layout sie nicht
woanders hinsetzt, sitzen sie in ihrer Komponente. Setzt es sie woanders hin, wandern sie dorthin
und bleiben mit ihrer Komponente verdrahtet.

| Gruppe | Inhalt |
|---|---|
| `3d-legende`, `3d-ansichtwahl`, `3d-farbe`, `3d-schalter`, `3d-zeitregler` | Legende; Ansicht wählen; Farbe (auch Soll/Ist); Wände wachsen und Schnittlinien; Abspielen, Regler, Datum |
| `tp-sollist` | Statusdatum, Basisplan |
| `tp-spalten` | Spaltensatz, *Spalten …*, *Gemeinsam ändern …* |
| `tp-austausch` | *Ist-Daten importieren …*, CSV, *Drucken …*, MS Project, Import, *Frühester Beginn …* |
| `tp-bearbeiten` | Rückgängig, Wiederholen |

Die Präsentation blendet die 3D-Leisten aus (`optionen.ansicht` des Rahmens) und setzt Legende,
Farbe und Schalter an eigene Orte.

Kleine Bausteine entstehen an jedem Ort neu:

| Baustein | Inhalt | Optionen |
|---|---|---|
| `kennzahlen` | Bauzeit, Wochen, Abschnitte, Vorgänge, kritisch, Soll-Ist | `kompakt` |
| `stand` | Datum am Stichtag und die Gewerke bei der Arbeit (`kern.gewerkeBei`) | `gross` |
| `menue` | Projekt speichern / öffnen, DE · EN | |
| `anleitung`, `layoutWechsel` | Hilfe; zurück zur Layout-Wahl | `text` (Textschlüssel), `stil: "symbol"` (☰) |
| `ansichtKnoepfe`, `abspielen` | 3D-Ansichten als Knöpfe; Abspielen | |
| `marke`, `projektname`, `seitenname` | Schriftzug, Projektname, Name der gezeigten Station | `text`; `form: "kurz" \| "klein"`, `nach` |
| `springe`, `umschalter` | Knopf zu einer Station; Knopf, der einen verborgenen Bereich zeigt | `seite`, `text`; `ziel`, `text`, `titel` |

Dazu die zwei Plätze `fahrplan` (der Fahrplan) und `seite` (dort erscheint die gewählte
Station). Jeder Eintrag kann `klasse` tragen (zusätzliche CSS-Klasse). Komponenten mit Titel lassen
sich einpacken: `als: "kasten"` (Überschrift), `"fach"` (aufklappbar im Blatt), `"klappe"`
(aufklappbar in einer Werkzeugspalte), dazu `offen: true`.

## Stationen

Was eine Station zeigt, steht einmal in `SEITEN` und gilt für alle Layouts:
*modell · abschnitte · terminplan · takt · mengen · kosten · filme*, dazu beim Auffangen
*weitere*. Eine Station hat `haupt` und oft `seite` (zweispaltig, Raster `raster-seite`). Mit
`ansicht3d` schaltet sie die 3D-Ansicht um (filme → Collage) und beim Verlassen zurück.

**Regel:** Steckt ein Layout einen Baustein fest in einen Bereich, fehlt er auf den Stationen. Im
Planungstisch steht die 3D-Ansicht fest links, also zeigt die Station *mengen* dort nur die Mengen.
Bleibt eine Station einspaltig, stehen ihre Bausteine untereinander (`raster-liste`).

Die Kennzahl je Station („29 Wo.“, „58 Vorg.“ …) kommt aus `kern.schrittKennzahlen()`.

## Der Gestalter

Im Auswahlfenster: ein Layout wählen, dann **Gestalten …**. Ein eingebautes Layout wird dabei als
eigenes kopiert („… (eigen)“). Die Seitenleiste zeigt:

- **Technische Namen** (oben, auch Alt+T): zeigt neben jedem Bereich, jeder Station und jedem
  Baustein den Namen, wie er in der Datei steht, und legt Schilder über das Layout dahinter
  (Bereiche gestrichelt, Bausteine gepunktet). Die Wahl bleibt im Browser.
- Name und **Rahmen**, darunter „Eigenes Raster“. Ein Wechsel des Rahmens setzt die Belegung auf
  die des Rahmens zurück; Farbe, Schrift, Größe und die allgemeinen Maße bleiben.
- beim eigenen Raster: **Spalten**, **Zeilen** und **Bereiche** (eine Zeile je Rasterzeile). Ein
  Fehler wird genannt. Bausteine eines Bereichs, der wegfällt, wandern nach „Weitere“.
- eine **Statuszeile**: „✓ erreicht alle Funktionen“ oder welche Bausteine unter „Weitere“
  aufgefangen wurden;
- den **Fahrplan**: Stil, Namen der Stationen, Kennzahl, Stationen an/aus und ihre Reihenfolge;
- die **Gestaltung**: Palette, Form, Akzentfarbe, Schrift, Schriftgröße und die Maße des Rahmens
  als Regler (↺ = wie der Rahmen); dazu *Gestaltung laden …* und *Gestaltung als Datei …*
  (`studio-gestaltung/1`, siehe oben);
- je **Bereich** die Bausteine: ↑ ↓, „→“ in einen anderen Bereich, × entfernen, Hülle
  (Kasten/Fach/Klappe), „+ Baustein hinzufügen …“. Eine Komponente oder Gruppe, die schon sitzt,
  wird nicht noch einmal angeboten.

Jede Änderung baut das Layout dahinter sofort neu. Die Komponenten bleiben dabei montiert, der
Stichtag und die gezeigte Station bleiben. **Speichern** legt das Layout im Browser ab, **Als Datei …**
lädt `<Name>.bauablauf-layout.json` herunter. **Layout-Datei öffnen …** im Auswahlfenster liest
eine solche Datei ein (oder eine Gestaltung, siehe oben); eigene Layouts lassen sich dort mit × löschen.

## Tipps und Einstellungen

Tipps hängen an **Station** und **Baustein**, nicht am Layout (Anker `station:<id>`, `baustein:<id>`,
wie in LV-Studio). Darum hat jedes Layout, auch ein eigenes, alle Tipps.

- **Beim Zeigen** (nach 500 ms, auch mit der Tastatur; `Esc` schließt): auf einem Knopf des
  Fahrplans, der Überschrift eines Kastens, Fachs oder einer Klappe, einer Leisten-Gruppe oder einem
  kleinen Baustein. Große Flächen wie die Tabelle des Terminplans haben keinen, damit nichts stört.
- **Beim ersten Besuch** einer Station ein kleines Fenster unten rechts, einmal, nicht modal, nie im
  Gestalter. × oder die Station verlassen gilt als gesehen. „mehr …“ öffnet die Anleitung am
  passenden Abschnitt, „Keine Tipps mehr“ schaltet alle Tipps aus.
- **Einstellungen** stehen im Menü jedes Layouts (Baustein `menue`, Funktion `einstellungen`):
  Tipps zeigen an/aus, alle Tipps wieder zeigen, technische Namen. Gemerkt im Browser
  (`bauablauf-studio:tipps`).
- Die **Anleitung** bleibt, wie sie ist; am Ende stehen alle Tipps.
- **Texte** in `texte.js`: `tipp.station.<id>.kurz` (höchstens 80 Zeichen) und `.lang` (2–4 Sätze),
  `tipp.baustein.<id>.kurz`. Ohne Tipp sind nur `marke`, `projektname` und `seitenname`
  (`OHNE_TIPP` in `tipps.js`). Ein neuer Baustein oder eine neue Station ohne Text lässt
  `tests/tipps.test.mjs` scheitern.

## Ein eigenes Layout ohne Gestalter

1. Eine Datei im Format oben schreiben, etwa als Kopie von `beispiele/bauleitung.bauablauf-layout.json`.
2. Im Auswahlfenster *Layout-Datei öffnen …*.

Ein neues eingebautes Layout:

1. Belegung in `EINGEBAUT` von `layout-beschreibungen.js` eintragen; einen neuen Rahmen nur, wenn
   keiner der fünf passt (`RAHMEN`, dazu CSS in `studio.html`).
2. Name und Text in `texte.js` (`layout.<id>.name`, `layout.<id>.text`, Deutsch und Englisch). Eine
   Skizze in `MINIATUR` (`layouts.js`) macht die Karte im Auswahlfenster schöner.
3. `node --test tests/*.test.mjs`: Ein eingebautes Layout muss ohne Auffangen vollständig sein.
4. Bauen: `blender -b --python scripts/app_bauen.py -- MODELL.ifc AUS.html`.
5. Im Browser prüfen (einmal vorher `npm i --no-save playwright-core`; nimmt das installierte
   Chrome oder Edge):
   - `node scripts/browser_pruefen.mjs AUS.html` klickt alle Layouts durch (Stationen, Schublade,
     Farbe Soll/Ist, Abspielen, Deep-Links, Sprache, eigenes Layout aus der Beispiel-Datei,
     Gestalter) und meldet Konsolenfehler. Es läuft mit jedem Modell, die erwarteten Zahlen kommen
     aus dem Kern. Exit-Code 1 bei einem Fehler; `scripts/alles.ps1` ruft es nach jedem Bauen auf,
     wenn playwright-core installiert ist.
   - `node scripts/browser_bilder.mjs AUS.html [Ordner] [Layouts …]` macht Bildschirmfotos jeder
     Station, hell und dunkel, nach `pruefung/bilder`. Für einen Vergleich vorher/nachher den
     alten Commit bauen und in einen zweiten Ordner fotografieren. Die Bilder kommen nicht ins Git.

Die Komponenten kennen einander nicht. Wird im Terminplan etwas gewählt, sagt der Terminplan es
dem Kern, und 3D-Ansicht und Mengen folgen von selbst.
