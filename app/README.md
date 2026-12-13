# Bauablauf-Studio: architecture

Bauablauf-Studio is built in three layers. Every function of the app sits in the core,
so the layout is only a navigation layer: a description (areas → building blocks) plus CSS.
There is one layout, Standard, after the LV-Studio design system, and a presentation mode; both
are documented in German in [`LAYOUTS.md`](LAYOUTS.md).

```
gewerke.js       the work steps and trades: name, group, predecessors, trade colour, output rates of the
                 17 trades. Generated from bauablauf/gewerke.py by scripts/gewerke_js.py, never edited by hand
taktmatrix.js    the takt plan without a DOM: takt areas in the line-of-balance chart's order, per area and
                 week the tasks at work with their share of the week
linientreffer.js whether a click hits a cut line in the drawing view: px from the pointer to each drawn
                 stroke; a stroke with one end behind the eye is cut at the near plane and still hit
gewerkfarben.js  the one place for the colour of a work step: the project's own colour, else the one of
                 gewerke.js, else a fallback colour no other trade of the plan has (plan.farben)
engine.js        scheduling: model analysis → work packages (by trade, or with the analysis' catalogue by work
                 step × Vergabeeinheit or by cost group), or an own schedule's tasks (the model's IfcWorkSchedule)
                 → critical path (EA/AA/EE/AE, lag in
                 working or calendar days, "Anfang nicht früher als", total float), actuals and
                 status date (reschedule uncompleted work), variances, trade sequence as rules,
                 conflict check, crew load, working calendar, output rates, MS Project XML out
                 and in (with calendar, actuals, status date)
texte.js         all user-facing texts, German and English
tabelle.js       the table like a spreadsheet: column definitions, column sets, TSV/CSV, reading
                 numbers and dates as typed
kosten.js        costs (5D): cost lines, price sources, planned/earned value, actual costs,
                 cash flow per week, progress report, the export tables (bauablauf-kosten/1)
formate/         the files the app reads and writes, one module per format: text in, clean data
                 out, no core and no plan (see "Files Bauablauf-Studio reads and writes")
  lvstudio.js    LV-Studio's lvstudio-lv/1 and lvstudio-fruehester-beginn/1
  ist-csv.js     actuals from a list (CSV, pasted from Excel)
  preise-csv.js  the price table (CSV), written and read back
  istkosten-csv.js  actual costs (CSV, pasted from Excel)
planweg.js       the one way from a project to the plan; the project file (read and written)
kern.js          the core: scenario state, commands, undo/redo, actuals, baselines, own columns,
                 cells and paste, costs, rules, selection, cut-off date, scenarios and their
                 variation, output rates, calendar, project file, language — no user interface
komponenten/     the parts the layout places. Each is montiere…(element, kern) and talks only to the core
  ansicht3d.js   3D: views (whole, cutaway, storey plans, collage), colours, growing walls,
                 drawing cut lines, picking, films (browser + Blender render job)
  terminplan.js  schedule like MS Project: outline table with the core's columns (dialog, sets,
                 widths, sort, cell ranges, Ctrl+C/V/D, bulk edit, CSV), Gantt with critical path,
                 baseline, status date, Soll/Ist bars; actuals import with preview; XML
  kostenansicht.js  costs: key figures, S-curve, eight tables as CSV, price table, LV-Studio
                 prices, actual costs
  takt.js        rules table, takt plan (box matrix, the default) and line-of-balance chart in one window
                 with a switch, crew load, conflict list
  druck.js       print / PDF: SVG pages A4–A1 landscape (registers kern.dienste.druck)
  mengen.js      quantity takeoff: by LV position (IFC cost schedule), trade, cost group,
                 storey, section or IFC class; built-to-date at the cut-off date; CSV export
  panels.js      key figures, construction sections (with the Gliederung), model check, properties
                 of the selection, model outline, files (Ablage), crews, output rates, working
                 calendar, scenarios, films, trade timeline, project file entries, language switch
layout-beschreibungen.js  the frames (Standard, presentation), the layout Standard and the
                 presentation mode as data, stations, building blocks, functions;
                 zusammensetzen() fills in what a description misses
bausteine.js     the building blocks the layout places (components, toolbar groups, small parts:
                 menu, undo/redo, save, light/dark, full screen, bar symbols, settings with skin, own logo and
                 trade colours); the skin is read and set here (skinLesen, skinSetzen)
symbole.js       own line symbols (16 px, currentColor, inline SVG) and the logo
tipps.js         the tip catalogue per station and building block, coverage, first-visit rules (no DOM)
hilfen.js        tips on screen, the guide (Anleitung, with tips on/off), the stored own logo
fugen.js         movable gaps between windows: a gap sets a CSS variable, the browser keeps it
layouts.js       the builder: stations, windows of the bars, full screen of the main window,
                 Standard ↔ presentation mode, the keyboard shortcuts (Ctrl+Z/Y/S) in one place
studio.html      page template: the design tokens (names as in LV-Studio's tokens.json, light and
                 dark), component styles, the skins, third-party notice
vendor/three/    three.js r170 (MIT) with OrbitControls, inlined into the built page
vendor/inter/    the font Inter 4.1 (SIL OFL 1.1, InterVariable.woff2), inlined into the built page
vendor/plex/     IBM Plex Sans Condensed and Mono (SIL OFL 1.1, Latin-1 woff2) for the skin Architekt, inlined
```

`scripts/app_bauen.py` bundles everything into one HTML file per model. Each module becomes a
namespace object, and the model analysis is inlined. Its module list is kept by hand, in
dependency order; the build stops when a module imports a local file that is not in the list or
comes later in it (`python tests/test_app_bauen.py` checks this without Blender). three.js goes into the page's import map
as `data:` URLs, and the fonts Inter and IBM Plex as `@font-face` rules with `data:` URLs, so the file works
offline: there is no `http` script, import or font in it.

Tests (Node, no browser): `node --test tests/*.test.mjs` — calendar and holidays, output rates,
the project file round trip and migration, undo, English messages, actuals and status date in
the critical path, variances, baselines, TSV paste, actuals import (CSV, MSPDI), costs (and
`scripts/tabellen.py` writing byte-identical CSV), rules with calendar days, conflicts, crew
load, variation, print pages, the exchange with LV-Studio (`tests/lvstudio.test.mjs`), and the
layout description: Standard reaches every function, the presentation mode everything the old
presentation had (`tests/layouts.test.mjs`), and every station and building block has a tip in
German and English (`tests/tipps.test.mjs`); the skins stay CSS that changes only how
things look (`tests/skins.test.mjs`).

Browser check of the built app (Chrome via playwright-core, `scripts/browser_pruefen.mjs`, also
in `scripts/alles.ps1`): every station, the top bar and its shortcuts (undo on every station),
the windows of both bars, window heads, the presentation mode, the embedded font, tips, console
errors, the skin switch, and in all four skins every station and the same DOM. Screenshots of every
station light and dark: `scripts/browser_bilder.mjs`.

## The core (`kern.js`)

```js
const kern = erzeugeKern(analyse, { pfade, sprache: "en" });     // sprache optional
const kern = erzeugeKern(analyse, { speichern: false });            // Node, tests: no localStorage
```

