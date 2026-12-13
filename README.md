# Bauablauf-Studio

**Version 0.2.1 (Beta)** · GPL-3.0-or-later · a free spare-time project of
[learn-by-making](https://github.com/learn-by-making)

Construction schedule (4D) and cost over time (5D) from an open IFC model. Bauablauf-Studio
reads what a model carries anyway (classes, materials, storeys, quantities), proposes a cost
group (DIN 276) and a trade for every building element, cuts the building into construction
sections and plans a schedule from it. You then work on that schedule in a web app with a
3D view tied to the Gantt chart, and turn it into 4D films in Blender.

It has three parts:

- **Model analysis** (Python, IfcOpenShell): cost group, trade, Vergabeeinheit and
  construction sections, each with a reason and a confidence level.
- **Bauablauf-Studio** (web app): one HTML file per model. It opens by double-click, runs
  offline and sends nothing over the network.
- **Blender add-on** (for Bonsai users): the same steps as buttons in Blender, plus 4D films.

> **Disclaimer · Haftungshinweis.** This is a beta. It is provided without any warranty (see
> `LICENSE`, sections 15 and 16). Schedules, durations, quantities and costs are calculated
> proposals from the model and from demo assumptions (output rates, prices); they do not replace
> professional planning and checking. Check every result before you use it.
> Die Ergebnisse sind rechnerische Vorschläge und ersetzen keine fachliche Planung und Prüfung.
> Prüfe jedes Ergebnis, bevor du es verwendest. Details: [`ANLEITUNG.md`](ANLEITUNG.md#haftungshinweis).

> All buildings, bills of quantities and prices in this repository are fictional.

## Try it

A short guide in German, with installation and the first steps: [`ANLEITUNG.md`](ANLEITUNG.md).
What is new and what is missing: [`release/RELEASE-NOTES-0.2.1.md`](release/RELEASE-NOTES-0.2.1.md).

| You want to | Take from the release downloads | Needs |
|---|---|---|
| look at the app with a full example | `Bauablauf-Studio_Buerohaus_Ziegelhof.html`, then *Projekt öffnen* › `Buerohaus_Ziegelhof_Stand_Monat_4.bauablauf.json` | a current browser (Chrome, Edge, Firefox); no installation, no internet |
| work in Blender | `bauablauf_4d-0.2.1.zip` (*Install from Disk*) and your own IFC or `Buerohaus_Ziegelhof.ifc` | Blender with the Bonsai extension; **tested only with Blender 5.1.1 and Bonsai 0.9.0** on Windows |
| see a 4D film | `Buerohaus_Kastanienhof_4D_Collage.mp4` | a video player |
| use your own model on the command line | this repository | Blender with Bonsai (it brings IfcOpenShell) and Node.js 20+, see [Run it](#run-it) |

## The two examples

| | Bürohaus Ziegelhof | Bürohaus Kastanienhof |
|---|---|---|
| Building | office, 37.80 × 13.80 m, basement + 4 storeys, concrete and masonry, ETICS façade | office, square ring 43.20 × 43.20 m round a courtyard, basement + 3 storeys, precast concrete skeleton, curtain wall |
| Model | shell, fit-out, finishes and building services, rooms, doors | the same, with precast parts and a green courtyard roof |
| In the release | the **full demo app**, the IFC and the project file *Stand Monat 4* (model schedule with baseline, actuals and payments up to the status date 25 Jun 2027) | the **example film** (collage of whole building, section model and every storey, 66 s) and a screenshot of the app |
| Code | `bauablauf/projekte/ziegelhof/` | `bauablauf/projekte/hofhaus/` (working name of the module) |

The older, smaller demo models (`werkhof`, `praxishaus`, `eichenhain`, `buerohaus`
in `bauablauf/projekte/`) still build with `scripts/alles.ps1`. They are kept as
test models; their descriptions are in the module docstrings.

## What each demo produces (`demo/<projekt>/`)

| File | What it is |
|---|---|
| `*.ifc` | IFC4: geometry, base quantities, colours, sections, systems, rooms, cost schedules per lot, work schedule with a Mon–Fri calendar |
| `*_LV.X83`, `*_Angebot.X84` | GAEB DA XML 3.2 per lot: quantities only, and with fictional bid prices |
| `*_Mengen.csv` | One row per element and position: GlobalId, storey, section, source quantity |
| `*_Raumliste.csv` | Rooms in LV Studio's Raumliste layout (when the model has rooms) |
| `*_Mittelabfluss.csv`, `*_Bericht.html` | Cash flow per week, and the report (Gantt, cash flow, cost per section × KG 300/400, LV) |
| `render/*_4D.mp4` | 4D video. **Walls grow** (not those with window openings); everything else appears when its task starts, green while in progress |
| `render/*_4D_Schnitt.mp4` | Cutaway from eye level, façade south/east open |
| `render/*_Geschoss_<G>_<date>.png` | Storey section: everything above hidden, four dates over that storey's work |
| `render/*_Geschoss_<G>.mp4` | Storey section as a video (`--geschoss=G --video`), same frames as the other clips |
| `render/*_Collage.mp4` | All clips in sync in one 1920 × 1080 video (`blender/collage.py`) |
| `render/Galerie.html` | Videos and storey sections on one page |
| `Bauablauf-Studio_*.html` | The web app for this model (see below) |

## Model analysis → schedule → app

Most of these parts work on **any IFC**, not only the demos.

**1. Analysis** (`bauablauf/analyse.py`, `scripts/analyse.py`)

It reads only what a model carries anyway:
- class and predefined type
- names and materials
- `Pset_*Common` (IsExternal, LoadBearing)
- distribution systems
- the spatial structure and the geometry

From that it proposes:

- **a DIN 276 cost group (edition 2018-12) and a trade per element**, each with a
  reason and a confidence level. On the older demo Bürohaus (Kanalbogen) it reproduces the hand-assigned cost
  groups of 1,423 of 1,433 elements. The other 10 are floor finishes on the ground
  slab: the analysis gives them 324 (Gründungsbeläge), the LV position covers all
  storeys with one cost group, 353 (Deckenbeläge).
  - Exterior or interior comes from `IsExternal`. If that is missing, the position
    decides: a component counts as exterior if it runs along the building outline.
  - Pipes are classified by their IFC system (heating, water, waste water).
- **construction sections per building**: 1–4 straight cuts or quarters.
  - Cut lines are placed so that few walls and columns are cut and the elements are
    evenly split.
  - The recommendation aims at a takt area of about 550 m² per section and storey.
  - For that Bürohaus it recommends quarters, the same as the hand-made plan.

Which storey, building, assembly and construction section an element belongs to is answered
in one place, `bauablauf/zugehoerigkeit.py` (only ifcopenshell, no Blender). The analysis, the
check report, the room list and the 4D film all ask it, so they agree. Trade, cost group and
building element type (catalogue row with its Vergabeeinheit) come from one call per building,
`bauablauf/einordnung.py`.

The work steps and trades stand once, in `bauablauf/gewerke.py` (standard library only): per work
step its name, group (Rohbau, Hülle, TGA, Innenausbau), predecessors (on the same spot, and on a storey above:
`darueber`) and trade colour, for the 17
trades of today also the output rates per unit and the fallback row of the catalogue. The analysis
and the catalogue take their lists from it, the analysis JSON carries the colours, and
`python scripts/gewerke_js.py` writes the same data as `app/gewerke.js` for the app (a test reports
a stale file). The trade colour is fixed per work step; the takt plan, the line-of-balance chart, the crew load, the 3D view and the film use it, and a project may set its own in the settings.

**2. Schedule engine** (`app/engine.js`, also as `node app/cli.mjs`)

A schedule from the 3D model alone:
- **Work packages:** section × storey × trade.
- **Durations:** quantity ÷ output rate ÷ crews. The rates are demo assumptions in
  `LEISTUNG`.
- **Order** (`NACH`):
  - shell → envelope → services rough-in → drywall → screed → tiles/ceilings →
    paint → floor finish → doors / final fit-out
  - walls wait for the slab below
  - the façade and windows of a storey wait for the slab two storeys above in the same section (on the upper
    storeys, where there are not two above, for the top slab): the shell above stands before the façade closes
    the storey; a storey without windows (a basement) is not affected, and neither is a storey with façade (ETICS,
    cladding) but no windows: its façade does not wait for the shell above. Where nothing lies above, the same-spot
    rule applies alone. By cost group the windows wait for the whole package that holds the slab above (it may hold the
    roof slab too); in the rough plan by two-digit cost groups, where windows and walls share a package, the rule has
    no effect. A rule over storeys like any other: shown, changed or deleted in the Takt station
  - drywall waits for the roof of its section
- **Takt:** each trade's crews work storey by storey through the sections.
- **Calendar:** forward pass on working days: Mon–Fri without the public holidays of a German
  state (default Berlin; fixed and Easter-based, incl. state-specific ones) and without closures
  such as company holidays. `--land=keins` gives plain Mon–Fri.

Older demo Bürohaus (Kanalbogen), model only:

| Sections | Duration |
|---|---|
| 1 section | 81 weeks |
| 2 sections | 55 weeks |
| quarters | 52 weeks |
| quarters + more crews | 21 weeks |

**3. Bauablauf-Studio** (`scripts/app_bauen.py` → one HTML file, opens by double-click; built-in guide under **Anleitung**)

Architecture and the core API: [`app/README.md`](app/README.md).

- **One layout, Standard**, after the LV-Studio design system, light or dark (remembered),
  compact, square, the font Inter embedded (works offline); three more **skins** change
  how it looks (settings › Darstellung, remembered, `#skin=` in the link), each light and dark:
  *System OS* (system font, rounded), *System MS* (its system font, rounded, accent bars) and
  *Architekt* (square, hairlines, IBM Plex Sans Condensed and Mono, embedded):
  - a dark **top bar**: ☰ menu (open project, save as, save a Zwischenstand, language, settings, guide, about), the
    **stations** *Modell · Bauabschnitte · Terminplan · Takt · Mengen · Kosten · Filme* as tabs, each
    but *Filme* with one key figure; on the right undo/redo, save, presentation, light/dark, full screen
  - the station as **windows** on a light ground; each main window has its tools in one
    22 px head and a full-screen button
  - **bars** left (model outline: building › storeys › sections, scenarios, files of the session;
    the logo) and right (properties of the selected element or task, notes: model check and
    conflicts, guide, settings: skin, own logo, trade colours); a symbol opens its window, a lock stacks the next one below
  - a dark **status bar**: project, cut-off date, trades at work; on the right the key figures
  - a **presentation mode** (button in the top bar, `Esc` back): the 3D as a stage with a big date,
    legend, views, colour, play and the trade timeline
  - **Ctrl+Z / Ctrl+Y / Ctrl+S / Ctrl+Shift+S** (undo, redo, save, Zwischenstand) work on every station
- **Tips:** a short tip when pointing at a station or building block, and a small window on the
  first visit of each station; switched off or shown again at the end of the guide (**Anleitung**)
- **Schedule like MS Project:**
  - outline table, Gantt with critical path, total float, baseline, progress and link arrows
  - edit in cells: duration, "Anfang nicht früher als", predecessors such as `12;15AA+2 T`, % complete
  - drag bars to move them, or drag the right end to change the duration
  - undo/redo, MS Project XML export and import (with actuals, status date, calendar-day lags)
- **Planned and actual (Soll-Ist):**
  - actual start, actual finish, remaining duration, % or **progress by quantity** ("640 of 1,006 m²")
  - a **status date**: unfinished work is rescheduled after it, successors, critical path and end follow
  - **several named baselines** (e.g. "Vertragsterminplan", "Stand Monat 3"), one compared and drawn
  - variance columns (start, finish, duration in working days) with a **traffic light**, filter "late"
  - 3D colour **Soll/Ist** at the cut-off date; click elements in 3D and report "fertig am" /
    "begonnen am" (element by element, feeding the task's progress)
  - import of actuals from Excel/CSV (task ID, name or element GlobalId) with a preview, and from MS Project XML
- **Table like a spreadsheet:** show/hide, order and size columns, column sets (Standard, Soll-Ist,
  Kosten, own sets), own columns (text, number, date, choice), cell ranges with Ctrl+C / Ctrl+V to
  and from Excel, fill down (Ctrl+D), bulk edit of selected rows, CSV for German Excel
- **Costs (5D):** cost per task = quantity × unit price; prices from LV-Studio (lv.json) › IFC cost
  schedule › own price table (no prices bundled, missing ones counted); S-curve against the
  baseline, earned value from the actuals, actual costs (payments per lot, item or task), SPI/CPI;
  CSV tables: cost tracking per item, task, lot, trade, cost group, cash flow per week, progress
  report (Leistungsmeldung) with lot and item for LV-Studio
- **Takt planning:** the trade sequence as rules for all sections at once (lags in working or
  calendar days, e.g. screed → floor 21 days drying; a predecessor on a storey above, column „Darüber“, e.g. the
  windows wait for the slab two storeys above), takt plan (a box per takt area and week in the
  trade colour, the trades as a stair through the building) and line-of-balance chart, crew load per week,
  conflict check (same spot at the same time, lag not kept, crew double-booked — it only reports)
- **Scenarios** side by side (end, crews, peak load, cost curve) and **automatic variation** of
  sections and crews with a proposal
- **Print / PDF:** the bar chart on A4, A3, A2 or A1 landscape with header, legend, status date and page numbers
- **Quantity takeoff:**
  - by LV position (read from the IFC cost schedules), trade, cost group, storey, section or IFC class
  - down to the element, with the built-to-date amount at the cut-off date
  - CSV export
- **Linked views:** selecting something in one view selects it in all the others.
- **Views:** whole building, cutaway (façade south/east open), every storey as a plan cut, and a
  collage of all of them. Suspended ceilings and glass are see-through, as in the Blender renders.
- **Drawing construction sections:** **✎ Schnittlinien zeichnen** shows the plan of the lowest storey from above.
  Earthworks (excavation, backfill: elements whose cost group is 310) are hidden while drawing, so the floor shows;
  **Fertig** shows them again.
  - Click sets a line (vertical or horizontal, key R toggles); drag moves it.
  - Click on a line picks it (highlighted); Del or **Linie löschen** deletes it; a right click on a line
    deletes it at once. A line is hit where it is drawn in the picture, also its stroke above the roof.
  - A click beside the buildings or Esc drops the pick; Esc without a picked line leaves, like **Fertig**.
    The **?** in the toolbar shows the mouse and keys.
  - Ctrl+Z or ↶ takes back exactly the last line, while drawing and after **Fertig**; entering the
    drawing mode is no undo step.
  - Right drag turns the view, the wheel zooms, the middle button or Shift + right drag pans;
    **Draufsicht** looks straight down again. New lines lie where the pointer's ray meets the floor of the
    drawing view (each building's lowest storey, where the line's bottom stroke is drawn).
  - Lines snap to 0.5 m.
  - Several lines form a grid of sections, numbered in a snake so the takt never jumps back.
  - Feedback while drawing: number of sections, walls/columns cut per storey, and the resulting duration.
- **Takt order:** storey by storey (BA1, BA2 … per storey) or section by section (BA1 through all storeys).
- **Films:**
  - *In the browser* the preview is recorded as MP4 (otherwise WebM) per chosen view, collage included.
  - *Blender render job* downloads the plan and a `.bat`. A double click writes the plan into the IFC and
    renders the same views with Bonsai, collage included.
- **3D view and Gantt:** linked through a time slider and play button.
  - Colour by status, construction section, trade group or trade (the trade colour, as in the line-of-balance chart).
  - Walls grow.
  - Clicking the Gantt jumps to that date.
- **Construction sections:** pick per building, with ★ for the recommendation.
  Cut lines are editable.
- **Planning inputs:** crews per trade and start date. The schedule recalculates
  instantly.
- **Output rates (Leistungswerte):** editable per trade and unit (m²/day, pcs/day …), with the
  default shown and a reset per trade or for all. They drive the durations.
- **Working calendar:** public holidays per German state (all 16, or "Mon–Fri only") and
  closures as date ranges, e.g. Christmas to New Year. Holidays and closures are shaded in the
  Gantt and written into the MS Project XML as calendar exceptions.
- **Project file:** **Projekt speichern** (Ctrl+S) downloads the whole working state as
  `*.bauablauf.json` (format `bauablauf-projekt/3`: sections, takt, crews, start, task changes, trade colours,
  actuals and status date, baselines, own columns and column sets, rules, prices, actual costs,
  scenarios, output rates, calendar, the Zwischenstand number; files of `/1` and `/2` are read too); **Projekt öffnen** reads it back, undoable, and warns when the file belongs
  to another model. A rule over storeys is stored as the field `darueber` of a rule and the format stays `/3`: version
  0.2.0 of the app opens such a file without a warning, ignores a rule over storeys when a same-spot rule for the same
  predecessor comes before it (in the default list it always does), else plans it on the same spot, and drops the field
  when it saves; opened here again, equal rules become one. **Zwischenstand speichern** (☰, Ctrl+Shift+S) downloads a numbered copy as a backup,
  `<file> Stand 03 2026-12-07.bauablauf.json`; the number counts on in the project file, the working
  file keeps its name. This browser remembers the last number per working file; opening a file (an older Zwischenstand, an old
  file without the number) keeps the larger of its number and the one remembered for its name, also when other files were
  open in between. Another browser, or one whose storage was cleared, knows only the number in the file and can give a
  number again. Opening any project file makes its name the one **Projekt speichern** uses from then on (for a
  Zwischenstand without „Stand NN date“, so saving writes the working file again); **Projekt speichern unter …** still
  proposes the model's name. Nothing is sent over the network.
- **Language:** German and English (`DE | EN` in the ☰ menu, or `#sprache=en`). Names from
  the model (trades, storeys) stay German.
- **Scenarios:** "Szenario merken" (left bar) keeps scenarios in a comparison table; clicking
  one restores it.
- **Export:** MS Project XML (ProjectLibre, GanttProject, MS Project) and the plan
  as JSON.
- **Back into the model:** `scripts/plan_ins_ifc.py` writes the JSON into the IFC.
  From there Bonsai shows it and `render_4d.py` makes the video.
- **The film's rules:** when an element appears, which pieces a split slab becomes, how the
  elements of a task grow, what the cutaway and a storey section hide, what the camera frames and the
  colour of an element under construction with `--farbe=gewerk` (its task's trade colour, full until the task's end, then
  the element's own colour until a next task of it starts; a task named after a lot
  of one work step, such as „Fenster“, takes that step's colour) are decided in
  `bauablauf/filmplan.py` (only ifcopenshell, no Blender; tested with boxes given by
  hand in `tests/test_filmplan.py`). `render_4d.py` does the Blender work: meshes, cuts, keyframes,
  camera and rendering.
- **Deep links:** `…html#t=0.45&farbe=abschnitt` (colour modes `status`, `abschnitt`, `gruppe`, `gewerk`, `sollist`).
- **Offline:** everything is in the file, three.js included (vendored in `app/vendor/three/`,
  MIT). No internet connection is needed.

## Run it

You need Blender with the Bonsai extension (it ships IfcOpenShell; tested with Blender 5.1.1 and
Bonsai 0.9.0) and Node.js 20+ for the command-line engine.

```powershell
.\scripts\alles.ps1                              # the five small demo models, everything
.\scripts\alles.ps1 -Projekte ziegelhof          # one demo (Ziegelhof: see the notes in alles.ps1)

$blender = "C:\Program Files\Blender Foundation\Blender 5.1\blender.exe"
& $blender -b --python scripts\erzeugen.py -- praxishaus                 # IFC, GAEB, CSV, report, room list
& $blender -b --python blender\render_4d.py -- MODEL.ifc OUT\ --fpw=40    # video
#   --schnitt  --geschoss=1OG  --fokus=BA2  --wachsen=IfcWall,IfcColumn  --stills  --daten=2027-05-01,...
#   --farbe=gewerk   (elements under construction in their trade colour, with a legend; default: green)

# any IFC: analysis, schedule, app, back into the IFC
& $blender -b --python scripts\analyse.py -- MODEL.ifc analyse.json
node app\cli.mjs analyse.json plan.json --optionen=Bürohaus=q --kolonnen="Trockenbau=3"
#   --land=BY|keins  --frei=2027-12-23..2028-01-02  --leistung="Trockenbau.m²=60"  --projekt=x.bauablauf.json
node --test (Get-ChildItem tests -Filter *.test.mjs).FullName  # engine and core tests (they need the generated demos: demo/analyse/eichenhain.json, ziegelhof.json, buerohaus.json, kastanienhof.json and demo/ziegelhof/)
.\scripts\python_tests.ps1                       # all tests\test_*.py, each in a background Blender; stops at the first failure (alles.ps1 runs it first)
& $blender -b --python scripts\app_bauen.py -- MODEL.ifc Studio.html
& $blender -b --python scripts\plan_ins_ifc.py -- MODEL.ifc plan.json MODEL_mit_Plan.ifc
python scripts\tabellen.py projekt.bauablauf.json tabellen\ [--sprache=en] [--ifc=MODEL.ifc]  # cost/progress CSV
```

## Blender add-on: Bauablauf-Studio in Blender

The same steps as buttons in Blender, for Bonsai users: 3D viewport › sidebar (N) › tab
**Bauablauf**. Details: [`blender/bauablauf_addon/README.md`](blender/bauablauf_addon/README.md).

**Needs:** Blender 4.2+ (tested only with 5.1.1) with the **Bonsai** extension installed and enabled.
Without Bonsai the panel shows a note and the buttons do nothing.

**Install from disk:**
1. `python scripts/addon_bauen.py` builds `dist/bauablauf_4d-<version>.zip` (add `--pruefen` to
   check it with `blender --command extension validate`).
2. Blender › *Edit › Preferences › Get Extensions* › **▾** (top right) › **Install from Disk…** › the zip.
   No internet access needed.

**Buttons** (they work on the IFC loaded in Bonsai, or on a chosen IFC file):

| Button | Does |
|---|---|
| **Modell analysieren** | `scripts/analyse.py`; the panel shows elements, storeys, trades, how sure the cost groups are, and the proposed construction sections per building |
| **Bauablauf-Studio öffnen** | `scripts/app_bauen.py`; writes the app next to the IFC and opens it in the browser |
| **Tabellen exportieren** | `scripts/tabellen.py`: cost tracking, cash flow and progress report as CSV from a project file or "Plan + Kosten (JSON)", without LV-Studio |
| **Plan übernehmen** | writes a plan exported from the app into `<model>_mit_Plan.ifc` (or the original) with `scripts/plan_ins_ifc.py`; **In Bonsai laden** opens it, so Bonsai shows the new schedule |
| **4D-Film rendern** | `blender/render_4d.py`: whole building, cutaway, one storey, or all plus collage; growing elements, colour during construction (green or by trade), frames per week, video or stills, output folder; **Ordner öffnen** when done |

Each button runs the script in a separate background Blender (`blender -b`), with a progress
bar and a cancel button, so Blender stays usable and the open scene is not changed. The jobs read
the IFC file on disk, so save in Bonsai first.

The zip bundles `bauablauf/`, `app/` and `scripts/` with the add-on under `vendor/`; like the
whole project, all of it is GPL-3.0-or-later.

Test (headless, through the real background jobs; use a separate Blender profile with Bonsai):
`blender -b --python blender/tests/test_addon.py -- MODEL.ifc WORK_DIR --plan --render=gesamt,geschoss`.

## Free tools for looking at a schedule

| Tool | Notes |
|---|---|
| **Bauablauf-Studio** (this project) | Gantt + 3D + scenarios, in the browser |
| **ProjectLibre** | Free desktop MS-Project alternative; opens the exported `.xml` |
| **GanttProject** | Simpler free desktop tool; imports MS Project XML |
| **OpenProject** | Web-based (self-hosted), Gantt module, BIM edition with an IFC viewer |
| **Bonsai** | *Scene → Scheduling*: task list, Gantt chart (opens in the browser), 4D animation |

## Built here vs. ready-made

**Ready-made:**
- **Blender:** scene, animation, render, video.
- **Bonsai:** IFC ↔ Blender objects, its 4D animation, schedule and cost UI.
- **IfcOpenShell API:** writes all IFC entities.
- **ifc5d:** base quantities from the geometry.
- **IfcOpenShell geometry iterator:** meshes for the app.
- **three.js:** 3D in the browser.

**Built here:**
- **Model and LV:**
  - the demo buildings and free-form shapes
  - the model helpers
  - LV-from-model rules with traceable contributions
  - the GAEB X83/X84 writer
  - the room list
- **Schedule and costs:**
  - the takt schedules
  - the cash-flow calculation
  - the report
- **Video pipeline** (`blender/render_4d.py`): the grow animation, material
  colours, cutaway and storey sections, camera framing, and workarounds for Bonsai
  headless and Blender 5.
- **Analysis, engine and app:** model analysis (cost group / trade / sections),
  schedule engine, Bauablauf-Studio, MS Project export, and the round trip back into
  the IFC.

## Checked

- **GAEB into LV Studio:** all GAEB files import with LV Studio's own readers.
  LV Studio maps every lot to lot 1 (handoff, point 1). The files are not validated
  against the GAEB XSD or a real AVA.
- **Quantities by hand:** e.g. Praxishaus paint 2,872.50 − 42 × 2.25 (windows) −
  6 × 0.16 = 2,777.04 m², WC tiles 199.92 m², office-building paint 6,352.5 m².
- **Analysis vs. manual assignment:** the analysis' cost groups were compared with
  the manual assignment (one cost group per LV position) for the Bürohaus and the
  Praxishaus, both after DIN 276:2018-12. Bürohaus: 1,423 of 1,433 match. Praxishaus:
  547 of 811 match; the analysis is finer than the positions for 36 floor finishes on
  the ground slab (324, position 353) and 228 paint and tile surfaces on the inside of
  exterior walls (336, position 345).
- **Images and app:** video frames, storey sections and the app were checked on
  screenshots.

## Known simplifications

- **Geometry:** simple bodies; no frames, fittings or bends (the two examples have stairs, the older demos not). Free-form
  bodies render without cast shadows (a Workbench shadow artefact).
- **Measurement rules:** no VOB rules. Paint deducts windows, not doors.
- **Analysis, exterior detection:** without `IsExternal` it uses the plan bounding
  box, which only works for roughly rectangular buildings.
- **Sections:** in the schedule, in-situ slabs, base slabs and footings crossing a cut line are split by
  plan area into one share per section (as if there were a construction joint); precast
  panels stay whole and go to the section with their centre.
- **Engine:** output rates are demo values. Holidays are the statewide ones only
  (no regional ones such as Fronleichnam in parts of Saxony). There is no resource
  levelling beyond crews per trade. The IFC written by `plan_ins_ifc.py` gets the
  dates, but its work calendar is still plain Mon–Fri.
- **Speed:** generating the older Bürohaus demo takes about 6 minutes, mostly ifc5d quantities
  and IfcOpenShell API calls.

## License

© 2026 die Mitwirkenden von learnbymaking.com

The whole project — `bauablauf/`, `app/`, `scripts/`, `blender/` (with the add-on and the
release zip) and the demo data — is **GPL-3.0-or-later** (`LICENSE`, the unchanged
GNU GPL v3; `blender/LICENSE` is the same text). There are no additional terms under section 7.

- Third-party code keeps its own license: `app/vendor/three/` is three.js r170, **MIT**
  (`app/vendor/three/LICENSE`); it is inlined into every `Bauablauf-Studio_*.html`.
- IfcOpenShell (LGPL-3.0-or-later), Blender (GPL-2.0-or-later) and Bonsai (GPL-3.0-or-later)
  are the runtime environment and are not bundled.
- LV Studio is a separate project (AGPL-3.0-or-later). The two only exchange versioned files
  (`bauablauf-plan/1`, `bauablauf-kosten/1`, `lvstudio-lv/1`, `lvstudio-fruehester-beginn/1`)
  and share no code.

Third-party notices: `NOTICE`.