**Data**

| Property | Content |
|---|---|
| `kern.plan` | the current schedule |
| `kern.zustand` | the scenario that produced it |
| `kern.auswahl` | selected tasks and elements |
| `kern.zeit` | the cut-off date, in working days |
| `kern.szenarien` | saved scenarios |
| `kern.verlauf` | undo and redo counts |
| `kern.kalender` | the working calendar: `istArbeitstag(iso)`, `frei(iso)`, `zuDatum(start, tag)`, `zuTag(start, iso)` |
| `kern.sprache` | `"de"` or `"en"`; texts with `kern.t(schlüssel, …werte)` |
| `kern.modell` | model identity written into project files: `{ projekt, ifc, elemente }` |
| `kern.basisplaene`, `kern.basisplan` | all baselines; the one compared and drawn (or null) |
| `kern.tabelle` | the table's view: `{ satz, spalten: [ids], breiten: {id: px}, saetze: {name: [ids]} }` |
| `kern.kosten` | the cost evaluation `bauablauf-kosten/1` at the status date (else the cut-off date) |
| `kern.konflikte`, `kern.auslastung` | conflicts of the plan; crews per trade and week |

Each task in `kern.plan.vorgaenge` also carries: `stand` ("offen" · "laufend" · "fertig"),
`istAnfang`, `istEnde`, `restDauer`, `dauerAktuell`, `fortschritt`, `einheit`, `mengeGesamt`,
`mengeIst` (progress by quantity), `basis` (`{ start, ende, dauer }` of the chosen baseline),
`basisStart` / `basisEnde` (the same dates, also in the plan file), `lose` (the Lose of its
elements' positions), `nichtVor` (the constraint that
applies) with `nichtVorLv` (LV-Studio's entry when its date applies) and
`abw` (`{ anfang, ende, dauer, ampel: "plan"|"verspaetet"|"voraus"|"fertig" }`, working days).
`plan.statusdatum`, `plan.basisplan`, `plan.abwEnde` and `plan.verspaetet` sum it up.

**Events**

`kern.on(name, fn)` subscribes to an event; it returns a function that ends the subscription.

| Event | Fires when |
|---|---|
| `plan` | a new schedule was calculated |
| `auswahl` | the selection changed |
| `zeit` | the cut-off date changed |
| `abspielen` | playback started or stopped |
| `fehler` | an error occurred, e.g. a cycle in the predecessors |
| `verlauf` | undo/redo counts changed |
| `szenarien` | the saved scenarios changed |
| `ansichten` | the 3D view's list of views is ready |
| `ansicht` | the 3D view changed (`"gesamt"`, `"collage"` …) |
| `projekt` | a project file was saved or opened (`{ art: "gespeichert" \| "geoeffnet" }`) |
| `sprache` | the language changed (the page is built again) |
| `thema` | light or dark or the skin changed (or a font is ready): components redraw their canvases |
| `datei` | a file was downloaded or a project file opened (`{ name, art }`), for the Ablage |
| `tabelle` | the table's columns, widths or column sets changed |
| `farbe` | the 3D view's colour mode changed (`"sollist"` shows the feedback bar) |

**Commands**

Every command can be undone. A change that breaks the plan, such as a cycle, is taken back
automatically and reported through `fehler`.

- **Construction sections:**
  `setzeAbschnittOption(gebäude, id)`, `setzeSchnitte(gebäude, haupt, quer)`,
  `setzeRaster(gebäude, {x, y})`, `rasterVon(gebäude)`.
- **Slabs by section**: in the sketch an element cast in place and laid flat — catalogue type `beton.decke`,
  `beton.dach`, `beton.bodenplatte`, `beton.fundament` (`TEILBAR` in `engine.js`), without a catalogue an `IfcSlab` or
  `IfcFooting` of „Rohbau Decken" or „Gründung" — that spans a cut is built section by section: `abschnitteVon(el,
  gebäude, option)` intersects its plan bounding box with the cells of its building's sections (the cells of
  `abschnittVon`) → `[{ abschnitt, anteil, bereich: [x0, y0, x1, y1] }]`; a share below 10 % of its plan area
  (`TEIL_MINDESTENS`) goes to the neighbouring share it touches (one sharing a whole edge first, the largest if
  several). The element is in the package of every section it covers, with `menge × anteil` and `tage × anteil`; the
  task carries `anteile: { <id>: { anteil, bereich } }` for its split elements only (a plan where nothing spans a cut
  is as before). The floor/ceiling part is the element's, the same for all its shares, so the walls and columns of a
  section wait for the slab in their own section. Precast panels (`fertigteil.*`) and walls stay whole, filed by their
  centre. `szenario.deckenTeilen: false` gives the plan without splitting (default `true`, no switch in the interface
  yet); an own schedule („aus dem Modell") is never split. **Known limit:** the share is the share of the bounding box
  — exact for rectangular slabs, rough for L- or ring-shaped ones.
  Element → tasks: `vorgangVonElement(id)` (the task of its largest share), `vorgaengeVonElement(id)` → `[{ v, anteil,
  bereich }]` (largest first; `engine.js elementVorgaenge(plan)` for code outside the core). Costs and earned value of
  a split element are spread over its tasks by `anteil`; the 3D view draws one piece per share (the element's
  geometry, clipped to `bereich`), each shown, grown and coloured by its own task. Feedback on a piece is stored as
  `istElemente["<id>|<abschnitt>"]` (`stueckId(id, abschnitt)`) and counts for that piece's task only, weighted by its
  share; feedback on the plain `<id>` is the whole element (every task it is in) and replaces that on its pieces.
- **Takt and scenario settings:** `setzeReihenfolge("geschossweise"|"abschnittsweise")`,
  `setzeKolonnen(gewerk, n)`, `setzeStart(datum)`.
- **Gliederung** (how the work is split into tasks; only with a catalogue in the analysis, `katalog` and `stufen`):
  `kern.gliederung` (`"vergabe"` · `"kg"` · `"gewerk"`), `gliederungen()`, `setzeGliederung(g, kgEbene = 3)` →
  `{ geaendert, warnung }`. `"vergabe"` (the default with a catalogue): a task is section × storey × work step ×
  Vergabeeinheit (key `Abschnitt|Geschoss|Arbeitsschritt|Vergabeeinheit`, the task carries `ve`; `gewerk` is the
  work step), order from `stufen`, rates from the element's catalogue row; a work step done by several
  Vergabeeinheiten has a task and crews for each. `"kg"`: rough, one task per section × storey × cost group (key
  `…|KG 331`, `kgEbene: 2` → `KG 330`; the task carries `kg` and `stufen`), its duration the sum over its elements
  by their rows' rates, its place the earliest work step among its elements. `"gewerk"`: the 17 trades, as without
  a catalogue. Rules and output rates are per work step (`schrittListe()`), crews per trade, work step or cost group
  (`gewerkListe()`). A switch sets the actuals, own changes, baselines and own column values aside per Gliederung
  (`zustand.ablage`) and brings back those of the new one; the first time in a session it warns (event `hinweis`).
  `unsicher()`: elements whose catalogue type (else trade) the analysis is unsure of, grouped by type, for the model
  check.
- **Source of the tasks**: `kern.quelle` (`"skizze"` · `"eigen"`), `terminplaeneImModell()` → `[{ name,
  vorgaenge, elemente }]` (the model's work schedules as the analysis read them, `analyse.terminplaene`; empty without
  one), `terminplanAusModell(i = 0)` (copies schedule i into `zustand.eigen`, sets the start of works to its start,
  takes its work calendar when it works Monday–Friday: no public holidays, its exception times as closures, and
  switches the source; each source keeps its own calendar in `ablage`), `quelleWaehlen("skizze"|"eigen")` → `{ geaendert, warnung }`. With `"eigen"` the plan's tasks
  are the file's: key = the file's task id (Ziegelhof: `BE`, `DE-1OG`, … of `termine.py`), its duration and links;
  summary tasks give the outline (`v.pfad`, the table's outline „wie im Modell") and pass their links on to the tasks
  below them. Trade, Vergabeeinheit, storey and section of a task are the ones most of its elements have; a task without
  elements keeps the trade the file names. The calendar, actuals, status date, baselines, „Anfang nicht früher als",
  costs and MS Project work as with the sketch; no Zusatzvorgänge, and the rules, output rates, crews, Gliederung and
  line-of-balance say they belong to the sketch. Elements in no task: `plan.ohneVorgang` (ids), not planned. A switch
  sets the facts aside as a Gliederung switch does (`zustand.ablage.eigen`), undoable.
- **Trade colours** (the one place for "colour of this step"): `farbeVon(name)` (also a name with the suffix
  „(…)“ of a Vergabeeinheit; a name the plan does not have: a work step's standard colour, its own colour, else the
  neutral grey `OHNE_FARBE`), `gewerkfarben()` → `[{ name, farbe, standard, eigen }]` (every trade the plan colours, in its order, minus the names that
  come only from additional tasks of the sketch such as „Baustelle“; in an own schedule every task counts; a name with an own
  colour is always listed, so it can be changed and reset; `farbe`
  applies, `standard` is what a reset gives now), `eigeneGewerkfarben` (how many are stored, shown or not),
  `setzeGewerkfarbe(name, "#rrggbb" | null)` (`null` or the standard colour = back to it), `gewerkfarbenZuruecksetzen()`;
  each change one undo step. Kept in `zustand.gewerkfarben` (an optional field: a file without it opens as before),
  saved in the project file, kept when a scenario is loaded (a fact).
- **Output rates** (per crew and working day): `setzeLeistung(gewerk, einheit, wert)` (`null` =
  default), `leistungZuruecksetzen(gewerk?)`, `leistungVon(gewerk, einheit)` →
  `{ wert, vorgabe, geaendert }`, `einheitenVon(gewerk)`.
- **Working calendar:** `setzeBundesland("BE"|…|"")` (`""` = Mon–Fri without holidays),
  `schliesszeitHinzufuegen({ von, bis, name })`, `schliesszeitEntfernen(i)`;
  `istArbeitstag(iso)`, `freiGrund(iso)`, `isoBei(tag)`, `tagBei(iso)`.
- **Single tasks:** `aendereVorgang(schlüssel, { dauer, vor: [{von, typ, abstand}], nichtVor, fortschritt })`,
  `vorgangZuruecksetzen(schlüssel)`, `alleAenderungenZuruecksetzen()`.
  A field set to `null` removes that change. `fruehesterBeginnImportieren(json, datei)`
  (lvstudio-fruehester-beginn/1: per Los "Anfang nicht früher als"), `fruehesterBeginnEntfernen()`.
- **Tasks without building elements (Zusatzvorgänge):** `zusatz()` → `[{ id, name, gewerk, dauer, anker,
  oz, aus, schluessel, imPlan }]`, `setzeZusatz(id, { name, gewerk, dauer, anker, oz, aus } | null)` (a new id
  adds one, `null` removes it), `zusatzZuruecksetzen()`. Default (`ZUSATZ_STANDARD` in `engine.js`):
  Baustelleneinrichtung (at the start), Gerüst aufbauen (storey by storey with the Rohbau, `mit:Rohbau Wände und
  Stützen`: from the end of the walls of the lowest storey to `dauer` = 5 working days after those of the top
  storey, for the last lift and the top guardrail), Gerüst vorhalten (from the end of erecting to the start of
  dismantling) and Gerüst abbauen (after the façade cladding, else the windows), Inbetriebnahme und Einregulierung
  TGA (15 working days, `nach:Haustechnik Endmontage`), Endreinigung, Restarbeiten und Mängelbeseitigung (15 working
  days) and Abnahme und Übergabe (the three at the end, chained in this order). A model without a façade gets no
  scaffold. A project file stores its own list: an older one with six entries keeps them, without the commissioning
  and the defects (`zusatzZuruecksetzen()` brings the default). Anchors: `start`, `ende`, `vor:<Gewerk>[,…]`,
  `nach:<Gewerk>[,…]`, `mit:<Gewerk>[,…]` (alongside that trade; its length follows the plan, `dauer` is the lag
  after its top storey; an entry that opens a `zwischen` span is left out when the span's end is not in the
  plan), `zwischen:<id>,<id>`. Key `zusatz|<id>`; ordinary tasks for the Gantt, critical path,
  baselines, actuals and MS Project, without elements; the positions in `oz` are earned with their progress.
- **Slabs by geometry:** a slab whose top lies at its own storey's level (±`BODEN_TOLERANZ`) is that storey's
  floor and comes before its walls; a storey with floor and ceiling slabs gets two packages, the floor part
  with the key suffix `|boden` and `teil: "boden"` on the task.
- **Several commands as one undo step:** `gemeinsam(() => { … })` (one recalculation; a cycle takes
  all of it back). Invalid input throws a translated error and changes nothing.
- **Actuals (Soll-Ist):** `setzeIst(schlüssel | [schlüssel], { anfang, ende, rest, prozent, menge })`
  (consistent: Ist-Ende = 100 %, quantity → %, a started task gets an Ist-Anfang; checked: finish
  not before start, nothing after the status date, not before the start of works),
  `istZuruecksetzen(schlüssel?)`, `setzeStatusdatum(iso|null)`,
  `elementeMelden(ids, { art: "fertig"|"begonnen"|"offen", datum })` (feedback per element; the
  task gets the first start, the share of finished elements weighted by working days, the finish
  when all are done), `istVonElement(id)`, `istImportVorschau(text)` / `istImportieren(text)`
  (CSV or pasted: Vorgang-Nr/ID, Name or GlobalId; Ist-Anfang; Ist-Ende; Menge or %; Restdauer),
  `sollIstBei(tag)` (per task `{ soll, ist, stand }` at a working day, for the 3D colours).
- **Baselines:** `basisplanFestlegen(name)` (same name replaces), `basisplanWaehlen(i|null)`,
  `basisplanUmbenennen(i, name)`, `basisplanLoeschen(i?)`. History: `rueckgaengig()`,
  `wiederholen()`, `zuruecksetzen()`.
- **Own columns:** `feldAnlegen({ name, typ: "text"|"zahl"|"datum"|"auswahl", optionen })` → id,
  `feldAendern(id, { name, optionen })`, `feldLoeschen(id)`, `setzeFeld(schlüssel | [..], id, wert)`.
- **Table:** `spalten()`, `spalte(id)`, `spalteRegistrieren(def)` (more columns, e.g. from a
  module; definition in `tabelle.js`), `setzeSpalten(ids)`, `setzeSpaltenbreite(id, px)`,
  `spaltensaetze()`, `spaltensatzWaehlen(name)`, `spaltensatzMerken(name)`,
  `spaltensatzLoeschen(name)` — view state, saved but not undoable. Cells (one undo step each):
  `zelleSetzen(schlüssel, spalte, text, kontext)`, `zellenEinfuegen({ zeilen, spalten, text, kontext })`
  (tab-separated from Excel; one value fills the selection), `ausfuellen(zeilen, spalten)`,
  `gemeinsamSetzen(zeilen, spalte, text)`, `zellenLeeren(zeilen, spalten)`;
  `zellenText(zeilen, spalten)` (TSV for the clipboard), `tabelleCsv({ zeilen, spalten })`
  (";", UTF-8 BOM). `kontext = { nummer, nachNummer }` maps the table's row numbers (for
  predecessors); without it the ID number counts (V012 → 12).
- **Rules, conflicts, crew load:** `regeln()` → `{ regeln: { gewerk: [{ vor, typ, abstand,
  einheit: "AT"|"KT", darueber? }] }, geaendert }`, `setzeRegel(gewerk, liste|null)`, `regelnZuruecksetzen()`. The defaults are
  finish-start without lag, except the drying gaps of `STANDARD_ABSTAENDE` (`engine.js`): Estrich → Fliesen and →
  Betonwerkstein + 28 KT, → Unterdecken + 7 KT, → Bodenbelag + 42 KT, Innenputz → Maler + 14 KT; they are not in
  `geaendert`, and a step's own rules replace its whole list. `darueber: n` (Geschosse darüber) puts the predecessor
  n storeys above in the same section, at most on the highest storey of the section that has it; missing = the same
  spot. Default (`DARUEBER`, from the work steps' field `darueber`): Fassade und Fenster → Rohbau Decken 2 storeys
  above, besides the slab of its own storey. Where a rule with `darueber` finds nothing above (the top storey, a section with
  nothing above, the fallback through a missing step, e.g. no window in a basement), a same-spot rule of the step for the
  same predecessor applies alone; only without one does it act on the spot, with its own type and lag; where it is
  found above it is another task and both links stay. Independent of the order; without `darueber` exactly as 0.2.0.
  By cost group the package waits for the packages that hold the same slab (ceiling part on that storey, floor part on
  the one above), the whole package (it may hold the roof slab too); at `kgEbene: 2` the windows share the walls'
  package and the rule has no effect. `regelnVon` makes equal rules one (the first); `setzeRegel` refuses a change that
  adds a rule with the same predecessor and storeys above as another, never one that only keeps doubles a file has. A project
  file whose own rules for a step have no `darueber` keeps them. In the sketch the lift (work step Aufzug) also waits for
  the sealed roof of every section of its building, and every Gründung for all the Erdarbeiten of its building;
  `konflikte` (`{ art: "ort"|"abstand"|"kolonne", schwere, vorgaenge, von, bis, … }`),
  `auslastung` (`{ wochen, gewerke: [{ gewerk, kolonnen, werte }], spitze, gleichmass }`).
- **Costs:** `kosten`, `setzePreis("position"|"gewerk"|"kg", schlüssel, ep|null)`, `preisZeilen()`,
  `preiseCsv()` / `preiseImportieren(text)`, `lvStudioImportieren(json, datei)` (lvstudio-lv/1, with
  `auftrag` and Mengenzeilen shares), `lvPreiseEntfernen()`, `istKostenHinzufuegen({ datum, betrag, ziel: "Los 1"|"1.01.0010"|"V012", text })`,
  `istKostenEntfernen(i)`, `istKostenImportieren(text)`, `kostenTabellen()`, `kostenCsv(name)`.
- **Scenarios side by side and variation:** `szenarienVergleich()` (end, crews, peak, cost,
  cost curve per scenario), `variieren({ maxAbschnitte, kolonnen: [1, 2, 3] })` (ranked, one
  `vorschlag`), `varianteUebernehmen(r)`.
- **Scenarios:** `szenarioMerken(name)`, `szenarioLaden(i)`, `szenarioLoeschen(i)`.
- **Selection and time:** `waehle({vorgaenge, elemente, stuecke, quelle})` (`stuecke`: pieces of split slabs picked in
  3D, `"<id>|<abschnitt>"`, in `auswahl.stuecke`), `meldeIds("direkt"|"vorgaenge")` (the ids the 3D feedback reports
  for the selection: pieces where a piece was picked, and a split element of a selected task as its piece in that
  task's section), `setzeZeit(tag)`, `abspielen(an)`.
- **Export and import:** `exportMsProject()` (with `ActualStart/Finish/Duration`,
  `RemainingDuration`, `Stop/Resume`, `StatusDate`, calendar-day lags as `LagFormat 8`),
  `importMsProject(xml)` (also actuals and the status date; a file without actuals keeps ours),
  `exportPlanJson()` (the plan with `kosten`).
- **Project file:** `exportProjekt()` (text), `projektSpeichern()` (download, also Ctrl+S),
  `projektOeffnen(text, { trotzdem, datei })`. Opening is undoable (saved scenarios included). A file
  for another model returns `{ geoeffnet: false, abweichungen }` until `trotzdem: true`. `datei` (the
  opened file's name) sets `arbeitsdatei`, the name the next save uses, without „Stand NN date“.
  `zwischenstandSpeichern(datum?)` (☰, Ctrl+Shift+S) downloads a numbered copy
  (`app/zwischenstand.js`); `zwischenstand` is the last number given; counting up is no undo step.
- **Language:** `setzeSprache("de"|"en")`.
- **For the layout:** `gewerkeBei(tag)` (trades at work), `schrittKennzahlen()` (one figure per station, none for Filme).
- **Helpers:** `erbrachtBis(tag)`, `datumBei(tag)`, `vorgangVonElement(id)`, `vorgaengeVonElement(id)`,
  `istVonElement(id, abschnitt?)`, `herunterladen(name, inhalt)`.

**Capabilities registered by components**

Panels use these without knowing which component provides them:

- `kern.dienste.film`: `aufnehmen(...)` and `renderAuftrag(...)`, from the 3D view.
- `kern.dienste.zeichnen`: `starten()` and `beenden()`, the drawing mode of the 3D view.
- `kern.dienste.ansichten`: the list of views.
- `kern.dienste.ansicht3d`: `setzeAnsicht(id)`, `setzeFarbe(f)`, `ansicht`, `farbe`, from the 3D view.
- `kern.dienste.druck`: `oeffnen()` (print dialog), `drucken(opt)`, `seiten(opt)`, from `druck.js`.
- `kern.dienste.fenster`: `oeffnen(id)`, `schliessen(id)`, `offen(id)`, the windows of the bars (`layouts.js`), e.g. `oeffnen("hinweise")`.

In the browser console the core is available as `window.bauablauf`, for example
`bauablauf.setzeKolonnen("Trockenbau", 3)`.

## The layout

One layout, Standard, built from data (a frame and its allocation of building blocks) and a
presentation mode built the same way; Standard reaches every function. See
[`LAYOUTS.md`](LAYOUTS.md) (German): the frame, building blocks, stations, windows and tokens.
Deep links: `#thema=hell|dunkel&schritt=<station>&t=<0…1>&sprache=en`. An old `#layout=…` or a
layout remembered in the browser does no harm: the app opens in Standard.

## The plan path (`planweg.js`)

One way from a project to the plan, for the core and for `app/cli.mjs` alike:

| Function | |
|---|---|
| `planweg(analyse, zustand)` | the plan of a state in any version: cleaned and migrated, planned (`engine.planen`), the chosen baseline and the variances (`basis`, `basisStart`, `basisEnde`, `abw` per task; `basisplan`, `basisEnde`, `abwEnde`, `verspaetet`, `verschoben` on the plan), and `farben`: the colour of every trade of the plan (`gewerkfarben.js`) |
| `gewerkListeVon(analyse, zustand, plan)` | the trades the crews are set for, in plan order (`kern.gewerkListe()`) |
| `planJson(analyse, zustand, { zeit })` | `bauablauf-plan/1` as text, with `kosten` (`bauablauf-kosten/1`; `zeit` = cut-off in working days without a status date, default: the end) |
| `projektLesen(analyse, text, modell)` | a project file `/1`–`/3` → `{ zustand, szenarien, tabelle, ansicht, zwischenstand, abweichungen, daten }` (`tabelle` and `ansicht` cleaned, `null` when the file has none; `zwischenstand` 0 when the file has none); throws on another format |
| `projektSchreiben(daten)` | the project file `/3` as text from `{ modell, zustand, szenarien, tabelle, auswertung, ansicht, zwischenstand }` (`zwischenstand` only when above 0) |
| `zustandErgaenzen(analyse, alt)` | a state from storage or a file: missing fields from `neuerZustand(analyse)`, unknown ones dropped, `/1` migrated |

`engine.planen` alone plans a cleaned state without the baseline (used by the tests with partial scenarios).

## The project file (`*.bauablauf.json`)

```json
{ "format": "bauablauf-projekt/3", "programm": "Bauablauf-Studio", "gespeichert": "2026-…Z",
  "modell": { "projekt": "Bürohaus Am Eichenhain (fiktiv)", "ifc": "Buerohaus_Eichenhain.ifc", "elemente": 1424 },
  "zustand": { "start": "2027-03-01", "optionen": {…}, "schnitte": {…}, "querschnitte": {…}, "raster": {…},
               "kolonnen": {…}, "reihenfolge": "geschossweise", "aenderungen": {…}, "basisplan": null,
               "leistung": { "Trockenbau": { "m²": 60 } }, "gewerkfarben": { "Trockenbau": "#c0392b" },
               "kalender": { "bundesland": "BE", "schliesszeiten": [{ "von": "2027-12-24", "bis": "2028-01-01", "name": "…" }] } },
  "szenarien": [{ "name": "…", "z": {…}, … }],
  "tabelle": { "satz": "sollist", "spalten": ["nr", "ampel", "name", …], "breiten": { "name": 300 }, "saetze": {…} },
  "auswertung": { "format": "bauablauf-kosten/1", … },
  "ansicht": { "zeit": 0.6 }, "zwischenstand": 3 }
```

New in `/2`, inside `zustand`: `ist` (per task `{ anfang, ende, rest, prozent }`), `istElemente`
(per GlobalId `{ anfang, ende }`; also per piece of a slab split by section, key `"<GlobalId>|<Bauabschnitt>"`,
e.g. `"0AAdHeVd9F6whVmPgHUMfR|Bürohaus Kastanienhof BA1"` — older files have only plain GlobalIds), `statusdatum`, `basisplaene` (`[{ name, datum, vorgaenge:
{ key: { start, ende, dauer } } }]`) with `basisAktiv`, `felder` and `feldwerte` (own columns),
`regeln`, `preise` (`{ positionen: {OZ: EP}, gewerk: {"Gewerk|Einheit": EP}, kg: {"KG|Einheit": EP} }`),
`lvPreise` (per OZ `{ ep, quelle, datei, anteile? }`), `lvAuftraege` (per Los `{ name, auftragnehmer,
datum, quelle }`), `istKosten` (`[{ datum, betrag, ziel, text }]`), `fruehesterBeginn` (LV-Studio's
file, `{ datei, erzeugt, lose }`, or `null`), `zusatz` (the Zusatzvorgänge `[{ id, name, gewerk, dauer,
anker, oz, aus? }]`; missing = the default list), `gliederung` (`"vergabe"`, `"kg"`, `"gewerk"` or `null` = the
default), `kgEbene` (3 or 2), `ablage` (per other Gliederung `"gewerk"`, `"vergabe"`, `"kg3"`, `"kg2"`: its
`{ aenderungen, ist, basisplaene, basisAktiv, feldwerte }`).
New in `/3`, inside `zustand`: `quelle` (`"skizze"` or `"eigen"`; `"eigen"` without tasks plans the sketch) and `eigen`
(the own schedule `{ name, herkunft: "modell", start, vorgaenge: [{ id, nr, name, start, ende, dauer, eltern, sammel,
gewerk, vor: [{ von, typ, abstand, einheit }], elemente }] }` or `null`); `ablage` also holds `"eigen"` (the facts of
the own schedule while the sketch is in use, or of the sketch's Gliederung under its name while the own one is).
`/2` and `/1` files open as the sketch (`quelle: "skizze"`).
`auswertung` is derived and not read back (for `scripts/tabellen.py`). `zwischenstand` (optional, outside `zustand`, no
new version): the last number of a Zwischenstand (a numbered copy of this file); written once one was saved, a file
without it counts from 01. The browser keeps the last number per working file's name (`zwischenstaende` in the
local storage; an old single number belongs to the working file of then); opening a file keeps the larger of its number
and the one remembered for its name (`nummerBeimOeffnen`, `nummernLesen` in `app/zwischenstand.js`). Another browser or a
cleared storage knows only the file's number.
`planweg.projektSchreiben` writes the file and `planweg.projektLesen` reads it, for the core and
for `cli.mjs --projekt=`.

**The model's schedule in the analysis** (`bauablauf-analyse/1`, optional): `terminplaene: [{ name, start, vorgaenge:
[{ id, nr, name, start, ende, dauer (working days), eltern (summary task id or null), sammel, gewerk (the task's
Description), vor: [{ von, typ: EA|AA|EE|AE, abstand, einheit: AT|KT }], elemente: [GlobalId] }], kalender: { name,
wochentage: [1..7], ausnahmen: [{ von, bis, name }] } | null }]` (the IfcWorkCalendar most tasks use), read from
`IfcWorkSchedule` › `IfcRelAssignsToControl` › `IfcTask` › `IfcRelNests`, `IfcRelSequence` and the elements by
`IfcRelAssignsToProduct` or `IfcRelAssignsToProcess` (IFC4; IFC2X3 is not read). `id` is the task's Identification when
every task has a unique one, else its GlobalId. Element ids are the analysis' (a part merged into an assembly → the
assembly, a split assembly → its parts); elements not planned are dropped and counted in
`modellpruefung.terminplan` (`vorgaenge`, `elemente_verknuepft`, `verworfen: { grund: n }`).

**Migration from `/1`:** `aenderungen.*.fortschritt` becomes `ist.*.prozent`; the single
`basisplan` becomes `basisplaene[0]` ("Basisplan"), compared. Missing fields are filled with the
defaults, unknown ones are dropped, so older files open. Loading a remembered scenario keeps the
facts (actuals, status date, baselines, own columns, prices, actual costs).

## Files Bauablauf-Studio reads and writes

Each exchange format has one module in `app/formate/`. It reads text into clean data (or writes
it) without the core and without the plan; the core then applies the result as one undo step.
Which task a row means (task number, name, OZ, Los) is decided in the core, because it needs the
plan. Rows with an error are skipped and listed with their line in the file, as Excel shows it (empty lines are
skipped but counted), and a message in the app's language; the other rows are taken over.

**Actuals from a list** (`formate/ist-csv.js`, *Ist-Daten importieren*; CSV with `;` `,` or tab, or
pasted from Excel or MS Project). With a header (German or English names), the columns are found
by name: the task (`Nr`/`ID`/`Task ID`, `Name`/`Task Name`, `Schlüssel`/`Key`) or an element
(`GlobalId`/`GUID`), and at least one value: `Ist-Anfang`/`Actual Start`, `Ist-Ende`/`Actual
Finish`, `Menge`/`Quantity`, `% abgeschlossen`/`% Complete`, `Restdauer`/`Remaining Duration`; a
`Menge/%` column is a percentage when the value has a `%`. Without a header: task; actual start;
actual finish; quantity or %. When a row names its target several ways, the first that the model
knows counts (element, then number, key, name). A row errs on an unknown target, a date or
number that cannot be read, no value at all, or an element without a date.

**Price table** (`formate/preise-csv.js`, *Kosten* › *Preistabelle (CSV)* and *Preistabelle lesen
…*). Written with `;`, UTF-8 with BOM and CRLF for Excel: `Art; Schlüssel; Bezeichnung; Einheit;
Menge; EP` (English: `Kind; Key; Name; Unit; Quantity; Unit price`), numbers in the app's
language. `Art` is `position` (key = OZ), `gewerk` or `kg` (key = `name|unit`). Read back with or
without the header; the price is the last column, an empty price clears it. A row errs on another
kind, a missing key or a price that is not a number ≥ 0.

**Actual costs** (`formate/istkosten-csv.js`, *Kosten* › *Ist-Kosten (Abschläge, Rechnungen)*): `Datum; Betrag; für;
Text`, with or without a header (a first cell that is not a date). `für` is a task (`V012`), an
OZ (`1.01.0010`) or a Los (`Los 1`), or empty. A row errs on a date or amount that cannot be read,
or a target that is none of these.

**LV-Studio's files** (`formate/lvstudio.js`): `lvstudio-lv/1` and `lvstudio-fruehester-beginn/1`,
see *Exchange with LV-Studio*. A file with another format, or not JSON, is refused as a whole.

**Project file** (`planweg.js`, `projektLesen` / `projektSchreiben`): see *The project file*.

## Costs: `bauablauf-kosten/1`

The cost evaluation at one day. `kosten.js` writes it; other tools read it. Its main reader is
LV-Studio, which takes the **Leistungsmeldung** and the **weekly cash flow** as the state of work
*next to* its LV (never as LV quantities).

**Where it is**

| File | Where in it | Written by |
|---|---|---|
| `<Projekt>_Plan.json` | key `kosten` of the plan (`bauablauf-plan/1`) | button *Plan + Kosten (JSON)* in *Kosten*, `kern.exportPlanJson()` |
| `<Projekt>.bauablauf.json` | key `auswertung` of the project file (derived, not read back) | *Projekt speichern*, `kern.exportProjekt()` |
| eight CSV tables | one file per table, see below | *CSV* / *Alle Tabellen* in *Kosten*, `scripts/tabellen.py` |

A reader finds the object by its `format`, at the top level or under `kosten` or `auswertung`.

**Rules for readers**

- `format` is `"bauablauf-kosten/1"`. Within `/1` fields are only **added**, never renamed,
  removed or given another meaning; a reader ignores fields it does not know. A breaking change
  becomes `bauablauf-kosten/2`.
- Dates are `YYYY-MM-DD`. Money is in `waehrung` (always `"EUR"`), rounded to 2 decimals, without
  VAT as the unit prices are. Quantities are rounded to 3 decimals, in the position's `einheit`.
- `null` means "not known" (no price, not yet earned); `0` means zero.
- The figures are taken at the **end of `stichtag`**. With a status date, `stichtag` =
  `statusdatum` and the actual figures are the actuals reported up to that day. Without one
  (`statusdatum: null`), `stichtag` is the cut-off date of the time slider. A Leistungsmeldung meant
  for LV-Studio should be written with a status date.
- `basisplan` names the baseline the planned figures follow. `null`: there is none, and the
  planned figures follow the current plan.

**Top level**

| Field | Content |
|---|---|
| `format`, `waehrung`, `stichtag`, `statusdatum`, `basisplan` | see above |
| `summen` | `wert` (total value), `pv` (planned value to date), `ev` (earned value to date), `ac` (actual cost to date), `acGesamt` (all actual costs, also after the date), `acOhneZiel` (actual costs without a target), `ohneVorgang` (value of elements in no task), `spi` = ev/pv, `cpi` = ev/ac (`null` when the divisor is 0) |
| `vollstaendigkeit` | how complete the prices are: `linien`, `linienMitPreis`, `elemente`, `elementeOhnePreis`, `mengenOhnePreis: [{ einheit, menge }]`, `quellen: { lvstudio: 12, ifc: 25, ohne: 3 }` |
| `positionen` | one row per cost line (below) |
| `vorgaenge` | per task: `schluessel`, `id`, `name`, `gewerk`, `abschnitt`, `geschoss`, `start`, `ende`, `wert`, `pv`, `ev`, `ac`, `abwTermin`, `abwKosten`, `ohnePreis` (elements without a price) |
| `lose`, `gewerke`, `kg`, `vergabe` | per Los (`gruppe` = "1 LV 1 Rohbauarbeiten", "—" for lines outside any position), per trade, per cost group, per Vergabeeinheit (`"—"` without a catalogue): `gruppe`, `wert`, `pv`, `ev`, `ac`, `abwTermin`, `abwKosten`, `ohnePreis`; `lose` also `los` and, if LV-Studio's lv.json named one, `auftragnehmer` and `auftragDatum` |
| `wochen` | the cash flow per week (below) |
| `leistungsmeldung` | the performance report per LV position (below) |
| `tabellen` | the columns of the eight CSV tables: per table `datei` and `spalten: [{ schluessel, titel: { de, en }, art }]`, `art` t text, d date, m money, q quantity, p percent, r ratio; `scripts/tabellen.py` reads them and only formats |

`abwTermin` = ev − pv (schedule variance), `abwKosten` = ev − ac (cost variance).

**`positionen[]`: cost lines.** A line is an LV position of the model (`art: "position"`, `id`
`pos:<OZ>`) or, for elements in no position, a trade + unit (`art: "gewerk"`, `id`
`gewerk:Lüftung|m`) or a cost group + unit (`art: "kg"`).

| Field | Content |
|---|---|
| `los`, `oz`, `lv`, `kurztext`, `einheit`, `kg` | Los = first part of the OZ (as LV-Studio's `los`), the full OZ, the LV's name from the model, … (empty for trade and KG lines) |
| `ep`, `quelle` | unit price and where it comes from: `lvstudio` (awarded price from LV-Studio), `ifc` (IfcCostSchedule), `position` (the user's price table), `gewerk` / `kg` (the user's benchmarks), `""` (no price, `ep: null`) |
| `menge` | the position's total quantity **in the model** (the IFC cost schedule), not LV-Studio's LV quantity |
| `sollMenge` | quantity planned to be built by the end of `stichtag`, after the baseline |
| `istMenge` | quantity built by then: finished elements whole, a running task pro rata by its % |
| `wert`, `pv`, `ev`, `ac`, `abwTermin`, `abwKosten` | `menge`, `sollMenge`, `istMenge` × `ep`; actual cost on this line; the variances |
| `elemente`, `verteilung` | number of elements; how the quantity splits over them: `lvstudio` (LV-Studio's Mengenzeilen), `modell` (the elements' own quantities) |

**`leistungsmeldung[]`: for LV-Studio.** One row per LV position of the model (`art: "position"`),
priced or not:

| Field | Content |
|---|---|
| `los`, `oz` | match key: the Los and the full OZ (`"1"`, `"1.01.0010"`) |
| `lv`, `kurztext`, `einheit` | for people; the unit is the model's |
| `menge` | total quantity of the position in the model |
| `sollMenge` | planned to date after the baseline (`basisplan`; without one the current plan) |
| `istMenge` | built to date (cumulative, not this period's) |
| `prozent` | `istMenge` / `menge` × 100, 1 decimal (0 when `menge` is 0) |
| `ep`, `quelle` | the unit price used and its source (`null` / `""` without a price) |
| `betrag` | `istMenge` × `ep` = the earned value to date (0 without a price) |

The quantities come from the model and the reported actuals, **not from a measurement**
(Aufmaß). They show how far the work is, for planning and cash flow; for invoicing, LV-Studio's
own quantities and the measurement count. Rows whose OZ, Los or unit do not fit the LV are for
the reader to report, not to guess. Not in the file: change orders (Nachträge), VAT, retention,
payments per invoice.

**`wochen[]`: cash flow per week.** ISO weeks, Monday to Sunday, from the week of the plan's
start to the last of: plan end, baseline end, last actual cost.

| Field | Content |
|---|---|
| `kw`, `von`, `bis` | `"2027-W17"`, Monday, Sunday |
| `sollBasis`, `sollAktuell` | value planned in this week after the baseline / after the current plan |
| `ev` | value earned in this week; `null` for weeks after `stichtag` |
| `ac` | actual costs dated in this week (also after `stichtag`) |
| `sollBasisKum`, `sollAktuellKum`, `evKum`, `acKum` | the same, cumulative to the end of the week |

**Example** (shortened; invented figures):

```json
{ "format": "bauablauf-kosten/1", "waehrung": "EUR", "stichtag": "2027-05-07", "statusdatum": "2027-05-07", "basisplan": "Vertrag",
  "summen": { "wert": 4512000, "pv": 1021500.5, "ev": 980250, "ac": 905000, "acGesamt": 905000, "acOhneZiel": 0, "ohneVorgang": 0, "spi": 0.96, "cpi": 1.083 },
  "leistungsmeldung": [
    { "los": "1", "oz": "1.01.0010", "lv": "LV 1 Rohbauarbeiten", "kurztext": "Bodenplatte C30/37, d=40 cm", "einheit": "m³",
      "menge": 259.2, "sollMenge": 259.2, "istMenge": 194.4, "prozent": 75, "ep": 262.5, "betrag": 51030, "quelle": "lvstudio" } ],
  "wochen": [
    { "kw": "2027-W18", "von": "2027-05-03", "bis": "2027-05-09", "sollBasis": 98000, "sollAktuell": 91000, "ev": 87500, "ac": 0,
      "sollBasisKum": 1021500.5, "sollAktuellKum": 990000, "evKum": 980250, "acKum": 905000 } ] }
```

**How it is calculated:** planned value after the chosen baseline (else the current plan); earned
value = actual quantity × EP (actuals up to the status date; finished elements count whole);
actual cost = entries on a position directly, on a task or Los spread over its positions by
value. Price sources, highest first: LV-Studio's awarded price (`auftragspreis.wert`, else
`einheitspreis`, matched by the full OZ with its Los), the IFC cost schedule's unit price, the
user's price per position, the user's benchmark per trade + unit, per cost group + unit. Nothing
bundled. Element properties with a price are not read yet (the analysis does not expose them).

**CSV tables** (`kostenTabellen()`, `kostenCsv(name)`; `scripts/tabellen.py` writes the same from the columns in `tabellen`):
`Kostenverfolgung_Positionen`, `_Vorgaenge`, `_Lose`, `_Gewerke`, `_KG`, `_Vergabeeinheiten`, `Mittelabfluss_Wochen`,
`Leistungsmeldung` (Los, OZ, Kurztext, Einheit, LV-Menge, Soll-Menge bis Stichtag (Basisplan),
Menge bis Stichtag, %, EP, Betrag bis Stichtag, Preisquelle) — ";" separated, UTF-8 with BOM,
German numbers (`1234,56`), or English headers and numbers in English. The JSON is the exchange
format; the CSV is for people and Excel.

## Exchange with LV-Studio

Only through files with a format name; neither program reads the other's code. LV-Studio's side:
`docs/bauablauf-4d-anschluss.md` of its repository (§ "Soll-Ist und Kosten") and `docs/lv-json.md`.
Both LV-Studio formats are read by `app/formate/lvstudio.js` (`lvStudioLesen`,
`fruehesterBeginnLesen`), for the app and for `cli.mjs --fruehester=` alike.

| Direction | Format | Here |
|---|---|---|
| LV-Studio → here | `lvstudio-lv/1` (lv.json) | *Kosten* › *Preise aus LV-Studio*, `kern.lvStudioImportieren(text, datei)` |
| LV-Studio → here | `lvstudio-fruehester-beginn/1` | schedule toolbar *Frühester Beginn …*, `kern.fruehesterBeginnImportieren(text, datei)`, `cli.mjs --fruehester=` |
| here → LV-Studio | `bauablauf-plan/1` | `<Projekt>_Plan.json`, `kern.exportPlanJson()`, `cli.mjs` |
| here → LV-Studio | `bauablauf-kosten/1` | inside the plan file (`kosten`), see above |

**`lvstudio-lv/1`: what is read.** Per `lvs[]`: `los`, `name` and, optional, `auftrag`
(`auftragnehmer`, `datum`, `quelle`): kept per Los, shown under *Preise aus LV-Studio* and
written into `kosten.lose[]`. Per position: `oz`, `auftragspreis.wert` (else `einheitspreis`),
`auftragspreis.quelle` and `datei`. Optional `mengenzeilen[]` with `elementId` and `anteil`: if
at least one names an element of the model, the position's quantity splits over the elements by
these shares (normalised over the known elements; `verteilung: "lvstudio"`), else by the
elements' own quantities. Lines without an element of the model are counted in the message, not
guessed. An OZ the model does not have is reported. Not read: LV-Studio's `menge` (the
quantities stay the model's) and `kostengruppe`.

**`lvstudio-fruehester-beginn/1`: "Anfang nicht früher als".**

```json
{ "format": "lvstudio-fruehester-beginn/1", "erzeugt": "2026-10-30", "werkzeug": "LV-Studio",
  "lose": [ { "gewerk": "Trockenbau", "los": "7", "zuschlag": "2027-03-15", "vorlaufTage": 21, "nichtVor": "2027-04-05" } ] }
```

- Per entry only `nichtVor` counts for the schedule; `zuschlag` and `vorlaufTage` are shown in the
  📌 tooltip.
- A task gets the date when one of its elements is in a position of that Los (first part of the
  OZ). A Los with no position in the model is matched by trade name instead (`gewerk` = the
  task's trade, case ignored). Entries without a date are dropped; a Los that reaches no task is
  reported.
- With the user's own *Anfang nicht früher als* on the same task, the **later** date applies.
- Opening a new file replaces the old one; × removes it. Both are undoable. It is kept in the
  project file (`zustand.fruehesterBeginn`), survives loading a scenario (it is a fact, like the
  actuals), and goes to MS Project as constraint *Start No Earlier Than*.

**`bauablauf-plan/1`: the baseline is in it.** Besides `format`, `start`, `ende`, `statusdatum` and
per task `gewerk`, `name`, `start`, `ende`, `abschnitt`:

- top level `basisplan` (name of the chosen baseline or `null`) and `basisEnde`;
- top level `farben`: `{ trade: "#rrggbb" }`, the colour that applies to each trade of the plan (the project's
  own colour, else the trade colour); `scripts/plan_ins_ifc.py` writes an own colour as `LVS_Vorgang.Farbe`, so
  the film (`--farbe=gewerk`) shows it;
- per task `basisStart`, `basisEnde` (`YYYY-MM-DD`; `null` without a baseline or for a task that
  did not exist when it was taken), and `basis` (`{ start, ende, dauer }`) as before;
- per task `nichtVor` (the constraint that applies) and `nichtVorLv` (the LV-Studio entry when
  its date is the one that applies, else `null`).
- per task `lose`: the Lose of its elements' positions (first part of the OZ), sorted, e.g.
  `["4", "5", "6"]`; `[]` when no position names its elements. LV-Studio's Vergabeterminplan works
  per Los, and the trade names here ("Rohbau Wände und Stützen") are not its LV names ("LV 1 Rohbau").
- top level `kalender` (`{ bundesland, schliesszeiten }`): the working calendar the dates were
  computed with.
- per task, optional, `anteile` (`{ <element id>: { anteil, bereich: [x0, y0, x1, y1] } }`): the
  split elements of the sketch (an in-situ slab across several sections, see *Plan*); only tasks
  with such an element have it. The element is also in `elemente` of every task it has a share in.
  `bereich` is in the analysis' local coordinates, like the element's `min`/`max`.
- top level `ursprung` (`[x, y, z]`, from the analysis, `[0, 0, 0]` near the origin): local
  coordinates + `ursprung` = IFC coordinates. `scripts/plan_ins_ifc.py` (`terminplan.aus_plan`)
  makes a split element an output of every task it has a share in and writes the shares on each
  such task as the property `LVS_Vorgang.Anteile` (text `GlobalId:x0,y0,x1,y1;…`, IFC coordinates);
  `blender/render_4d.py` cuts the element into one piece per share from it.

The baseline is the one chosen in the toolbar (*Basisplan*); `app/cli.mjs --projekt=` takes the
chosen one of the project file.

`node app/cli.mjs analyse.json plan.json --projekt=datei.bauablauf.json` plans from such a file
(`bauablauf-projekt/1`, `/2` or `/3`) and writes the same `bauablauf-plan/1` as the button *Plan + Kosten (JSON)*,
`kosten` included (cut-off: the status date, else the end); both go through `app/planweg.js`.

## Texts and languages

`texte.js` holds every user-facing text as `TEXTE.de` and `TEXTE.en` (strings or functions of
their values). Components use `kern.t("tp.h.dauer")`, the layout imports `t`. Engine errors carry a
`schluessel` (e.g. `fehler.zyklus`) that the core translates. Names from the model analysis
(trades, storeys, cost groups) and the CSV export stay German.

## Changing the layout

Where a building block sits is data in `layout-beschreibungen.js` (`STANDARD`); colours, fonts,
sizes and corners are the tokens at the top of `studio.html`. `tests/layouts.test.mjs` tells you
which function a change no longer reaches.

## Skins

A skin changes how the app looks: the same parts in the same order, the same frame and axes; only its font may
change the width of texts and with it what stands next to them. Standard
(no attribute), `system-os`, `system-ms` and `architekt` as `data-skin` on the root element, each
light and dark. Chosen under Einstellungen › Darstellung, kept in the browser
(`bauablauf-studio:skin`), `#skin=architekt` in the link wins. The CSS is the section „skins“ at the
end of the style in `studio.html`: per skin a token block for the day and one for the night
(`:root[data-skin="…"]`, `…[data-theme="dunkel"]`), and rules under `:root[data-skin…]` for shapes that
are not a token (rounded windows, the active station, the rail symbol, the selection bar, mono
titles). Only token blocks hold colours and fonts, and a token block sets only colours, shadows, fonts
and corners (`--radius…`, read only by `border-radius`). `tests/skins.test.mjs` lets a shape rule set only
colours, corners, shadows, outlines, the font family and capitals (an allow-list; it checks itself with a
list of changes it must catch) and keeps Bauablauf-Studio's own tokens (`--s1`…`--s6`, `--balken`,
`--ist-*`, `--viewer`, `--status`, `--akzent-daten` …) and the trade colours the same in every skin;
`--accent` styles only the interface (focus, active markers, buttons), data graphics read `--akzent-daten`
and `--status`; red (critical) task names on a selected row `--warn-auf-auswahl` (by day
`--warn`, at night lighter, readable on every skin's selection; the test measures 4.5 and keeps the selection as distinct
from window, head and title row as it was); the cut lines of the drawing view `--schnittlinie` (one value by day and at night, far from the six
section colours and the picked line's red; the test measures the colour distance). The browser check compares the computed own tokens, the boxes of the frame, rails, windows
and rows, and which controls can be reached with Standard. A new skin: a name in `SKINS` and `SKIN_NAMEN`
(`bausteine.js`), two token blocks, and its shape rules.
