// User-facing texts of Bauablauf-Studio, in German and English. Components get them through
// the core (kern.t), layouts import t directly. A text is a string or a function of its values:
//
//   t("kz.wochen")              → "Wochen" / "Weeks"
//   t("st.wo", 28)              → "28 Wo." / "28 wk"
//
// The language comes from the link (#sprache=en), else the last choice (localStorage), else
// German. Names from the model analysis (trades, storeys, cost groups) stay as they are.
//
// GPL-3.0-or-later, part of bauablauf-4d.

export const SPRACHEN = { de: "Deutsch", en: "English" };
let sprache = "de";

export function setzeSprache(s) { sprache = TEXTE[s] ? s : "de"; }
export const aktuelleSprache = () => sprache;
/** locale for dates and numbers */
export const locale = () => (sprache === "en" ? "en-GB" : "de-DE");

export function t(schluessel, ...werte) {
  const v = TEXTE[sprache][schluessel] ?? TEXTE.de[schluessel];
  if (v === undefined) return schluessel;
  return typeof v === "function" ? v(...werte) : v;
}
/** a public holiday's name (the engine names them in German) */
t.feiertag = (name) => (sprache === "en" && FEIERTAGE_EN[name]) || name;
/** a unit as shown: St → Stk / pcs */
t.einheit = (e) => (EINHEITEN[sprache] || {})[e] || e;

const EINHEITEN = { de: { St: "Stk" }, en: { St: "pcs" } };
const FEIERTAGE_EN = {
  "Neujahr": "New Year's Day", "Heilige Drei Könige": "Epiphany", "Internationaler Frauentag": "International Women's Day",
  "Karfreitag": "Good Friday", "Ostersonntag": "Easter Sunday", "Ostermontag": "Easter Monday", "Tag der Arbeit": "Labour Day",
  "Christi Himmelfahrt": "Ascension Day", "Pfingstsonntag": "Whit Sunday", "Pfingstmontag": "Whit Monday",
  "Fronleichnam": "Corpus Christi", "Mariä Himmelfahrt": "Assumption Day", "Weltkindertag": "World Children's Day",
  "Tag der Deutschen Einheit": "German Unity Day", "Reformationstag": "Reformation Day", "Allerheiligen": "All Saints' Day",
  "Buß- und Bettag": "Day of Repentance and Prayer", "1. Weihnachtstag": "Christmas Day", "2. Weihnachtstag": "Boxing Day",
  "Betriebsruhe": "Closure",
};

/** Version of the release (also in pyproject.toml and blender/bauablauf_addon/blender_manifest.toml). */
export const VERSION = "0.2.1";

const HILFE_DE = `
  <h3>So arbeitest du mit dem Bauablauf-Studio</h3>
  <h4>0 · Die Oberfläche</h4>
  <ul><li><b>Kopfleiste</b>: ☰ (Projekt öffnen, speichern unter, Zwischenstand speichern, Sprache, Einstellungen, Anleitung, Über), die Stationen als Reiter; rechts ↶ ↷ (<kbd>Strg+Z</kbd>/<kbd>Strg+Y</kbd>, auf jeder Station), Speichern (<kbd>Strg+S</kbd>), Präsentation (<kbd>Esc</kbd> zurück), Hell/Dunkel, Vollbild.</li>
  <li><b>Leisten</b>: links Modell-Gliederung, Szenarien, Ablage; rechts Eigenschaften, Hinweise (Modellprüfung, Konflikte), Anleitung (dort unten: Tipps an oder aus), Einstellungen (Darstellung: der Skin Standard, System OS, System MS oder Architekt, er ändert das Aussehen, nicht welche Teile es gibt und in welcher Ordnung; eigenes Logo für die linke Leiste; Gewerkfarben dieses Projekts, je Gewerk, das der Plan färbt, mit Farbfeld, Pipette und Zurücksetzen; nicht dabei sind Namen, die im vorgeschlagenen Plan nur von Zusatzvorgängen wie „Baustelle“ kommen, außer sie haben eine eigene Farbe; mit eigenem Terminplan zählt jeder Vorgang). Ein Symbol öffnet sein Fenster, das Schloss im Fensterkopf lässt das nächste darunter stapeln.</li>
  <li>Jedes Hauptfenster hat seine Werkzeuge im Kopf; Selteneres im Terminplan steht unter <b>…</b>. Die Kästen in der rechten Spalte klappen mit einem Klick auf ihre Überschrift auf und zu. Auf der Station Filme zeigt der Vollbild-Knopf im Fensterkopf die Bühne ohne die Spalten.</li></ul>
  <h4>1 · Modell und Vorschau</h4>
  <ul><li><b>▶</b> spielt den Bauablauf ab; der Regler oder ein Klick in einen Zeitstrahl setzt den Stichtag.</li>
  <li><b>Ansicht</b>: Gesamt, Schnitt (Fassade offen), jedes Geschoss als Grundriss-Schnitt, Collage. Abhangdecken und Glas sind durchsichtig.</li>
  <li><b>Farbe</b>: Status (grün = in Arbeit), Bauabschnitt, Gewerkgruppe, Gewerk (jedes Gewerk in seiner Gewerkfarbe wie im Linienplan, die Legende nennt die Gewerke des Modells). Maus: links drehen, rechts verschieben, Rad zoomen. Klick auf ein Bauteil wählt es und seinen Vorgang.</li></ul>
  <h4>2 · Bauabschnitte, Kolonnen, Kalender, Leistungswerte</h4>
  <ol><li>Vorschlag ★ nehmen oder andere Teilung wählen.</li>
  <li>Oder <b>✎ Schnittlinien zeichnen</b>: Draufsicht aufs unterste Geschoss, Richtung <b>│</b> / <b>─</b> (Taste <kbd>R</kbd>), <b>Klick</b> setzt eine Linie oder wählt sie, <b>Ziehen</b> verschiebt; ein Klick neben das Gebäude oder <kbd>Esc</kbd> hebt die Auswahl auf, <kbd>Esc</kbd> ohne Auswahl ist fertig. Maus und Tasten stehen hinter <b>?</b> in der Leiste.</li>
  <li>Löschen: eine Linie <b>anklicken</b> wählt sie (sie wird hervorgehoben), <kbd>Entf</kbd> oder <b>Linie löschen</b> löscht sie; ein <b>Rechtsklick</b> auf eine Linie löscht sie gleich. <kbd>Strg+Z</kbd> oder <b>↶</b> nimmt die letzte Linie zurück, auch nach „Fertig“.</li>
  <li>Umsehen beim Zeichnen: <b>rechts ziehen</b> dreht, das <b>Rad</b> zoomt, <b>mittlere Taste</b> oder <kbd>Umschalt</kbd> + rechts schiebt; <b>Draufsicht</b> sieht wieder senkrecht von oben. Neue Linien liegen dort, wo der Mauszeiger den Boden des untersten Geschosses trifft. Erdbau (Baugrube, Verfüllung) ist beim Zeichnen ausgeblendet, damit dieser Boden zu sehen ist; nach „Fertig“ ist er wieder da.</li>
  <li>Die Leiste zeigt Abschnitte, geschnittene Wände/Stützen je Geschoss und die Bauzeit.</li>
  <li><b>Arbeitskalender</b>: Bundesland für die gesetzlichen Feiertage (Vorgabe Berlin) oder „nur Mo–Fr“; dazu Schließzeiten wie Betriebsferien oder Weihnachten bis Neujahr. An diesen Tagen wird nicht gearbeitet, das Ende verschiebt sich.</li>
  <li><b>Leistungswerte</b>: Leistung je Kolonne und Arbeitstag, je Gewerk und Einheit (z. B. m²/Tag). Dauer = Menge ÷ Leistung ÷ Kolonnen. ↺ stellt die Vorgabe wieder her.</li></ol>
  <h4>3 · Terminplan (wie MS Project)</h4>
  <ul><li>Tabelle mit Gliederung (Sammelvorgänge), Balkendiagramm mit <b>kritischem Weg</b> (rot), Puffer, Basisplan (grau), Fortschritt. Feiertage und Schließzeiten sind schraffiert.</li>
  <li><b>Bearbeiten</b>: Zeile wählen, dann Zelle anklicken (oder Doppelklick). <b>Dauer</b> in Arbeitstagen; <b>Anfang</b> setzt „Anfang nicht früher als“ (📌);
  <b>Vorgänger</b> wie in MS Project: <code>12;15AA+2 T</code> (EA, AA, EE, AE, Abstand in Tagen); <b>% Abg.</b>.</li>
  <li>Im Diagramm <b>Balken ziehen</b> = verschieben, <b>rechtes Ende ziehen</b> = Dauer. ✎ markiert Handänderungen; <b>Änderungen verwerfen</b> nimmt alle zurück.</li>
  <li><b>+ Basisplan</b> speichert den Stand unter einem Namen (z. B. „Vertragsterminplan“, „Stand Monat 3“); die Auswahl daneben bestimmt, womit verglichen und was grau gezeichnet wird. <kbd>Strg+Z</kbd>/<kbd>Strg+Y</kbd> rückgängig/wiederholen.</li>
  <li>Export/Import <b>MS Project XML</b> (ProjectLibre, GanttProject, MS Project) mit dem Arbeitskalender; beim Import werden Dauern, Vorgänger, Einschränkungen, Ist-Daten und das Statusdatum übernommen.</li></ul>
  <h4>3a · Soll-Ist</h4>
  <ul><li>Spaltensatz <b>Soll-Ist</b>: Ist-Anfang, Ist-Ende, % oder <b>Ist-Menge</b> (z. B. 640 von 1.006 m²), Restdauer; dazu Basis-Ende, Abweichungen in Arbeitstagen und die <b>Ampel</b> (im Plan, verspätet, voraus, fertig). Filter <b>Verspätete Vorgänge</b>.</li>
  <li><b>Statusdatum</b> (im Terminplan unter <b>…</b>): bis zum Ende dieses Tages gilt das Ist. Nicht erledigte Arbeit wird danach neu geplant, Nachfolger, kritischer Weg und Bauende folgen. Ist-Daten nach dem Statusdatum werden abgelehnt.</li>
  <li><b>Ist-Daten importieren</b> (unter <b>…</b>): aus Excel einfügen oder CSV (Vorgang-Nr wie V012, Name oder Bauteil-GlobalId; Ist-Anfang; Ist-Ende; Menge/%), mit Vorschau.</li>
  <li>3D, Farbe <b>Soll/Ist</b>: Bauteile nach dem Stand am Stichtag. Bauteile anklicken (<kbd>Strg</kbd>+Klick für mehrere), dann <b>fertig am</b> oder <b>begonnen am</b>: das setzt die Ist-Daten der Vorgänge.</li></ul>
  <h4>3b · Tabelle wie in Excel</h4>
  <ul><li><b>Spalten …</b>: ein-/ausblenden, ordnen, Spaltensätze merken, <b>eigene Spalten</b> (Text, Zahl, Datum, Auswahl), z. B. Nachunternehmer. Breite am Rand des Spaltenkopfs ziehen.</li>
  <li>Zellen markieren (Klick, <kbd>Umschalt</kbd>+Klick oder Ziehen; Klick auf den Spaltenkopf = ganze Spalte), <kbd>Strg+C</kbd> kopiert für Excel, <kbd>Strg+V</kbd> fügt aus Excel ein, <kbd>Strg+D</kbd> füllt nach unten, <kbd>Entf</kbd> leert. Jedes Einfügen ist ein Schritt für <kbd>Strg+Z</kbd>.</li>
  <li>Mehrere Zeilen wählen und <b>Gemeinsam ändern</b> (Dauer, Ist-Daten, eigene Spalte …). <b>CSV</b> lädt die sichtbare Tabelle für Excel herunter.</li></ul>
  <h4>3c · Takt: Regeln, Taktplan, Linienplan, Konflikte, Auslastung</h4>
  <ul><li><b>Gewerkefolge (Regeln)</b>: Vorgänger, Art und Abstand je Gewerk, für alle Abschnitte und Geschosse auf einmal; Abstand in Arbeitstagen (AT) oder <b>Kalendertagen (KT)</b>, z. B. Estrich → Bodenbelag EA + 21 KT. Im Vorgänger-Feld geht auch <code>12+21 KT</code>. Spalte <b>Darüber</b>: der Vorgänger liegt so viele Geschosse höher im selben Abschnitt (höchstens im obersten, das ihn hat); so warten Fassade und Fenster eines Geschosses auf die Decke zwei Geschosse darüber, die obersten Geschosse auf die oberste Decke. Findet sie oben nichts (oberstes Geschoss, ein Geschoss ohne Fenster), gilt eine Regel am selben Ort für denselben Vorgänger allein; gibt es keine, wirkt die Regel über Geschosse am selben Ort, mit ihrer Art und ihrem Abstand. Ändern oder löschen wie jede Regel; „+ Regel“ legt sie mit einer Zahl unter „Darüber“ wieder an. In der Gliederung nach Kostengruppe wartet das Paket der Fenster auf das Paket, das diese Decke enthält; in der groben Stufe (KG 300 zweistellig) liegen Fenster und Wände in einem Paket, dort wirkt die Regel nicht. Ein Paket ist ein Vorgang: die Fenster warten auf das ganze Paket, auch auf die Dachdecke, wenn sie darin liegt.</li>
  <li><b>Taktplan</b> (Standard): Zeilen = Taktbereiche (Gebäude · Geschoss · Bauabschnitt, der erste unten), Spalten = Wochen; jedes Kästchen in der Gewerkfarbe, mehrere Gewerke als Streifen; so laufen die Gewerke als Treppe durch das Gebäude. Rot umrandet = zwei Gewerke gleichzeitig am selben Ort, die senkrechte Linie ist der Stichtag. Zeigen nennt Gewerk, Ort, Anfang und Ende, ein Klick wählt den Vorgang. Lange Projekte rollen waagerecht, die Orte bleiben stehen.</li>
  <li><b>Linienplan</b> (Umschalter <b>Taktplan · Linienplan</b> im Fensterkopf, der Browser merkt die Wahl): jedes Gewerk als Linie durch Abschnitte und Geschosse; rot hinterlegt = zwei Gewerke gleichzeitig am selben Ort. <b>Konflikte rot</b> gilt für beide Ansichten.</li>
  <li><b>Auslastung</b>: Kolonnen je Gewerk und Woche, rot umrandet = mehr Pakete als Kolonnen. <b>Konflikte</b> melden nur, sie ändern nichts; Klick springt hin.</li></ul>
  <h4>3d · Drucken und PDF</h4>
  <ul><li><b>Drucken …</b> im Terminplan unter <b>…</b>: A4, A3, A2 oder A1 quer, Zeitraum, Spalten, Titel; Kopf mit Stand, Statusdatum und Basisplan, Legende, Seitenzahlen. Im Druckdialog „Als PDF speichern“ und Ränder „keine“ wählen.</li></ul>
  <h4>4 · Mengen</h4>
  <ul><li>Nach LV-Position (aus dem IFC-Kostenplan), Gewerk, Kostengruppe, Geschoss, Bauabschnitt oder IFC-Klasse; aufklappen bis zum Bauteil mit Herkunft der Menge.</li>
  <li><b>Leistungsstand zum Stichtag</b>: wie viel bis zum gewählten Tag gebaut ist. Klick markiert die Bauteile im 3D. CSV-Export für Listen → LV.</li></ul>
  <h4>4a · Kosten</h4>
  <ul><li>Kosten je Vorgang = Menge seiner Bauteile × Einheitspreis. Preise: <b>LV-Studio</b> (lv.json, Auftragspreis) vor dem <b>IFC-Kostenplan</b> vor der eigenen <b>Preistabelle</b> (Positionen ohne Preis, Kennwerte je Gewerk oder Kostengruppe). Es sind keine Preise mitgeliefert; was keinen Preis hat, wird gezählt.</li>
  <li><b>S-Kurve</b>: Soll nach Basisplan, Soll aktuell, erbrachter Wert (aus den Ist-Daten), <b>Ist-Kosten</b> (Abschläge und Rechnungen je Los, OZ oder Vorgang). SPI und CPI zum Stichtag.</li>
  <li>Tabellen als CSV für Excel: Kostenverfolgung je Position, Vorgang, Los, Gewerk, KG; Mittelabfluss je Woche; <b>Leistungsmeldung</b> mit Los und OZ. Dieselben Tabellen schreibt das Blender-Add-on („Tabellen exportieren“) aus der Projektdatei.</li></ul>
  <h4>5 · Szenarien und Filme</h4>
  <ul><li><b>Szenario merken</b> (linke Leiste, Szenarien) legt den Stand in die Vergleichstabelle (Bauende, Kolonnen, Spitze, Kosten, Kostenkurve); Klick lädt ihn. Ist-Daten, Basispläne, Preise und eigene Spalten bleiben dabei.</li>
  <li><b>Automatisch variieren</b>: alle Kombinationen aus Bauabschnitten und Kolonnen durchrechnen; ★ = kürzeste Bauzeit mit der gleichmäßigsten Auslastung, „übernehmen“ setzt sie.</li>
  <li>Filme <b>im Browser</b> (schnell) oder als <b>Blender-Render-Auftrag</b> (.bat, volle Qualität).</li></ul>
  <h4>6 · Projekt speichern und öffnen</h4>
  <ul><li><b>Projekt speichern</b> (<kbd>Strg+S</kbd>) lädt eine Datei <code>*.bauablauf.json</code> herunter: Bauabschnitte, Takt, Kolonnen, Baubeginn, Änderungen an Vorgängen, Ist-Daten und Statusdatum, Basispläne, eigene Spalten und Spaltensätze, gemerkte Szenarien, Leistungswerte und Kalender.</li>
  <li><b>Zwischenstand speichern</b> (☰, <kbd>Strg+Umschalt+S</kbd>) lädt eine nummerierte Kopie als Sicherung herunter, etwa <code>Projekt Stand 03 2026-12-07.bauablauf.json</code>. Die Nummer zählt in der Projektdatei weiter, auch auf einem anderen Rechner; die Arbeitsdatei behält ihren Namen. Dieser Browser merkt sich die letzte Nummer je Arbeitsdatei: öffnest du einen älteren Zwischenstand, zählt die Nummer von der höchsten weiter, die er für diese Datei kennt, auch wenn dazwischen andere Dateien offen waren. Ein anderer Browser oder ein geleerter Speicher kennt nur die Nummer in der Datei; dort kann eine Nummer noch einmal vorkommen.</li>
  <li><b>Projekt öffnen</b> liest so eine Datei wieder ein (rückgängig machbar). Gehört sie zu einem anderen Modell, fragt das Studio nach. Ihr Name wird der Name, unter dem <b>Speichern</b> danach herunterlädt; bei einem Zwischenstand ohne „Stand NN Datum“, so schreibt Speichern wieder die Arbeitsdatei. <b>Projekt speichern unter …</b> schlägt weiter den Namen des Modells vor.</li>
  <li>Alles bleibt auf diesem Rechner: nichts wird ins Internet geschickt. Der Stand wird zusätzlich im Browser gemerkt.</li>
  <li><b>DE | EN</b> im Menü ☰ schaltet die Sprache um.</li></ul>
  <h4 id="hilfe-ueber">7 · Über diese Version</h4>
  <p><b>Bauablauf-Studio ${VERSION} (Beta)</b>, ein freies Freizeitprojekt von learn-by-making, Lizenz GPL-3.0-or-later. Fremde Bausteine: three.js (MIT), siehe NOTICE.</p>
  <p><b>Haftungshinweis:</b> Das Programm wird ohne Gewährleistung bereitgestellt. Terminpläne, Dauern, Mengen und Kosten sind rechnerische Vorschläge aus dem Modell und aus Demo-Annahmen (Leistungswerte, Preise). Sie ersetzen keine fachliche Planung und Prüfung. Prüfe jedes Ergebnis, bevor du es verwendest. Die Demo-Gebäude und alle Preise sind erfunden.</p>`;

const HILFE_EN = `
  <h3>How to work with Bauablauf-Studio</h3>
  <h4>0 · The interface</h4>
  <ul><li><b>Top bar</b>: ☰ (open project, save as, save checkpoint, language, settings, guide, about), the stations as tabs; on the right ↶ ↷ (<kbd>Ctrl+Z</kbd>/<kbd>Ctrl+Y</kbd>, on every station), save (<kbd>Ctrl+S</kbd>), presentation (<kbd>Esc</kbd> returns), light/dark, full screen.</li>
  <li><b>Bars</b>: on the left model outline, scenarios, files; on the right properties, notes (model check, conflicts), guide (at its bottom: tips on or off), settings (appearance: the skin Standard, System OS, System MS or Architekt, which changes how things look, not which parts there are or their order; your own logo for the left bar; this project's trade colours, each trade the plan colours, with a colour field, eyedropper and reset; left out are names that in the proposed plan come only from additional tasks such as „Baustelle“, unless they have an own colour; with an own schedule every task counts). A symbol opens its window; the lock in the window head lets the next one stack below.</li>
  <li>Each main window has its tools in the head; the rarer tools of the schedule are under <b>…</b>. The boxes in the right column fold and unfold with a click on their heading. On the station Filme the full-screen button in the window head shows the stage without the columns.</li></ul>
  <h4>1 · Model and preview</h4>
  <ul><li><b>▶</b> plays the construction sequence; the slider or a click into a timeline sets the cut-off date.</li>
  <li><b>View</b>: whole building, cutaway (façade open), every storey as a plan cut, collage. Suspended ceilings and glass are see-through.</li>
  <li><b>Colour</b>: status (green = in progress), construction section, trade group, trade (each trade in its trade colour as in the line-of-balance chart, the legend lists the model's trades). Mouse: left rotates, right pans, wheel zooms. Clicking an element selects it and its task.</li></ul>
  <h4>2 · Sections, crews, calendar, output rates</h4>
  <ol><li>Take the recommendation ★ or choose another split.</li>
  <li>Or <b>✎ Draw cut lines</b>: top view of the lowest storey, direction <b>│</b> / <b>─</b> (key <kbd>R</kbd>), <b>click</b> sets a line or picks it, <b>drag</b> moves; a click beside the building or <kbd>Esc</kbd> drops the pick, <kbd>Esc</kbd> without a pick is done. Mouse and keys are behind <b>?</b> in the toolbar.</li>
  <li>Deleting: <b>click</b> a line to pick it (it is highlighted), <kbd>Del</kbd> or <b>Delete line</b> deletes it; a <b>right click</b> on a line deletes it at once. <kbd>Ctrl+Z</kbd> or <b>↶</b> takes back the last line, also after “Done”.</li>
  <li>Looking around while drawing: <b>right drag</b> turns, the <b>wheel</b> zooms, the <b>middle button</b> or <kbd>Shift</kbd> + right pans; <b>Top view</b> looks straight down again. New lines lie where the pointer meets the floor of the lowest storey. Earthworks (excavation, backfill) are hidden while drawing so that this floor shows; after “Done” they are back.</li>
  <li>The bar shows the sections, walls/columns cut per storey and the duration.</li>
  <li><b>Working calendar</b>: German state for the public holidays (default Berlin) or "Mon–Fri only"; plus closures such as company holidays or Christmas to New Year. No work is done on these days, so the end moves.</li>
  <li><b>Output rates</b>: output per crew and working day, per trade and unit (e.g. m²/day). Duration = quantity ÷ rate ÷ crews. ↺ restores the default.</li></ol>
  <h4>3 · Schedule (like MS Project)</h4>
  <ul><li>Table with outline (summary tasks), bar chart with the <b>critical path</b> (red), float, baseline (grey), progress. Holidays and closures are shaded.</li>
  <li><b>Editing</b>: select a row, then click a cell (or double-click). <b>Duration</b> in working days; <b>Start</b> sets "start no earlier than" (📌);
  <b>Predecessors</b> as in MS Project: <code>12;15SS+2 d</code> (FS, SS, FF, SF, lag in days); <b>% compl.</b>.</li>
  <li>In the chart, <b>drag a bar</b> to move it, <b>drag its right end</b> to change the duration. ✎ marks manual changes; <b>Discard changes</b> takes them all back.</li>
  <li><b>+ Baseline</b> saves the current state under a name (e.g. "Contract programme", "Month 3"); the list next to it decides what is compared and drawn in grey. <kbd>Ctrl+Z</kbd>/<kbd>Ctrl+Y</kbd> undo/redo.</li>
  <li>Export/import <b>MS Project XML</b> (ProjectLibre, GanttProject, MS Project) with the working calendar; import takes over durations, predecessors, constraints, actuals and the status date.</li></ul>
  <h4>3a · Planned and actual</h4>
  <ul><li>Column set <b>Planned/actual</b>: actual start, actual finish, % or <b>actual quantity</b> (e.g. 640 of 1,006 m²), remaining duration; plus baseline finish, variances in working days and the <b>traffic light</b> (on time, late, ahead, done). Filter <b>Late tasks</b>.</li>
  <li><b>Status date</b> (in the schedule under <b>…</b>): up to the end of this day the actuals hold. Unfinished work is rescheduled after it; successors, the critical path and the end follow. Actuals after the status date are refused.</li>
  <li><b>Import actuals</b> (under <b>…</b>): paste from Excel or a CSV (task ID like V012, name or element GlobalId; actual start; actual finish; quantity/%), with a preview.</li>
  <li>3D, colour <b>Planned/actual</b>: elements by their state at the cut-off date. Click elements (<kbd>Ctrl</kbd>+click for more), then <b>finished on</b> or <b>started on</b>: this sets the tasks' actuals.</li></ul>
  <h4>3b · A table like Excel</h4>
  <ul><li><b>Columns …</b>: show/hide, order, remember column sets, <b>own columns</b> (text, number, date, choice), e.g. subcontractor. Drag the edge of a column header for its width.</li>
  <li>Select cells (click, <kbd>Shift</kbd>+click or drag; a click on the column header = the whole column), <kbd>Ctrl+C</kbd> copies for Excel, <kbd>Ctrl+V</kbd> pastes from Excel, <kbd>Ctrl+D</kbd> fills down, <kbd>Del</kbd> clears. Each paste is one step for <kbd>Ctrl+Z</kbd>.</li>
  <li>Select several rows and <b>Edit together</b> (duration, actuals, own column …). <b>CSV</b> downloads the visible table for Excel.</li></ul>
  <h4>3c · Takt: rules, takt plan, line of balance, conflicts, crew load</h4>
  <ul><li><b>Trade sequence (rules)</b>: predecessor, type and lag per trade, for all sections and storeys at once; lag in working days (wd) or <b>calendar days (cd)</b>, e.g. screed → floor finish FS + 21 cd. The predecessor cell also takes <code>12+21 cd</code>. Column <b>Above</b>: the predecessor lies that many storeys higher in the same section (at most on the top storey that has it); so the façade and windows of a storey wait for the slab two storeys above, the top storeys for the top slab. Where it finds nothing above (top storey, a storey without windows), a same-spot rule for the same predecessor applies alone; without one, the rule over storeys acts on the spot with its own type and lag. Change or delete it like any rule; „+ Rule“ with a number under „Above“ adds it again. By cost group the windows' package waits for the package that holds that slab; at the coarse level (two-digit cost groups) windows and walls share a package and the rule has no effect. A package is one task: the windows wait for the whole package, the roof slab too if it lies in it.</li>
  <li><b>Takt plan</b> (default): rows = takt areas (building · storey · section, the first at the bottom), columns = weeks; each box in the trade colour, several trades as stripes; so the trades run as a stair through the building. Red frame = two trades at the same spot at the same time, the vertical line is the cut-off date. Pointing names trade, spot, start and end, a click selects the task. Long projects scroll sideways, the spots stay in place.</li>
  <li><b>Line of balance</b> (switch <b>Takt plan · Line of balance</b> in the window head, the browser keeps the choice): each trade as a line through sections and storeys; red = two trades at the same spot at the same time. <b>Conflicts in red</b> applies to both views.</li>
  <li><b>Crew load</b>: crews per trade and week, red frame = more packages than crews. <b>Conflicts</b> only report, they change nothing; a click jumps there.</li></ul>
  <h4>3d · Print and PDF</h4>
  <ul><li><b>Print …</b> in the schedule under <b>…</b>: A4, A3, A2 or A1 landscape, period, columns, title; header with date, status date and baseline, legend, page numbers. In the print dialog choose "Save as PDF" and margins "none".</li></ul>
  <h4>4 · Quantities</h4>
  <ul><li>By bill-of-quantities position (from the IFC cost schedule), trade, cost group, storey, section or IFC class; expand down to the element with the source of its quantity.</li>
  <li><b>Progress at the cut-off date</b>: how much is built by the chosen day. A click marks the elements in 3D. CSV export for lists → bill of quantities.</li></ul>
  <h4>4a · Costs</h4>
  <ul><li>Cost per task = quantity of its elements × unit price. Prices: <b>LV-Studio</b> (lv.json, awarded price) before the <b>IFC cost schedule</b> before your own <b>price table</b> (items without a price, benchmarks per trade or cost group). No prices are bundled; whatever has no price is counted.</li>
  <li><b>S-curve</b>: planned after the baseline, planned now, earned value (from the actuals), <b>actual cost</b> (payments and invoices per lot, item or task). SPI and CPI at the cut-off date.</li>
  <li>Tables as CSV for Excel: cost tracking per item, task, lot, trade, cost group; cash flow per week; <b>progress report</b> with lot and item. The Blender add-on writes the same tables from the project file ("Export tables").</li></ul>
  <h4>5 · Scenarios and films</h4>
  <ul><li><b>Remember scenario</b> (left bar, scenarios) puts the current state into the comparison table (end, crews, peak, cost, cost curve); a click loads it. Actuals, baselines, prices and own columns stay.</li>
  <li><b>Vary automatically</b>: plan every combination of sections and crews; ★ = shortest duration with the steadiest load, "take over" sets it.</li>
  <li>Films <b>in the browser</b> (fast) or as a <b>Blender render job</b> (.bat, full quality).</li></ul>
  <h4>6 · Save and open a project</h4>
  <ul><li><b>Save project</b> (<kbd>Ctrl+S</kbd>) downloads a file <code>*.bauablauf.json</code>: sections, takt, crews, start date, task changes, actuals and status date, baselines, own columns and column sets, remembered scenarios, output rates and calendar.</li>
  <li><b>Save checkpoint</b> (☰, <kbd>Ctrl+Shift+S</kbd>) downloads a numbered copy as a backup, e.g. <code>Project Stand 03 2026-12-07.bauablauf.json</code>. The number counts on in the project file, also on another computer; the working file keeps its name. This browser remembers the last number per working file: if you open an older checkpoint, the number counts on from the highest it knows for that file, also when other files were open in between. Another browser or a cleared storage knows only the number in the file; there a number can come again.</li>
  <li><b>Open project</b> reads such a file back (can be undone). If it belongs to another model, the studio asks first. Its name becomes the name <b>Save</b> downloads under from then on; for a checkpoint without „Stand NN date“, so saving writes the working file again. <b>Save project as …</b> still proposes the model's name.</li>
  <li>Everything stays on this computer: nothing is sent over the internet. The state is also kept in the browser.</li>
  <li><b>DE | EN</b> in the ☰ menu switches the language.</li></ul>
  <h4 id="hilfe-ueber">7 · About this version</h4>
  <p><b>Bauablauf-Studio ${VERSION} (beta)</b>, a free spare-time project by learn-by-making, licence GPL-3.0-or-later. Third-party parts: three.js (MIT), see NOTICE.</p>
  <p><b>Disclaimer:</b> the program comes without any warranty. Schedules, durations, quantities and costs are calculated proposals from the model and from demo assumptions (output rates, prices). They do not replace professional planning and checking. Check every result before you use it. The demo buildings and all prices are fictional.</p>`;

export const TEXTE = {
  de: {
    // core and engine messages
    "szenario.name": (n) => `Szenario ${n}`,
    "fehler.zyklus": (liste) => `Zyklus in den Vorgängern: ${liste} …`,
    "fehler.xml": "Keine gültige XML-Datei",
    "fehler.xmlFremd": "Die Datei enthält keine Vorgänge aus Bauablauf-Studio (Notiz „bauablauf:…“ fehlt).",
    "projekt.keinJson": "Die Datei ist keine JSON-Datei.",
    "projekt.istPlan": "Das ist ein Plan-Export (bauablauf-plan/1), keine Projektdatei. Projektdateien heißen *.bauablauf.json.",
    "projekt.keinFormat": "Die Datei ist keine Bauablauf-Projektdatei (Format bauablauf-projekt fehlt).",
    "projekt.neuer": (v) => `Die Projektdatei hat das neuere Format ${v}. Bitte eine neuere Fassung des Studios verwenden.`,
    "projekt.ohneZustand": "Die Projektdatei enthält keinen Planungsstand.",
    "projekt.abwProjekt": (datei, hier) => `Projekt in der Datei: „${datei}“, hier: „${hier}“`,
    "projekt.abwIfc": (datei, hier) => `IFC-Datei in der Datei: ${datei}, hier: ${hier}`,
    "projekt.abwElemente": (datei, hier) => `Bauteile in der Datei: ${datei}, hier: ${hier}`,
    "projekt.planFehler": "Mit dem Stand aus der Datei lässt sich kein Plan rechnen; nichts geändert.",

    // key figures
    "kz.bauzeit": "Bauzeit", "kz.wochen": "Wochen", "kz.abschnitte": "Abschnitte", "kz.vorgaenge": "Vorgänge",
    "kz.kritisch": "kritisch", "kz.bauteile": "Bauteile",

    // sections
    "ab.viertel": "4 Viertel",
    "ab.anzahl": (k) => `${k} ${k === 1 ? "Abschnitt" : "Abschnitte"}`,
    "ab.geschnitten": (n) => `${n} geschn./Gesch.`,
    "ab.eigene": "✎ eigene Schnittlinien",
    "ab.schnitt": "Schnitt",
    "ab.zeichnen": "✎ Schnittlinien zeichnen",
    "ab.reihenfolge": "Takt-Reihenfolge", "ab.geschossweise": "geschossweise", "ab.abschnittsweise": "abschnittsweise",
    "ab.gliederung": "Gliederung", "ab.gl.vergabe": "nach Vergabeeinheit", "ab.gl.kg": "nach Kostengruppe (grob)", "ab.gl.gewerk": "nach Gewerk",
    "ab.kgEbene": "Kostengruppen-Ebene", "ab.kg3": "3. Ebene (331, 332 …)", "ab.kg2": "2. Ebene (330, 340 …)",
    "ab.glHinweis": "Nach Vergabeeinheit: ein Vorgang je Arbeitsschritt und Vergabeeinheit (VOB/C), aus dem Bauteilkatalog. Nach Kostengruppe: ein grober Vorgang je Kostengruppe (DIN 276). Ist-Werte, eigene Änderungen und Basispläne gehören zu einer Gliederung und bleiben beim Wechsel für sie aufbewahrt.",
    "gl.vergabe": "nach Vergabeeinheit", "gl.kg": "nach Kostengruppe", "gl.gewerk": "nach Gewerk",
    "gl.warnung": (alt) => `Die Gliederung ist gewechselt, die Vorgänge sind neu. Ist-Werte, eigene Änderungen, Basispläne und Werte eigener Spalten der Gliederung „${alt}“ sind aufbewahrt und kommen zurück, wenn Sie zurückwechseln. Rückgängig mit Strg+Z.`,
    "mp.titel": (n) => `Modellprüfung: ${n} Bauteile mit unsicherer Zuordnung`, "mp.keine": "Modellprüfung: jedes Bauteil ist sicher zugeordnet.",
    "mp.niedrig": "niedrig", "mp.mittel": "mittel", "mp.ohneTyp": "ohne Bauteiltyp",
    "mp.zeile": (n, typ) => `${n} × ${typ}`, "mp.waehlen": "Klick wählt die Bauteile in 3D.",
    "ab.baubeginn": "Baubeginn",
    "ab.hinweis": "★ Vorschlag: Takt-Fläche um 550 m² je Abschnitt und Geschoss, wenige Wände und Stützen geschnitten. <b>geschossweise</b>: BA1, BA2 … je Geschoss; <b>abschnittsweise</b>: BA1 durch alle Geschosse.",
    "kol.hinweis": "Mehr Kolonnen = kürzere Vorgänge und mehr parallele Arbeit im Takt.",

    // output rates
    "lw.zuruecksetzen": "Vorgabe für dieses Gewerk wiederherstellen",
    "lw.vorgabe": (v) => `Vorgabe ${v}`,
    "lw.einheit": (e) => `${e}/Tag`,
    "lw.alle": "Alle Leistungswerte auf Vorgabe",
    "lw.hinweis": "Leistung je Kolonne und Arbeitstag. Dauer eines Vorgangs = Menge ÷ Leistung ÷ Kolonnen, aufgerundet auf ganze Tage. Die Vorgaben sind Annahmen für die Demo, keine Normwerte.",

    // calendar
    "kal.land": "Feiertage", "kal.nurMoFr": "keine (nur Mo–Fr)",
    "kal.frei": (n) => `${n} freie Werktage im Bauzeitraum`,
    "kal.keine": "keine",
    "kal.schliesszeiten": "Schließzeiten (Betriebsferien)",
    "kal.entfernen": "Schließzeit entfernen",
    "kal.keineSchliess": "keine",
    "kal.von": "von", "kal.bis": "bis", "kal.name": "Bezeichnung", "kal.namePlatzhalter": "z. B. Betriebsferien",
    "kal.hinzufuegen": "+ Schließzeit",
    "kal.weihnachten": "+ Weihnachten–Neujahr",
    "kal.weihnachtenName": "Weihnachten bis Neujahr",
    "kal.betriebsruhe": "Betriebsruhe",
    "kal.hinweis": "Gearbeitet wird Mo–Fr, außer an den gesetzlichen Feiertagen des Bundeslands und in den Schließzeiten. Dauern bleiben Arbeitstage; das Ende verschiebt sich.",

    // scenarios, films
    "sz.loeschen": "Szenario löschen", "sz.merken": "Szenario merken", "sz.szenario": "Szenario", "sz.ba": "BA",
    "sz.kol": "Kol.", "sz.ende": "Ende", "sz.wo": "Wo.", "sz.aktuell": "aktuell", "sz.hinweis": "Klick auf eine Zeile lädt das Szenario.",
    "fi.laenge": "Länge [s]", "fi.aufloesung": "Auflösung", "fi.browser": "Im Browser aufnehmen", "fi.auftrag": "Blender-Render-Auftrag",
    "fi.hinweis": "<b>Im Browser</b>: schnell, wie die Vorschau (MP4, sonst WebM). <b>Blender-Render-Auftrag</b>: Plan + <code>.bat</code> herunterladen, beide im selben Ordner lassen, .bat doppelklicken: Bonsai rendert in voller Qualität.",
    "fi.ohne3d": "Die Aufnahme braucht eine 3D-Ansicht im Layout.",
    "fi.keineAnsicht": "Bitte mindestens eine Ansicht wählen.",
    "fi.fertig": (n, endung) => `Fertig: ${n} Film(e) als .${endung} heruntergeladen.`,
    "fi.auftragFertig": "Plan und .bat heruntergeladen. Beide im selben Ordner lassen und die .bat doppelklicken.",

    // project file
    "pj.speichern": "Projekt speichern", "pj.speichernTitel": "Ganzen Planungsstand als Datei *.bauablauf.json herunterladen (Strg+S)",
    "pj.oeffnen": "Projekt öffnen", "pj.speichernUnter": "Projekt speichern unter …", "pj.speichernUnterTitel": "Den Planungsstand unter einem eigenen Dateinamen herunterladen", "pj.speichernUnterFrage": "Dateiname (ohne .bauablauf.json):", "pj.oeffnenTitel": "Projektdatei *.bauablauf.json öffnen (rückgängig machbar)",
    "pj.anderesModell": "Diese Projektdatei gehört zu einem anderen Modell:",
    "pj.trotzdem": "Trotzdem öffnen? Vorgänge, die es hier nicht gibt, werden übergangen.",
    "pj.geoeffnet": (name, n) => `Projekt „${name}“ geöffnet${n ? `, ${n} Szenario(s)` : ""}. Strg+Z nimmt es zurück.`,
    "pj.nichtGeoeffnet": "Projekt nicht geöffnet.",
    "pj.zwischenstand": "Zwischenstand speichern", "pj.zwischenstandTitel": "Eine nummerierte Kopie des Planungsstands als Sicherung herunterladen; die Arbeitsdatei bleibt (Strg+Umschalt+S)",
    "pj.zwischenstandGespeichert": (name) => `Zwischenstand gespeichert: ${name} (im Download-Ordner).`,
    "pj.gespeichert": (name) => `Gespeichert: ${name} (im Download-Ordner).`,

    // schedule
    "tp.typ.EA": "EA", "tp.typ.AA": "AA", "tp.typ.EE": "EE", "tp.typ.AE": "AE",
    "q.keinPlan": "Das Modell enthält keinen Terminplan.", "q.skizze": "Skizze", "q.eigen": "aus dem Modell",
    "q.warnung": (alt) => `Der Terminplan ist gewechselt, die Vorgänge sind andere. Ist-Werte, eigene Änderungen, Basispläne und Werte eigener Spalten des Terminplans „${alt}“ sind aufbewahrt und kommen zurück, wenn Sie zurückwechseln. Rückgängig mit Strg+Z.`,
    "q.nurSkizze": "Gehört zur Skizze. Der Terminplan kommt jetzt aus dem Modell, mit dessen Vorgängen, Dauern und Verknüpfungen.",
    "tp.quelle": "Terminplan", "tp.q.skizze": "Skizze", "tp.q.modell": (n) => `aus dem Modell (${n} Vorgänge)`,
    "tp.quelleTitel": "Skizze: die App plant die Vorgänge aus den Bauteilen und ihren Annahmen. Aus dem Modell: der Terminplan, den das IFC selbst trägt (IfcWorkSchedule), mit seinen Vorgängen, Dauern und Verknüpfungen.",
    "tp.ohneVorgang": (n) => `${n} Bauteile ohne Vorgang`, "tp.gl.modell": "wie im Modell",
    "tp.gliederung": "Gliederung",
    "tp.gl.abschnitt": "Bauabschnitt › Geschoss", "tp.gl.geschoss": "Geschoss › Bauabschnitt", "tp.gl.gewerk": "Gewerk › Bauabschnitt", "tp.gl.flach": "ohne Gliederung",
    "tp.gl.geschossVe": "Geschoss › Vergabeeinheit", "tp.gl.ve": "Vergabeeinheit › Geschoss", "tp.gl.ohneVe": "ohne Vergabeeinheit",
    "tp.filter": "Filter", "tp.f.alle": "Alle Vorgänge", "tp.f.kritisch": "Kritische Vorgänge", "tp.f.geaendert": "Geänderte Vorgänge",
    "tp.f.auswahl": "Ausgewählte", "tp.f.laufend": "Laufend am Stichtag",
    "tp.suchen": "Suchen …", "tp.suchenTitel": "Vorgänge suchen",
    "tp.zoom": "Zoom", "tp.z.tage": "Tage", "tp.z.wochen": "Wochen", "tp.z.monate": "Monate",
    "tp.balken": "Balken", "tp.b.kritisch": "Kritischer Weg", "tp.b.abschnitt": "Bauabschnitt", "tp.b.gruppe": "Gewerkgruppe",
    "tp.kolonnen": "Kolonnen-Folgen",
    "tp.aufTitel": "Alle Gliederungsebenen aufklappen", "tp.zuTitel": "Alle zuklappen",
    "tp.undo": "Rückgängig (Strg+Z)", "tp.redo": "Wiederholen (Strg+Y)",
    "tp.basisWeg": "Basisplan löschen",
    "tp.reset": "Änderungen verwerfen", "tp.resetTitel": "Alle Änderungen an Vorgängen verwerfen",
    "tp.import": "Import (.xml)",
    "tp.h.nr": "Nr.", "tp.h.indTitel": "Indikatoren", "tp.h.name": "Vorgangsname", "tp.h.dauer": "Dauer", "tp.h.anfang": "Anfang",
    "tp.h.ende": "Ende", "tp.h.vor": "Vorgänger", "tp.h.puffer": "Puffer", "tp.h.pufferTitel": "Gesamtpuffer in Arbeitstagen",
    "tp.h.abg": "% Abg.", "tp.h.bauteile": "Bauteile",
    "tp.griff": "Ziehen: Breite von Tabelle und Diagramm ändern",
    "tp.t": "T",
    "tp.vorUnklar": (teil) => `„${teil}“ verstehe ich nicht. Beispiel: 12;15AA+2 T`,
    "tp.vorKeinVorgang": (n) => `Nr. ${n} ist kein Vorgang (Sammelvorgänge können keine Vorgänger sein).`,
    "tp.vonHand": "von Hand geändert",
    "tp.einschr": (d) => `Einschränkung: Anfang nicht früher als ${d}`,
    "tp.einschrLv": (d, los, z, n) => `Anfang nicht früher als ${d} — aus LV-Studio: ${los}${z ? `, Zuschlag ${z}` : ""}${n != null ? ` + ${n} Tage Vorlauf` : ""}`,
    "tp.fb": "Frühester Beginn …", "tp.fbTitel": "Datei lvstudio-fruehester-beginn/1 aus LV-Studio lesen: je Los Zuschlag + Vorlauf als „Anfang nicht früher als“",
    "tp.fbWeg": "Frühesten Beginn aus LV-Studio entfernen",
    "tp.fbGelesen": (l, v, s, o) => `${l} ${l === 1 ? "Los" : "Lose"} aus LV-Studio: ${v} ${v === 1 ? "Vorgang" : "Vorgänge"} mit „Anfang nicht früher als“, ${s} ${s === 1 ? "Vorgang beginnt" : "Vorgänge beginnen"} dadurch später (mit Nachfolgern)${o.length ? `; ohne Vorgang: ${o.join(", ")}` : ""}.`,
    "fb.format": (f) => `Erwartet wird „Frühester Beginn“ von LV-Studio (lvstudio-fruehester-beginn/1), die Datei hat „${f}“.`,
    "fb.leer": "Die Datei nennt kein Los mit einem Datum „nicht vor“.",
    "tp.kolonneAuf": (liste) => `Zusätzlich Kolonnen-Folge auf Nr. ${liste}`,
    "tp.mehrTitel": "Weitere Werkzeuge: Statusdatum und Basisplan, Spalten, Import und Export, Drucken, Zusatzvorgänge", "tp.zusatz": "Zusatzvorgänge …", "tp.zusatzTitel": "Vorgänge ohne Bauteile: Baustelleneinrichtung, Gerüst, Endreinigung, Abnahme — an- und ausschalten, Dauer ändern",
    "tp.gl.zusatz": "Zusatzvorgänge", "tp.teil.boden": "Decke darunter",
    "zu.titel": "Zusatzvorgänge (ohne Bauteile)",
    "zu.hinweis": "Sie stehen im Gantt und im kritischen Weg, aber nicht im 3D-Modell. „Gerüst aufbauen“ wächst Geschoss für Geschoss mit dem Rohbau; seine Dauer ist der Nachlauf nach dem obersten Geschoss. „Gerüst vorhalten“ reicht vom Ende des Aufbaus bis zum Beginn des Abbaus. Ein Vorgang, dessen Lage keine Vorgänge findet (keine Fassade: kein Gerüst), fällt weg.",
    "zu.h.an": "An", "zu.h.name": "Vorgang", "zu.h.gewerk": "Ausführung", "zu.h.dauer": "Dauer (AT)", "zu.h.anker": "Lage im Plan", "zu.h.oz": "LV-Positionen (OZ)",
    "zu.ozTitel": "Positionen, deren Wert dieser Vorgang erbringt, z. B. 07.01.0010; mehrere mit ; trennen",
    "zu.anker.start": "zu Beginn", "zu.anker.ende": "am Ende",
    "zu.anker.vor": (g) => `vor ${g}, nach dem Rohbau des obersten Geschosses`, "zu.anker.nach": (g) => `nach ${g}`,
    "zu.anker.mit": (g) => `mit ${g}, Geschoss für Geschoss`, "zu.nachlauf": "Nachlauf nach dem obersten Geschoss (AT): letzter Hub, Seitenschutz oben",
    "zu.anker.zwischen": (a, b) => `vom Ende von ${a} bis zum Beginn von ${b}`,
    "zu.folgt": "aus dem Plan", "zu.nichtImPlan": "nicht im Plan (keine passenden Vorgänge)",
    "zu.zuruecksetzen": "Vorgabe wiederherstellen", "zu.fertig": "Fertig",
    "zu.id": (id) => `„${id}“ ist keine gültige Kennung (Buchstaben, Ziffern, - und _).`,
    "zu.anker": (a) => `„${a}“ ist keine gültige Lage im Plan (start, ende, vor:Gewerk, nach:Gewerk, mit:Gewerk, zwischen:id,id).`,
    "tp.dauerMin": "Dauer in Arbeitstagen, mindestens 1.",
    "tp.einschrGesetzt": (d) => `Einschränkung gesetzt: Anfang nicht früher als ${d}. Leeren entfernt sie.`,
    "tp.monate": ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"],
    "tp.kw": "KW",
    "tp.stichtag": (d) => `Stichtag ${d}`,
    "tp.balkenTitel": (name, a, e, dauer, puffer) => `${name}\n${a} – ${e} · ${dauer} AT · Puffer ${puffer} AT\nZiehen: verschieben · rechtes Ende: Dauer`,
    "tp.verschoben": (gewerk, d) => `„${gewerk}“: Anfang nicht früher als ${d}. Früher geht nur, wenn die Vorgänger es zulassen.`,
    "tp.verworfen": "Alle Änderungen an Vorgängen verworfen.",
    "tp.importiert": (a, b) => `${a} Vorgänge erkannt, ${b} mit Änderungen übernommen.`,

    // Soll-Ist: actuals, status date, baselines, variances
    "bp.name": (n) => `Basisplan ${n}`,
    "ist.datum": (d) => `„${d}“ ist kein Datum. Beispiel: 12.04.2027 oder 2027-04-12`,
    "ist.keineMenge": "Dieser Vorgang hat keine Menge; bitte % eingeben.",
    "ist.menge": (g, e) => `Menge zwischen 0 und ${g} ${e}.`,
    "ist.prozent": "% abgeschlossen zwischen 0 und 100.",
    "ist.rest": "Restdauer in Arbeitstagen, 0 oder mehr.",
    "ist.nachStatus": (d, s) => `${d} liegt nach dem Statusdatum ${s}. Ist-Daten gibt es nur bis zum Statusdatum.`,
    "ist.vorBeginn": (d, s) => `${d} liegt vor dem Baubeginn ${s}.`,
    "ist.endeVorAnfang": (e, a) => `Ist-Ende ${e} liegt vor dem Ist-Anfang ${a}.`,
    "ist.unbekannt": (s) => `Den Vorgang ${s} gibt es nicht.`,
    "ist.import.unbekannt": (x) => `„${x}“: kein Vorgang (ID, Name) und kein Bauteil (GlobalId) gefunden.`,
    "ist.import.leer": "Keine Ist-Daten in dieser Zeile.",
    "ist.import.elementDatum": "Für ein Bauteil bitte Ist-Anfang oder Ist-Ende angeben.",
    "ist.kurz.offen": "nicht begonnen", "ist.kurz.ab": (d) => `ab ${d}`, "ist.kurz.fertig": (a, e) => `${a} – ${e} fertig`,
    "ist.kurz.rest": (n) => `Rest ${n} T`,
    "ampel.fertig": "fertig", "ampel.verspaetet": "verspätet", "ampel.verschoben": "verschoben (Folge)", "ampel.voraus": "voraus", "ampel.plan": "im Plan", "ampel.offen": "nicht begonnen",
    "feld.typUnbekannt": (t) => `Unbekannter Spaltentyp „${t}“.`,
    "feld.name": (n) => `Spalte ${n}`,
    "feld.unbekannt": (id) => `Die Spalte ${id} gibt es nicht.`,
    "feld.keineOption": (w, liste) => `„${w}“ ist keine Auswahl dieser Spalte (${liste || "keine"}).`,
    "feld.typ.text": "Text", "feld.typ.zahl": "Zahl", "feld.typ.datum": "Datum", "feld.typ.auswahl": "Auswahl",
    "tab.datumUnklar": (x) => `„${x}“ ist kein Datum. Beispiel: 12.04.2027`,
    "tab.zahlUnklar": (x) => `„${x}“ ist keine Zahl.`,
    "tab.nichtBearbeitbar": (n) => `Die Spalte „${n}“ wird berechnet und lässt sich nicht bearbeiten.`,
    "tab.satzName": "Bitte einen eigenen Namen für den Spaltensatz angeben (nicht „standard“ oder „sollist“).",
    "tab.eigeneSpalte": (typ) => `Eigene Spalte (${typ})`,
    "tp.h.ampelTitel": "Ampel: im Plan, verspätet, voraus, fertig (gegen den Basisplan)", "tp.h.id": "ID",
    "tp.h.idTitel": "Feste Vorgangsnummer, z. B. für den Import von Ist-Daten", "tp.h.gewerk": "Gewerk", "tp.h.geschoss": "Geschoss",
    "tp.h.abschnitt": "Bauabschnitt", "tp.h.anfangTitel": "Bearbeiten setzt „Anfang nicht früher als“",
    "tp.h.menge": "Ist-Menge", "tp.h.mengeTitel": "Erbrachte Menge von der Gesamtmenge, in der Haupteinheit des Vorgangs",
    "tp.h.istAnfang": "Ist-Anfang", "tp.h.istEnde": "Ist-Ende", "tp.h.rest": "Rest", "tp.h.restTitel": "Restdauer in Arbeitstagen",
    "tp.h.basisAnfang": "Basis-Anfang", "tp.h.basisEnde": "Basis-Ende",
    "tp.h.abwAnfang": "Abw. Anf.", "tp.h.abwEnde": "Abw. Ende", "tp.h.abwDauer": "Abw. Dauer",
    "tp.h.abwTitel": "Abweichung gegen den Basisplan in Arbeitstagen (+ = später/länger)",
    "tp.f.verspaetet": "Verspätete Vorgänge", "tp.f.fertig": "Fertige Vorgänge", "tp.f.begonnen": "Begonnen, nicht fertig",
    "tp.b.sollist": "Soll/Ist (Ampel)",
    "tp.sucheIn": "in", "tp.sucheAlle": "allen Spalten",
    "tp.status": "Statusdatum", "tp.statusTitel": "Stand der Ist-Daten (Ende dieses Tages). Nicht erledigte Arbeit wird danach neu geplant; kritischer Weg und Bauende folgen.",
    "tp.statusStichtag": "= Stichtag", "tp.statusStichtagTitel": "Statusdatum auf den Stichtag (roter Strich) setzen",
    "tp.statusWeg": "Statusdatum entfernen", "tp.statusLinie": (d) => `Statusdatum ${d}`,
    "tp.basisplan": "Basisplan", "tp.basisKeiner": "— kein Vergleich", "tp.basisNeu": "+ Basisplan",
    "tp.basisNeuTitel": "Aktuellen Plan als (weiteren) Basisplan speichern, z. B. „Vertragsterminplan“",
    "tp.basisFrage": "Name des Basisplans (gleicher Name ersetzt ihn)", "tp.basisVorschlag": (d) => `Stand ${d}`,
    "tp.basisGespeichert": (n) => `Basisplan „${n}“ gespeichert: graue Balken und Abweichungen beziehen sich ab jetzt darauf.`,
    "tp.basisLoeschenFrage": (n) => `Basisplan „${n}“ löschen?`,
    "tp.spalten": "Spalten …", "tp.spaltenTitel": "Spalten ein- und ausblenden, ordnen, eigene Spalten anlegen",
    "tp.satz": "Spalten", "tp.satz.standard": "Standard", "tp.satz.sollist": "Soll-Ist",
    "tp.gemeinsam": "Gemeinsam ändern …", "tp.gemeinsamTitel": "Einen Wert für alle ausgewählten Vorgänge setzen (Strg+Klick, Umschalt+Klick wählt mehrere)",
    "tp.istImport": "Ist-Daten importieren …", "tp.istImportTitel": "Ist-Daten aus Excel (einfügen) oder einer CSV-Datei übernehmen, mit Vorschau",
    "tp.csv": "CSV", "tp.csvTitel": "Sichtbare Tabelle als CSV für Excel herunterladen",
    "tp.kopiert": (z, s) => `${z} × ${s} Zellen kopiert (für Excel).`,
    "tp.eingefuegt": (n, u) => `${n} Zellen eingefügt${u ? `, ${u} berechnete übersprungen` : ""}. Strg+Z nimmt alles zurück.`,
    "tp.einfuegenFehler": (n, m) => `${n} Zellen nicht übernommen, z. B.: ${m}`,
    "tp.ausgefuellt": (n) => `${n} Zellen nach unten ausgefüllt.`, "tp.geleert": (n) => `${n} Zellen geleert.`,
    "tp.zurueckgenommen": "Das ergäbe einen Zyklus in den Vorgängern; nichts geändert.",
    "tp.kopfTitel": (lang) => `${lang ? lang + "\n" : ""}Klick: ganze Spalte wählen · ⇅ sortieren · rechten Rand ziehen: Breite`,
    "tp.sortieren": "Sortieren",
    "tp.importiertIst": (a, b, c) => `${a} Vorgänge erkannt, ${b} mit Änderungen, ${c} mit Ist-Daten übernommen.`,
    "sp.titel": "Spalten der Tabelle", "sp.hoch": "nach oben", "sp.runter": "nach unten",
    "sp.hinweis": "Haken = sichtbar. Ziehen oder ↑↓ ordnet. Die Breite zieht man am rechten Rand des Spaltenkopfs. Alles wird mit dem Projekt gespeichert.",
    "sp.satzMerken": "Als Spaltensatz merken …", "sp.satzFrage": "Name des Spaltensatzes", "sp.satzLoeschen": "Spaltensatz löschen",
    "sp.eigene": "Eigene Spalte", "sp.name": "Name", "sp.namePlatzhalter": "z. B. Nachunternehmer", "sp.typ": "Typ",
    "sp.optionen": "Auswahl", "sp.optionenPlatzhalter": "mit ; getrennt, z. B. Müller GmbH; Schmidt Bau",
    "sp.anlegen": "Anlegen", "sp.loeschen": "Spalte löschen", "sp.loeschenFrage": (n) => `Spalte „${n}“ mit allen Werten löschen?`,
    "sp.eigen": "eigene Spalte", "sp.fertig": "Fertig",
    "gm.titel": (n) => `${n} Vorgänge gemeinsam ändern`, "gm.spalte": "Spalte", "gm.wert": "Wert",
    "gm.hinweis": "Gilt für alle ausgewählten Vorgänge, als ein Schritt (Strg+Z). Leer lassen löscht den Wert.",
    "gm.keine": "Bitte zuerst Vorgänge wählen (Strg+Klick oder Umschalt+Klick in der Tabelle).",
    "dlg.ok": "Übernehmen", "dlg.abbrechen": "Abbrechen",
    "im.titel": "Ist-Daten importieren",
    "im.hinweis": "In Excel die Zeilen markieren, kopieren und hier einfügen, oder eine CSV-Datei wählen. Spalten: <b>Vorgang-Nr</b> (ID wie V012), <b>Name</b> oder <b>Bauteil-GlobalId</b>; <b>Ist-Anfang</b>; <b>Ist-Ende</b>; <b>Menge</b> oder <b>%</b>; optional <b>Restdauer</b>. Mit Kopfzeile in beliebiger Reihenfolge, ohne Kopfzeile in dieser. Leere Zellen ändern nichts. MS-Project-XML geht über „Import (.xml)“.",
    "im.datei": "CSV-Datei …", "im.vorschau": "Vorschau",
    "im.h.zeile": "Zeile", "im.h.vorgang": "Vorgang", "im.h.vorher": "vorher", "im.h.nachher": "nachher", "im.h.meldung": "Meldung",
    "im.uebernehmen": (n) => `${n} Vorgänge ändern`, "im.keine": "Keine Änderungen gefunden.",
    "im.zusammen": (n, f, a) => `${n} Zeilen gelesen, ${f} mit Fehlern (werden übersprungen), ${a} Vorgänge ändern sich.`,
    "im.fertig": (n, f) => `Ist-Daten übernommen: ${n} Zeilen, ${f} mit Fehlern übersprungen. Strg+Z nimmt es zurück.`,
    "3d.f.sollist": "Soll/Ist", "3d.sollistSoll": (n) => `Soll = ${n}`, "3d.sollistOhne": "kein Basisplan: Soll = Plan",
    "3d.melden": (b, v) => `${b} Bauteil(e) · ${v} Vorgang/Vorgänge`,
    "3d.melden.fertig": "✓ fertig am", "3d.melden.begonnen": "▶ begonnen am", "3d.melden.offen": "↺ zurücksetzen",
    "3d.melden.fuer": "für", "3d.melden.bauteile": "gewählte Bauteile", "3d.melden.vorgaenge": "ganze Vorgänge",
    "3d.melden.hinweis": "Strg+Klick wählt weitere Bauteile.",
    "3d.melden.ok": (n) => `Rückmeldung gespeichert: ${n} Vorgang/Vorgänge aktualisiert. Strg+Z nimmt es zurück.`,
    "kz.status": "Status", "kz.abwEnde": "Ende ggü. Basis", "kz.verspaetet": "verspätet", "kz.verschoben": "verschoben",

    "tp.drucken": "Drucken …", "tp.druckenTitel": "Balkenplan drucken oder als PDF speichern (A4, A3, A1 quer)",
    "dr.dialog": "Balkenplan drucken / PDF", "dr.titel": "Terminplan", "dr.titelFeld": "Titel", "dr.papier": "Papier", "dr.quer": "quer",
    "dr.von": "von", "dr.bis": "bis", "dr.spalten": "Spalten", "dr.wieTabelle": "wie in der Tabelle", "dr.gliederung": "nach Bauabschnitt und Geschoss gliedern",
    "dr.drucken": "Drucken / als PDF speichern", "dr.info": (n, p) => `${n} Seite(n) ${p} quer. Im Druckdialog „Als PDF speichern“ wählen für eine PDF-Datei; Ränder „keine“.`,
    "dr.bauzeit": (a, e) => `Bauzeit ${a} – ${e}`, "dr.stand": (d) => `Stand ${d}`, "dr.status": (d) => `Statusdatum ${d}`, "dr.basis": (n) => `Basisplan „${n}“`,
    "dr.zeitraum": (a, e) => `Zeitraum ${a} – ${e}`, "dr.seite": (i, n) => `Seite ${i} von ${n}`,
    "dr.l.normal": "Vorgang", "dr.l.kritisch": "kritisch", "dr.l.fertig": "fertig", "dr.l.basis": "Basisplan", "dr.l.status": "Statusdatum",

    "sz.spitze": "Spitze", "sz.spitzeTitel": "Höchstzahl gleichzeitig laufender Pakete an einem Tag", "sz.mio": "Mio €",
    "sz.kurve": "geplanter Mittelabfluss (kumuliert)", "sz.variieren": "Automatisch variieren",
    "sz.variierenHinweis": "Rechnet alle Kombinationen aus Bauabschnitten je Gebäude und gleicher Kolonnenzahl je Gewerk durch und schlägt die kürzeste Bauzeit mit der gleichmäßigsten Auslastung vor (★). Es ändert sich nichts, bis „übernehmen“.",
    "sz.maxBa": "höchstens Abschnitte", "sz.kolBereich": "Kolonnen je Gewerk", "sz.durchrechnen": "Durchrechnen", "sz.rechnet": "rechnet …",
    "sz.ergebnis": (n) => `${n} Varianten gerechnet, die schnellsten:`, "sz.kolJe": "Kol./Gew.", "sz.streuung": "Streuung",
    "sz.streuungTitel": "Standardabweichung der Pakete je Tag: kleiner = gleichmäßiger", "sz.uebernehmen": "übernehmen",

    // algorithmic planning: rules, line of balance, crew load, conflicts
    "tp.kt": "KT", "ti.takt": "Takt", "box.regeln": "Gewerkefolge (Regeln)", "box.konflikte": "Konflikte",
    "st.konflikte": (n) => `${n} Konfl.`,
    "rg.hinweis": "Die Folge gilt für alle Abschnitte und Geschosse auf einmal. Abstand in Arbeitstagen (AT) oder Kalendertagen (KT), z. B. Estrich → Bodenbelag: EA + 21 KT Trocknung. „Darüber“ reicht über Geschosse: Fassade und Fenster eines Geschosses warten auf die Decke zwei Geschosse darüber im selben Abschnitt, die obersten Geschosse auf die oberste Decke.",
    "rg.darueber": "Darüber", "rg.darueberText": (n) => `${n} ${n === 1 ? "Geschoss" : "Geschosse"} darüber`, "rg.darueberTitel": "Geschosse darüber: 0 = am selben Ort; n = der Vorgänger n Geschosse höher im selben Bauabschnitt, höchstens im obersten Geschoss, das ihn hat",
    "rg.vor": "Vorgänger", "rg.nach": "Nachfolger", "rg.typ": "Art", "rg.abstand": "Abstand", "rg.at": "AT", "rg.kt": "KT",
    "rg.entfernen": "Regel entfernen", "rg.hinzu": "+ Regel", "rg.reset": "Alle Regeln auf Vorgabe",
    "rg.selbst": (g) => `„${g}“ kann nicht sein eigener Vorgänger sein.`,
    "rg.doppelt": (v, g, n) => `Die Regel „${v}“ → „${g}“${n ? ` (${n} ${n === 1 ? "Geschoss" : "Geschosse"} darüber)` : " am selben Ort"} gibt es schon.`,
    "lp.titel": "Linienplan (Weg-Zeit)", "lp.hinweis": "Jedes Gewerk ist eine Linie durch Abschnitte und Geschosse; flache Linien = langsam, Kreuzungen = Überholen.",
    "lp.konflikte": "Konflikte rot", "tk.titel": "Taktplan", "tk.hinweis": "Je Taktbereich (Gebäude · Geschoss · Bauabschnitt) und Woche ein Kästchen in der Gewerkfarbe; so laufen die Gewerke als Treppe durch das Gebäude.", "tk.ansicht": "Ansicht", "tk.taktplan": "Taktplan", "tk.linienplan": "Linienplan",
    "al.titel": "Auslastung: Kolonnen je Gewerk und Woche", "al.gewerk": "Gewerk", "al.kol": "Kol.",
    "al.hinweis": (s, g) => `Rot umrandet: mehr Pakete gleichzeitig als Kolonnen. Spitze ${s} Pakete an einem Tag, Streuung ${g}.`,
    "kf.hinweis": "Die Prüfung meldet nur, sie ändert nichts. Klick wählt die Vorgänge und springt zum Datum.",
    "kf.n.ort": "gleicher Ort", "kf.n.abstand": "Abstand", "kf.n.kolonne": "Kolonne",
    "kf.nurWarnungen": (n) => `nur Warnungen (${n} Hinweise ausgeblendet)`,
    "kf.ort": (a, b, o, n, d) => `${a} und ${b} gleichzeitig in ${o}: ${n} AT ab ${d}`,
    "kf.abstand": (a, b, o, soll, e, ist) => `${a} → ${b} in ${o}: Abstand ${soll} ${e} verlangt, ${ist} AT eingehalten`,
    "kf.kolonne": (g, n, k, d, tage) => `${g}: ${n} Pakete gleichzeitig bei ${k} Kolonne(n), ab ${d}, ${tage} AT`,
    "kf.keine": "Keine Konflikte.", "kf.mehr": (n) => `… und ${n} weitere`,

    // costs (5D)
    "kosten.art": (a) => `Unbekannte Preisart „${a}“ (position, gewerk oder kg).`,
    "kosten.zeileUnklar": "Zeile ohne Art (position, gewerk, kg) oder Schlüssel.",
    "kosten.lvKeinJson": "Die Datei ist keine JSON-Datei.",
    "kosten.lvFormat": (f) => `Erwartet wird ein LV-Export von LV-Studio (lvstudio-lv/1), die Datei hat „${f}“.`,
    "kosten.zielUnklar": (z) => `„${z}“ ist weder Vorgang (V012), OZ (1.01.0010) noch Los (Los 1).`,
    "tp.h.kosten": "Kosten", "tp.h.kostenTitel": "Kosten des Vorgangs: Menge seiner Bauteile × Einheitspreis",
    "tp.h.kostenPv": "Geplant", "tp.h.kostenPvTitel": "Geplanter Wert bis zum Stichtag (nach dem Basisplan)",
    "tp.h.kostenEv": "Erbracht", "tp.h.kostenEvTitel": "Erbrachter Wert: Ist-Menge × Einheitspreis",
    "tp.h.kostenAc": "Ist-Kosten", "tp.h.kostenAcTitel": "Abschläge und Rechnungen, die auf den Vorgang fallen",
    "tp.satz.kosten": "Kosten",
    "ti.kosten": "Kosten", "st.mio": (x) => `${x} Mio €`,
    "ko.tabelle": "Tabelle", "ko.mio": (x) => `${x} Mio`,
    "ko.t.positionen": "Kostenverfolgung je LV-Position", "ko.t.vorgaenge": "je Vorgang", "ko.t.lose": "je Los", "ko.t.gewerke": "je Gewerk",
    "ko.t.kg": "je Kostengruppe", "ko.t.vergabe": "je Vergabeeinheit", "ko.t.wochen": "Mittelabfluss je Woche", "ko.t.leistungsmeldung": "Leistungsmeldung zum Stichtag",
    "ko.csvTitel": "Diese Tabelle als CSV für Excel (; und UTF-8)", "ko.alle": "Alle Tabellen", "ko.alleTitel": "Alle acht Tabellen als CSV herunterladen",
    "ko.json": "Plan + Kosten (JSON)", "ko.jsonTitel": "Plan mit Kostenauswertung (bauablauf-kosten/1) für andere Werkzeuge und den Blender-Export",
    "ko.gesamt": "Gesamt", "ko.pv": "Geplant", "ko.ev": "Erbracht", "ko.ac": "Ist-Kosten", "ko.stichtag": "Stichtag",
    "ko.voll": (a, b, c, d) => `${a} von ${b} Kostenzeilen mit Preis, ${c} von ${d} Bauteilen ohne Preis.`,
    "ko.vollMengen": (x) => `Ohne Preis: ${x}.`,
    "ko.basis": (n) => `Soll = Basisplan „${n}“`, "ko.ohneBasis": "kein Basisplan: Soll = aktueller Plan",
    "ko.acOhneZiel": (e) => `${e} Ist-Kosten ohne Zuordnung`,
    "ko.l.basis": "Soll Basisplan", "ko.l.aktuell": "Soll aktuell", "ko.l.ev": "Erbracht", "ko.l.ac": "Ist-Kosten",
    "ko.preise": "Preise",
    "ko.preiseHinweis": "Vorrang: LV-Studio (Auftrag) › IFC-Kostenplan › diese Tabelle. Hier stehen Positionen ohne Preis und Kennwerte je Gewerk oder Kostengruppe für Bauteile ohne Position. Es sind keine Preise mitgeliefert.",
    "ko.preiseCsv": "Preistabelle (CSV)", "ko.preiseImport": "Preistabelle lesen …",
    "ko.art.position": "Position", "ko.art.gewerk": "Gewerk", "ko.art.kg": "KG", "ko.ohnePreis": "ohne Preis",
    "ko.allePreise": "Alle Positionen haben einen Preis aus dem Modell oder aus LV-Studio, und alle Bauteile liegen in einer Position.",
    "ko.lv": "Preise aus LV-Studio",
    "ko.lvHinweis": "LV-Export von LV-Studio (lv.json, Format lvstudio-lv/1): je OZ der Auftragspreis aus der X86 (sonst X84), zugeordnet über die volle OZ samt Los. Geht vor dem IFC-Kostenplan.",
    "ko.lvImport": "lv.json lesen …", "ko.lvWeg": "LV-Studio-Preise entfernen", "ko.lvStand": (n) => `${n} ${n === 1 ? "Position" : "Positionen"} mit Preis aus LV-Studio.`,
    "ko.ist": "Ist-Kosten (Abschläge, Rechnungen)",
    "ko.istHinweis": "Je Zeile Datum, Betrag und wofür: Vorgang (V012), OZ (1.01.0010) oder Los (Los 1). Ein Betrag je Los oder Vorgang wird nach dem Wert auf die Positionen verteilt.",
    "ko.h.datum": "Datum", "ko.h.betrag": "Betrag", "ko.h.ziel": "für", "ko.h.text": "Text",
    "ko.zielPlatzhalter": "Los 1, OZ oder V012", "ko.textPlatzhalter": "z. B. 2. Abschlag",
    "ko.istEinfuegen": "Aus Excel einfügen: Datum ⇥ Betrag ⇥ Los/OZ/Vorgang ⇥ Text", "ko.istUebernehmen": "Eingefügte Zeilen übernehmen",
    "ko.istEntfernen": "Eintrag löschen", "ko.keineIst": "noch keine",
    "ko.preiseGelesen": (n, f) => `${n} Preise übernommen${f ? `, ${f} Zeilen nicht lesbar` : ""}.`,
    "ko.lvGelesen": (n, o) => `${n} ${n === 1 ? "Preis" : "Preise"} aus LV-Studio übernommen${o ? `, ${o} OZ ohne Gegenstück im Modell` : ""}.`,
    "ko.lvMehr": (a, m, b) => [a ? `${a} ${a === 1 ? "Los" : "Lose"} mit Auftragnehmer.` : "", m ? `${m} ${m === 1 ? "Position" : "Positionen"} nach den Mengenzeilen von LV-Studio auf die Bauteile verteilt${b ? ` (${b} ${b === 1 ? "Mengenzeile" : "Mengenzeilen"} ohne Bauteil im Modell)` : ""}.` : ""].filter(Boolean).join(" "),
    "ko.istGelesen": (n, f) => `${n} Ist-Kosten übernommen${f ? `, ${f} Zeilen mit Fehlern` : ""}.`, "ko.zeile": (n) => `Zeile ${n}`,

    // 3D view
    "3d.ansicht": "Ansicht", "3d.farbe": "Farbe", "3d.f.status": "Status", "3d.f.abschnitt": "Bauabschnitt", "3d.f.gruppe": "Gewerkgruppe", "3d.f.gewerk": "Gewerk",
    "3d.wachsen": "Wände wachsen", "3d.linien": "Schnittlinien",
    "3d.senkrecht": "senkrecht", "3d.senkrechtTitel": "senkrechte Linie (konstantes x)",
    "3d.waagrecht": "waagrecht", "3d.waagrechtTitel": "waagrechte Linie (konstantes y)",
    "3d.zeichenHilfe": "Klick = setzen oder Linie wählen · Klick neben das Gebäude oder <kbd>Esc</kbd> = Auswahl aufheben · Ziehen = verschieben · <kbd>Entf</kbd>/Rechtsklick = löschen · <kbd>R</kbd> Richtung · <kbd>Esc</kbd> ohne Auswahl = fertig",
    "3d.linieLoeschen": "Linie löschen", "3d.linieLoeschenTitel": "die gewählte Schnittlinie löschen (Entf)",
    "3d.zeichenNavi": "rechts ziehen = drehen · Rad = zoomen · Mitte oder Umschalt + rechts = schieben",
    "3d.zeichenHilfeTitel": "Maus und Tasten beim Zeichnen",
    "3d.draufsicht": "Draufsicht", "3d.draufsichtTitel": "wieder senkrecht von oben auf das Gebäude sehen",
    "3d.fertig": "Fertig", "3d.abspielen": "Abspielen",
    "3d.grundriss": (g) => `Grundriss-Schnitt ${g}`,
    "3d.gesamt": "Gesamtansicht", "3d.schnitt": "Schnitt (Fassade Süd/Ost offen)", "3d.schnittKurz": "Schnitt",
    "3d.schnittLabel": "Schnitt, Fassade Süd/Ost offen", "3d.collage": "Collage aller Ansichten", "3d.collageKurz": "Collage",
    "3d.inArbeit": "in Arbeit", "3d.fertigLegende": "fertig: Materialfarbe · Decken und Glas durchsichtig",
    "3d.zeichenInfo": (n, g) => `${n} Abschnitte, ${g} Wände/Stützen je Geschoss geschnitten`,
    "3d.bauzeit": (w) => `Bauzeit <b>${w} Wochen</b>`,
    "3d.keinRecorder": "Dieser Browser kann keine Videos aufnehmen (MediaRecorder fehlt).",
    "3d.aufnahme": (i, n, name, p) => `Aufnahme ${i}/${n} · ${name} · ${p} %`,

    // quantities
    "mg.kg3": "300 Bauwerk – Baukonstruktionen", "mg.kg4": "400 Bauwerk – Technische Anlagen",
    "mg.g.lv": "LV-Positionen (aus dem IFC-Kostenplan)", "mg.g.gewerk": "Gewerk", "mg.g.kg": "Kostengruppe DIN 276",
    "mg.g.geschoss": "Geschoss", "mg.g.abschnitt": "Bauabschnitt", "mg.g.klasse": "IFC-Klasse",
    "mg.suchenTitel": "Mengen durchsuchen", "mg.stand": "Leistungsstand zum Stichtag", "mg.auf": "Alle aufklappen",
    "mg.csv": "CSV exportieren", "mg.ohneVorgang": "ohne Vorgang",
    "mg.h.oz": "OZ", "mg.h.kurztext": "Kurztext", "mg.h.menge": "Menge", "mg.h.einh": "Einh.", "mg.h.ep": "EP", "mg.h.gp": "GP",
    "mg.h.gruppe": "Gruppe / Bauteil", "mg.h.erbracht": "erbracht", "mg.h.herkunft": "Herkunft",
    "mg.verknuepft": "verknüpfte Bauteile", "mg.fest": "feste Menge im Kostenplan",
    "mg.summe": "Summe netto", "mg.erbrachtSumme": (e) => `${e} erbracht`,

    // layouts
    "box.abschnitte": "Bauabschnitte", "box.kolonnen": "Kolonnen je Gewerk", "box.kalender": "Arbeitskalender",
    "box.leistung": "Leistungswerte je Gewerk", "box.szenarien": "Szenarien", "box.filme": "Filme",
    "hilfe": HILFE_DE, "hilfe.ok": "Verstanden",
    "menue": "Menü", "stationen": "Stationen",
    "fe.eigenschaften": "Eigenschaften", "fe.gliederung": "Modell-Gliederung", "fe.ablage": "Ablage", "fe.links": "Angedockt links",
    "ag.modell": "Modell", "ag.imProgramm": "im Programm", "ag.projekt": "Projektdatei", "ag.geoeffnet": (u) => `geöffnet ${u}`, "ag.gespeichert": (u) => `gespeichert ${u}`,
    "ag.keinProjekt": "In dieser Sitzung noch nicht gespeichert oder geöffnet.", "ag.zwischenstand": "Letzter Zwischenstand",
    "ag.zwischenstandNr": (n) => `Zuletzt Nr. ${n} in diesem Projekt, in dieser Sitzung noch keiner.`, "ag.exporte": "Zuletzt exportiert", "ag.keineExporte": "Noch nichts exportiert.",
    "ag.hinweis": "Der Browser sieht keine Ordner: hier stehen die Dateien dieser Sitzung. Öffnen und Speichern gehen über die Dialoge des Browsers.", "fe.hinweise": "Hinweise", "fe.sperren": "Andocken sperren: das nächste Fenster stapelt sich darunter", "fe.rechts": "Angedockt rechts", "fe.schliessen": "Schließen",
    "le.ausklappen": "Leiste ausklappen", "le.einklappen": "Leiste einklappen", "fuge.name": "Fuge ziehen: Größe der Fenster ändern (Doppelklick: Standard)", "mp.kasten": "Modellprüfung",
    "eg.leer": "Ein Bauteil im 3D oder einen Vorgang im Terminplan wählen.", "eg.bauteil": "Bauteil", "eg.vorgangTitel": "Vorgang", "eg.vonN": (i, n) => `${i} von ${n}`,
    "eg.klasse": "Klasse", "eg.name": "Name", "eg.geschoss": "Geschoss", "eg.abschnitt": "Abschnitt", "eg.vorgang": "Vorgang", "eg.gewerk": "Gewerk",
    "eg.anfang": "Anfang", "eg.ende": "Ende", "eg.dauer": "Dauer", "eg.puffer": "Puffer", "eg.at": "AT",
    "lp.verweis": (n) => `${n} ${n === 1 ? "Konflikt" : "Konflikte"}: Hinweise`, "menue.sprache": "Sprache", "menue.ueber": "Über Bauablauf-Studio",
    "kopf.thema": "Hell / Dunkel", "kopf.praesentation": "Präsentation", "kopf.zurueck": "Präsentation beenden (Esc)", "kopf.vollbild": "Vollbild", "kopf.verkleinern": "Verkleinern",
    "tipp.station.modell.kurz": "Das Gebäude in 3D, abgespielt über die Bauzeit",
    "tipp.station.modell.lang": "Das 3D-Modell zeigt den Bau am Stichtag: ▶ spielt den Ablauf ab, der Regler setzt den Tag. Ansicht und Farbe wählen, was zu sehen ist, etwa Schnitt, Geschoss oder Bauabschnitt. Ein Klick auf ein Bauteil zeigt seinen Vorgang.",
    "tipp.station.abschnitte.kurz": "Bauabschnitte, Kolonnen, Kalender und Leistungswerte festlegen",
    "tipp.station.abschnitte.lang": "Hier wird das Gebäude in Bauabschnitte geteilt: den Vorschlag ★ nehmen oder eigene Schnittlinien zeichnen (eine Linie anklicken wählt sie, Entf löscht sie; mit der rechten Maustaste drehen, mit dem Rad zoomen). Kolonnen, Arbeitskalender und Leistungswerte bestimmen, wie lange jedes Gewerk braucht. Jede Änderung rechnet den Terminplan sofort neu.",
    "tipp.station.terminplan.kurz": "Vorgänge, Dauern und Abhängigkeiten wie in MS Project",
    "tipp.station.terminplan.lang": "Der Terminplan entsteht aus Modell, Abschnitten und Regeln; Dauern, Vorgänger und Anfänge lassen sich von Hand ändern. Der kritische Weg ist rot, ein Basisplan grau. Im Spaltensatz Soll-Ist werden Ist-Daten erfasst, Export und Import gehen über MS Project XML und CSV.",
    "tipp.station.takt.kurz": "Gewerkefolge, Taktplan, Linienplan, Auslastung und Konflikte",
    "tipp.station.takt.lang": "Der Taktplan zeigt je Taktbereich und Woche ein Kästchen in der Gewerkfarbe, der Linienplan (Umschalter im Fensterkopf) jedes Gewerk als Linie durch Abschnitte und Geschosse. Die Gewerkefolge legt Vorgänger und Abstände für alle Orte auf einmal fest, auch über Geschosse: Fenster warten auf die Decke zwei Geschosse darüber. Auslastung und Konflikte melden zu viele Pakete oder zwei Gewerke am selben Ort; sie ändern nichts.",
    "tipp.station.mengen.kurz": "Mengen aus dem Modell, je Position, Gewerk, Geschoss oder Abschnitt",
    "tipp.station.mengen.lang": "Die Mengen kommen aus dem IFC-Modell und lassen sich bis zum einzelnen Bauteil aufklappen. Der Leistungsstand zeigt, wie viel bis zum Stichtag gebaut ist. Ein Klick markiert die Bauteile im 3D; als CSV gehen die Listen weiter, etwa ins LV.",
    "tipp.station.kosten.kurz": "Kosten je Vorgang, S-Kurve, Soll und Ist zum Stichtag",
    "tipp.station.kosten.lang": "Kosten sind Menge mal Einheitspreis; die Preise kommen aus LV-Studio, dem IFC-Kostenplan oder der eigenen Preistabelle. Die S-Kurve vergleicht Soll, erbrachten Wert und Ist-Kosten. Es sind keine Preise mitgeliefert; was keinen Preis hat, wird gezählt.",
    "tipp.station.filme.kurz": "Filme des Bauablaufs, im Browser oder als Blender-Auftrag",
    "tipp.station.filme.lang": "Die Filme zeigen den Bauablauf als Video, auch als Collage aus Gesamtansicht, Geschossen und Schnitt. Im Browser geht es schnell, ein Blender-Render-Auftrag bringt volle Qualität. Die Szenarien zum Vergleichen stehen in der linken Leiste.",
    "tipp.station.weitere.kurz": "Was keinen festen Platz hat, steht hier",
    "tipp.station.weitere.lang": "Diese Station entsteht nur, wenn eine Funktion keinen festen Platz im Layout hat. So bleibt jede Funktion erreichbar.",
    "tipp.baustein.ansicht.kurz": "Das Gebäude in 3D am Stichtag; ein Klick auf ein Bauteil zeigt seinen Vorgang",
    "tipp.baustein.3d-legende.kurz": "Was die Farben im 3D gerade bedeuten",
    "tipp.baustein.3d-ansichtwahl.kurz": "Gesamt, Schnitt, je Geschoss oder Collage",
    "tipp.baustein.3d-farbe.kurz": "Färbt nach Status, Bauabschnitt, Gewerk oder Soll/Ist",
    "tipp.baustein.3d-schalter.kurz": "Wände wachsen lassen, Schnittlinien zeigen",
    "tipp.baustein.3d-zeitregler.kurz": "▶ spielt den Bauablauf ab; der Regler setzt den Stichtag",
    "tipp.baustein.terminplan.kurz": "Vorgänge mit Dauer, Vorgängern und kritischem Weg; bearbeitbar",
    "tipp.baustein.tp-sollist.kurz": "Statusdatum, Stichtag und Basisplan für den Soll-Ist-Vergleich",
    "tipp.baustein.tp-spalten.kurz": "Spaltensatz wählen, Spalten ordnen, eigene Spalten anlegen",
    "tipp.baustein.tp-austausch.kurz": "Ist-Daten, CSV, Drucken, MS Project und frühester Beginn",
    "tipp.baustein.mengen.kurz": "Mengen aus dem Modell, aufklappbar bis zum Bauteil",
    "tipp.baustein.kosten.kurz": "Kosten je Vorgang und Los, S-Kurve, Soll und Ist",
    "tipp.baustein.takt.kurz": "Linienplan und Auslastung der Kolonnen je Woche",
    "tipp.baustein.regeln.kurz": "Vorgänger und Abstände je Gewerk, für alle Orte auf einmal",
    "tipp.baustein.konflikte.kurz": "Zwei Gewerke am selben Ort oder zu wenig Kolonnen; ein Klick springt hin",
    "tipp.baustein.zeitleiste.kurz": "Wann welches Gewerk arbeitet; ein Klick setzt den Stichtag",
    "tipp.baustein.abschnitte.kurz": "Bauabschnitte wählen oder Schnittlinien zeichnen",
    "tipp.baustein.kolonnen.kurz": "Wie viele Kolonnen je Gewerk gleichzeitig arbeiten",
    "tipp.baustein.leistung.kurz": "Leistung je Kolonne und Tag; daraus folgen die Dauern",
    "tipp.baustein.kalender.kurz": "Feiertage nach Bundesland und Schließzeiten wie Betriebsferien",
    "tipp.baustein.szenarien.kurz": "Den Stand merken und Varianten vergleichen",
    "tipp.baustein.filme.kurz": "Videos des Bauablaufs, auch als Collage",
    "tipp.baustein.kennzahlen.kurz": "Bauzeit, Wochen, Abschnitte, Vorgänge und kritische Vorgänge",
    "tipp.baustein.stand.kurz": "Der Stichtag und welche Gewerke an ihm arbeiten",
    "tipp.baustein.menue.kurz": "Projekt öffnen, speichern unter, Zwischenstand, Einstellungen, Anleitung, Über",
    "tipp.baustein.verlauf.kurz": "Rückgängig und Wiederholen, auf jeder Station (Strg+Z, Strg+Y)",
    "tipp.baustein.speichern.kurz": "Den ganzen Planungsstand als Projektdatei speichern (Strg+S)",
    "tipp.baustein.thema.kurz": "Hell oder dunkel; die Wahl bleibt gemerkt",
    "tipp.baustein.vollbild.kurz": "Die App im Vollbild zeigen oder wieder verkleinern",
    "tipp.baustein.eigenschaften.kurz": "Was das gewählte Bauteil oder der gewählte Vorgang ist",
    "tipp.baustein.gliederung.kurz": "Gebäude, Geschosse, Bauabschnitte; ein Klick wählt ihre Bauteile",
    "tipp.baustein.praesentation.kurz": "Großes 3D mit Datum und Gewerken, für Besprechungen; Esc führt zurück",
    "tipp.baustein.zurueck.kurz": "Zurück zur Arbeitsansicht (Esc)",
    "tipp.baustein.ablage.kurz": "Modell, Projektdatei, letzter Zwischenstand und Exporte dieser Sitzung",
    "tipp.baustein.modellpruefung.kurz": "Bauteile mit unsicherer Zuordnung; ein Klick wählt sie im 3D",
    "tipp.baustein.fensterKnopf.kurz": "Öffnet oder schließt sein Fenster rechts",
    "tipp.baustein.leisteKnopf.kurz": "Klappt die Leiste aus: die Namen neben den Symbolen",
    "tipp.baustein.einstellungen.kurz": "Skin, eigenes Logo für die linke Leiste, Gewerkfarben dieses Projekts",
    "tipp.baustein.anleitung.kurz": "Die ganze Anleitung und alle Tipps",
    "tipp.baustein.ansichtKnoepfe.kurz": "Die 3D-Ansichten als Knöpfe",
    "tipp.baustein.abspielen.kurz": "Spielt den Bauablauf ab oder hält ihn an",
    "tipp.baustein.springe.kurz": "Springt zu einer Station",
    "tipps.alle": "Alle Tipps", "tipps.mehr": "mehr …", "tipps.keineMehr": "Keine Tipps mehr", "tipps.ausGemacht": "Tipps sind aus. Wieder einschalten: unten in der Anleitung.", "ei.titel": "Einstellungen", "ei.darstellung": "Darstellung", "ei.skin": "Skin", "ei.skinText": "Wie das Programm aussieht: Schrift, Ecken, Linien und Auswahlfarbe. Jeder Skin hat dieselben Teile in derselben Anordnung und Hell und Dunkel; er färbt auch den Rahmen um; seine Schrift kann Texte breiter oder schmaler machen und damit, was daneben steht. Gemerkt in diesem Browser.", "ei.logo": "Eigenes Logo", "ei.logoText": "Ersetzt das Logo unten in der linken Leiste. Es steht linksbündig und so breit wie die eingeklappte Leiste; ausgeklappt steht der Text daneben, wenn einer eingetragen ist. Gemerkt in diesem Browser, für jedes Projekt.", "ei.logoWaehlen": "Logo wählen …", "ei.logoStandard": "Standard-Logo", "ei.logoNeben": "Text daneben", "ei.logoNebenLeer": "kein Text", "ei.logoKeins": "Standard-Logo (learnbymaking)", "ei.logoArt": "Bitte ein Bild wählen: PNG, JPG, SVG oder WebP.", "ei.logoGross": "Das Bild ist zu groß (höchstens {0} KB).", "ei.logoVoll": "Der Browser konnte das Logo nicht speichern.", "ei.tipps": "Tipps zeigen", "ei.tippsText": "kurz beim Zeigen auf Stationen und Bausteine, und einmal beim ersten Besuch jeder Station", "ei.wieder": "Alle Tipps wieder zeigen", "ei.wiederGemacht": "Die Tipps zum ersten Besuch kommen wieder.", "ei.farben": "Gewerkfarben", "ei.farbenText": "Die Farbe je Gewerk in Taktplan, Linienplan, Auslastung, 3D (Farbe „Gewerk“) und den Legenden. Eine eigene Farbe gehört zu diesem Projekt und wird mit ihm gespeichert; ↶ nimmt sie zurück.", "ei.farbeVon": "Farbe von {0}", "ei.pipette": "Pipette", "ei.pipetteTitel": "Eine Farbe vom Bildschirm aufnehmen", "ei.farbeZurueck": "Zurücksetzen", "ei.farbeZurueckTitel": "Zurück zur Standardfarbe {0}", "ei.farbenAlle": "Alle zurücksetzen",
    "st.wo": (n) => `${n} Wo.`, "st.ba": (n) => `${n} BA`, "st.vorg": (n) => `${n} Vorg.`, "st.pos": (n) => `${n} Pos.`,
    "st.bauteile": (n) => `${n} Bauteile`,
    "ti.terminplan": "Terminplan", "ti.mengen": "Mengen", "ti.anleitung": "Anleitung",
    "pr.fertig": "fertig",
    "pr.schliessen": "schließen ×", "ti.modell": "Modell", "ti.abschnitte": "Bauabschnitte", "ti.filme": "Filme",
    // Bausteine (bs.<id>)
    "ti.weitere": "Weitere",
    "bs.ansicht": "3D-Ansicht", "bs.3d-legende": "3D: Legende", "bs.3d-ansichtwahl": "3D: Ansicht wählen", "bs.3d-farbe": "3D: Farbe",
    "bs.3d-schalter": "3D: Wände wachsen, Schnittlinien", "bs.3d-zeitregler": "3D: Abspielen und Stichtag",
    "bs.terminplan": "Terminplan", "bs.tp-sollist": "Terminplan: Statusdatum und Basisplan", "bs.tp-spalten": "Terminplan: Spalten",
    "bs.tp-austausch": "Terminplan: Import, Export, Drucken", 
    "bs.mengen": "Mengen", "bs.kosten": "Kosten", "bs.takt": "Takt (Linienplan, Auslastung)", "bs.regeln": "Gewerkefolge (Regeln)",
    "bs.konflikte": "Konflikte", "bs.zeitleiste": "Gewerke-Zeitleiste", "bs.abschnitte": "Bauabschnitte", "bs.kolonnen": "Kolonnen",
    "bs.leistung": "Leistungswerte", "bs.kalender": "Arbeitskalender", "bs.szenarien": "Szenarien", "bs.filme": "Filme",
    "bs.kennzahlen": "Kennzahlen", "bs.stand": "Stand (Datum, Gewerke bei der Arbeit)", "bs.menue": "Menü", "bs.eigenschaften": "Eigenschaften", "bs.gliederung": "Modell-Gliederung", "bs.praesentation": "Präsentation", "bs.zurueck": "Präsentation beenden", "bs.ablage": "Ablage", "bs.modellpruefung": "Modellprüfung", "bs.fensterKnopf": "Symbol für ein Fenster", "bs.leisteKnopf": "Leiste ausklappen", "bs.einstellungen": "Einstellungen", "bs.verlauf": "Rückgängig, Wiederholen", "bs.speichern": "Projekt speichern", "bs.thema": "Hell / Dunkel", "bs.vollbild": "Vollbild",
    "bs.anleitung": "Anleitung", "bs.ansichtKnoepfe": "3D-Ansichten als Knöpfe",
    "bs.abspielen": "Abspielen", "bs.marke": "Schriftzug", "bs.projektname": "Projektname",
    "bs.springe": "Knopf zu einer Station",
  },

  en: {
    "szenario.name": (n) => `Scenario ${n}`,
    "fehler.zyklus": (liste) => `Cycle in the predecessors: ${liste} …`,
    "fehler.xml": "Not a valid XML file",
    "fehler.xmlFremd": "The file has no tasks from Bauablauf-Studio (the note \"bauablauf:…\" is missing).",
    "projekt.keinJson": "The file is not a JSON file.",
    "projekt.istPlan": "This is a plan export (bauablauf-plan/1), not a project file. Project files are called *.bauablauf.json.",
    "projekt.keinFormat": "The file is not a Bauablauf project file (format bauablauf-projekt missing).",
    "projekt.neuer": (v) => `The project file has the newer format ${v}. Please use a newer version of the studio.`,
    "projekt.ohneZustand": "The project file holds no planning state.",
    "projekt.abwProjekt": (datei, hier) => `Project in the file: "${datei}", here: "${hier}"`,
    "projekt.abwIfc": (datei, hier) => `IFC file in the file: ${datei}, here: ${hier}`,
    "projekt.abwElemente": (datei, hier) => `Elements in the file: ${datei}, here: ${hier}`,
    "projekt.planFehler": "The state in the file does not give a valid plan; nothing changed.",

    "kz.bauzeit": "Construction", "kz.wochen": "Weeks", "kz.abschnitte": "Sections", "kz.vorgaenge": "Tasks",
    "kz.kritisch": "critical", "kz.bauteile": "Elements",

    "ab.viertel": "4 quarters",
    "ab.anzahl": (k) => `${k} ${k === 1 ? "section" : "sections"}`,
    "ab.geschnitten": (n) => `${n} cut/storey`,
    "ab.eigene": "✎ own cut lines",
    "ab.schnitt": "Cut",
    "ab.zeichnen": "✎ Draw cut lines",
    "ab.reihenfolge": "Takt order", "ab.geschossweise": "storey by storey", "ab.abschnittsweise": "section by section",
    "ab.gliederung": "Breakdown", "ab.gl.vergabe": "by work package (VOB/C)", "ab.gl.kg": "by cost group (rough)", "ab.gl.gewerk": "by trade",
    "ab.kgEbene": "Cost group level", "ab.kg3": "3rd level (331, 332 …)", "ab.kg2": "2nd level (330, 340 …)",
    "ab.glHinweis": "By work package: one task per work step and Vergabeeinheit (VOB/C), from the element catalogue. By cost group: one rough task per cost group (DIN 276). Actuals, own changes and baselines belong to one breakdown and are kept for it when you switch.",
    "gl.vergabe": "by work package", "gl.kg": "by cost group", "gl.gewerk": "by trade",
    "gl.warnung": (alt) => `The breakdown has changed and so have the tasks. The actuals, own changes, baselines and own column values of the breakdown “${alt}” are kept and come back when you switch back. Undo with Ctrl+Z.`,
    "mp.titel": (n) => `Model check: ${n} elements with an uncertain assignment`, "mp.keine": "Model check: every element is assigned with certainty.",
    "mp.niedrig": "low", "mp.mittel": "medium", "mp.ohneTyp": "no element type",
    "mp.zeile": (n, typ) => `${n} × ${typ}`, "mp.waehlen": "A click selects the elements in 3D.",
    "ab.baubeginn": "Start of works",
    "ab.hinweis": "★ Recommendation: takt area around 550 m² per section and storey, few walls and columns cut. <b>storey by storey</b>: BA1, BA2 … per storey; <b>section by section</b>: BA1 through all storeys.",
    "kol.hinweis": "More crews = shorter tasks and more parallel work in the takt.",

    "lw.zuruecksetzen": "Restore the default for this trade",
    "lw.vorgabe": (v) => `default ${v}`,
    "lw.einheit": (e) => `${e}/day`,
    "lw.alle": "All output rates to default",
    "lw.hinweis": "Output per crew and working day. A task's duration = quantity ÷ rate ÷ crews, rounded up to whole days. The defaults are demo assumptions, not norms.",

    "kal.land": "Holidays", "kal.nurMoFr": "none (Mon–Fri only)",
    "kal.frei": (n) => `${n} days off on weekdays during construction`,
    "kal.keine": "none",
    "kal.schliesszeiten": "Closures (company holidays)",
    "kal.entfernen": "Remove closure",
    "kal.keineSchliess": "none",
    "kal.von": "from", "kal.bis": "to", "kal.name": "Name", "kal.namePlatzhalter": "e.g. company holidays",
    "kal.hinzufuegen": "+ Closure",
    "kal.weihnachten": "+ Christmas–New Year",
    "kal.weihnachtenName": "Christmas to New Year",
    "kal.betriebsruhe": "Closure",
    "kal.hinweis": "Work is done Mon–Fri, except on the public holidays of the German state and during closures. Durations stay in working days; the end moves.",

    "sz.loeschen": "Delete scenario", "sz.merken": "Remember scenario", "sz.szenario": "Scenario", "sz.ba": "Sec.",
    "sz.kol": "Crews", "sz.ende": "End", "sz.wo": "Wk", "sz.aktuell": "current", "sz.hinweis": "Click a row to load the scenario.",
    "fi.laenge": "Length [s]", "fi.aufloesung": "Resolution", "fi.browser": "Record in the browser", "fi.auftrag": "Blender render job",
    "fi.hinweis": "<b>In the browser</b>: fast, like the preview (MP4, else WebM). <b>Blender render job</b>: downloads the plan + a <code>.bat</code>; keep both in one folder and double-click the .bat: Bonsai renders in full quality.",
    "fi.ohne3d": "Recording needs a 3D view in the layout.",
    "fi.keineAnsicht": "Please choose at least one view.",
    "fi.fertig": (n, endung) => `Done: ${n} film(s) downloaded as .${endung}.`,
    "fi.auftragFertig": "Plan and .bat downloaded. Keep both in one folder and double-click the .bat.",

    "pj.speichern": "Save project", "pj.speichernTitel": "Download the whole planning state as a file *.bauablauf.json (Ctrl+S)",
    "pj.oeffnen": "Open project", "pj.speichernUnter": "Save project as …", "pj.speichernUnterTitel": "Download the planning state under a file name of your own", "pj.speichernUnterFrage": "File name (without .bauablauf.json):", "pj.oeffnenTitel": "Open a project file *.bauablauf.json (can be undone)",
    "pj.anderesModell": "This project file belongs to another model:",
    "pj.trotzdem": "Open anyway? Tasks that do not exist here are skipped.",
    "pj.geoeffnet": (name, n) => `Project "${name}" opened${n ? `, ${n} scenario(s)` : ""}. Ctrl+Z takes it back.`,
    "pj.nichtGeoeffnet": "Project not opened.",
    "pj.zwischenstand": "Save checkpoint", "pj.zwischenstandTitel": "Download a numbered copy of the planning state as a backup; the working file stays (Ctrl+Shift+S)",
    "pj.zwischenstandGespeichert": (name) => `Checkpoint saved: ${name} (in the downloads folder).`,
    "pj.gespeichert": (name) => `Saved: ${name} (in the downloads folder).`,

    "tp.typ.EA": "FS", "tp.typ.AA": "SS", "tp.typ.EE": "FF", "tp.typ.AE": "SF",
    "q.keinPlan": "The model holds no schedule.", "q.skizze": "sketch", "q.eigen": "from the model",
    "q.warnung": (alt) => `The schedule has changed and so have the tasks. The actuals, own changes, baselines and own column values of the schedule “${alt}” are kept and come back when you switch back. Undo with Ctrl+Z.`,
    "q.nurSkizze": "Belongs to the sketch. The schedule now comes from the model, with its own tasks, durations and links.",
    "tp.quelle": "Schedule", "tp.q.skizze": "Sketch", "tp.q.modell": (n) => `from the model (${n} tasks)`,
    "tp.quelleTitel": "Sketch: the app plans the tasks from the building elements and its assumptions. From the model: the schedule the IFC itself carries (IfcWorkSchedule), with its tasks, durations and links.",
    "tp.ohneVorgang": (n) => `${n} building elements in no task`, "tp.gl.modell": "as in the model",
    "tp.gliederung": "Outline",
    "tp.gl.abschnitt": "Section › Storey", "tp.gl.geschoss": "Storey › Section", "tp.gl.gewerk": "Trade › Section", "tp.gl.flach": "no outline",
    "tp.gl.geschossVe": "Storey › Work package", "tp.gl.ve": "Work package › Storey", "tp.gl.ohneVe": "no work package",
    "tp.filter": "Filter", "tp.f.alle": "All tasks", "tp.f.kritisch": "Critical tasks", "tp.f.geaendert": "Changed tasks",
    "tp.f.auswahl": "Selected", "tp.f.laufend": "In progress at cut-off",
    "tp.suchen": "Search …", "tp.suchenTitel": "Search tasks",
    "tp.zoom": "Zoom", "tp.z.tage": "Days", "tp.z.wochen": "Weeks", "tp.z.monate": "Months",
    "tp.balken": "Bars", "tp.b.kritisch": "Critical path", "tp.b.abschnitt": "Section", "tp.b.gruppe": "Trade group",
    "tp.kolonnen": "Crew links",
    "tp.aufTitel": "Expand all outline levels", "tp.zuTitel": "Collapse all",
    "tp.undo": "Undo (Ctrl+Z)", "tp.redo": "Redo (Ctrl+Y)",
    "tp.basisWeg": "Clear baseline",
    "tp.reset": "Discard changes", "tp.resetTitel": "Discard all changes to tasks",
    "tp.import": "Import (.xml)",
    "tp.h.nr": "ID", "tp.h.indTitel": "Indicators", "tp.h.name": "Task name", "tp.h.dauer": "Duration", "tp.h.anfang": "Start",
    "tp.h.ende": "Finish", "tp.h.vor": "Predecessors", "tp.h.puffer": "Float", "tp.h.pufferTitel": "Total float in working days",
    "tp.h.abg": "% compl.", "tp.h.bauteile": "Elements",
    "tp.griff": "Drag: change the width of table and chart",
    "tp.t": "d",
    "tp.vorUnklar": (teil) => `I do not understand "${teil}". Example: 12;15SS+2 d`,
    "tp.vorKeinVorgang": (n) => `ID ${n} is not a task (summary tasks cannot be predecessors).`,
    "tp.vonHand": "changed by hand",
    "tp.einschr": (d) => `Constraint: start no earlier than ${d}`,
    "tp.einschrLv": (d, los, z, n) => `Start no earlier than ${d} — from LV-Studio: ${los}${z ? `, awarded ${z}` : ""}${n != null ? ` + ${n} days lead time` : ""}`,
    "tp.fb": "Earliest start …", "tp.fbTitel": "Read lvstudio-fruehester-beginn/1 from LV-Studio: per lot award date + lead time as \"start no earlier than\"",
    "tp.fbWeg": "Remove the earliest start from LV-Studio",
    "tp.fbGelesen": (l, v, s, o) => `${l} ${l === 1 ? "lot" : "lots"} from LV-Studio: ${v} ${v === 1 ? "task" : "tasks"} with "start no earlier than", ${s} ${s === 1 ? "task starts" : "tasks start"} later because of it (with successors)${o.length ? `; no task for: ${o.join(", ")}` : ""}.`,
    "fb.format": (f) => `Expected "earliest start" from LV-Studio (lvstudio-fruehester-beginn/1); the file has "${f}".`,
    "fb.leer": "The file names no lot with a \"not before\" date.",
    "tp.kolonneAuf": (liste) => `Also a crew link to ID ${liste}`,
    "tp.mehrTitel": "More tools: status date and baseline, columns, import and export, print, additional tasks", "tp.zusatz": "Additional tasks …", "tp.zusatzTitel": "Tasks without building elements: site set-up, scaffold, final cleaning, handover — switch on and off, change durations",
    "tp.gl.zusatz": "Additional tasks", "tp.teil.boden": "slab below",
    "zu.titel": "Additional tasks (without building elements)",
    "zu.hinweis": "They are in the Gantt chart and on the critical path, not in the 3D model. “Gerüst aufbauen” (scaffold up) rises storey by storey with the shell; its duration is the lag after the top storey. “Gerüst vorhalten” (scaffold standing) runs from the end of erecting to the start of dismantling. A task whose anchor finds no tasks (no façade: no scaffold) is left out.",
    "zu.h.an": "On", "zu.h.name": "Task", "zu.h.gewerk": "Done by", "zu.h.dauer": "Duration (WD)", "zu.h.anker": "Place in the plan", "zu.h.oz": "LV items (OZ)",
    "zu.ozTitel": "Items whose value this task earns, e.g. 07.01.0010; several separated by ;",
    "zu.anker.start": "at the start", "zu.anker.ende": "at the end",
    "zu.anker.vor": (g) => `before ${g}, after the shell of the top storey`, "zu.anker.nach": (g) => `after ${g}`,
    "zu.anker.mit": (g) => `with ${g}, storey by storey`, "zu.nachlauf": "Lag after the top storey (WD): last lift, top guardrail",
    "zu.anker.zwischen": (a, b) => `from the end of ${a} to the start of ${b}`,
    "zu.folgt": "from the plan", "zu.nichtImPlan": "not in the plan (no matching tasks)",
    "zu.zuruecksetzen": "Restore defaults", "zu.fertig": "Done",
    "zu.id": (id) => `“${id}” is not a valid identifier (letters, digits, - and _).`,
    "zu.anker": (a) => `“${a}” is not a valid place in the plan (start, ende, vor:trade, nach:trade, mit:trade, zwischen:id,id).`,
    "tp.dauerMin": "Duration in working days, at least 1.",
    "tp.einschrGesetzt": (d) => `Constraint set: start no earlier than ${d}. Clearing the cell removes it.`,
    "tp.monate": ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    "tp.kw": "Wk",
    "tp.stichtag": (d) => `Cut-off ${d}`,
    "tp.balkenTitel": (name, a, e, dauer, puffer) => `${name}\n${a} – ${e} · ${dauer} wd · float ${puffer} wd\nDrag: move · right end: duration`,
    "tp.verschoben": (gewerk, d) => `"${gewerk}": start no earlier than ${d}. Earlier only works if the predecessors allow it.`,
    "tp.verworfen": "All changes to tasks discarded.",
    "tp.importiert": (a, b) => `${a} tasks recognised, ${b} with changes taken over.`,

    "bp.name": (n) => `Baseline ${n}`,
    "ist.datum": (d) => `"${d}" is not a date. Example: 12/04/2027 or 2027-04-12`,
    "ist.keineMenge": "This task has no quantity; please enter a %.",
    "ist.menge": (g, e) => `Quantity between 0 and ${g} ${e}.`,
    "ist.prozent": "% complete between 0 and 100.",
    "ist.rest": "Remaining duration in working days, 0 or more.",
    "ist.nachStatus": (d, s) => `${d} is after the status date ${s}. Actuals only exist up to the status date.`,
    "ist.vorBeginn": (d, s) => `${d} is before the start of works ${s}.`,
    "ist.endeVorAnfang": (e, a) => `Actual finish ${e} is before the actual start ${a}.`,
    "ist.unbekannt": (s) => `There is no task ${s}.`,
    "ist.import.unbekannt": (x) => `"${x}": no task (ID, name) and no element (GlobalId) found.`,
    "ist.import.leer": "No actuals in this row.",
    "ist.import.elementDatum": "For an element please give an actual start or finish.",
    "ist.kurz.offen": "not started", "ist.kurz.ab": (d) => `from ${d}`, "ist.kurz.fertig": (a, e) => `${a} – ${e} done`,
    "ist.kurz.rest": (n) => `${n} d left`,
    "ampel.fertig": "done", "ampel.verspaetet": "late", "ampel.verschoben": "shifted (knock-on)", "ampel.voraus": "ahead", "ampel.plan": "on time", "ampel.offen": "not started",
    "feld.typUnbekannt": (t) => `Unknown column type "${t}".`,
    "feld.name": (n) => `Column ${n}`,
    "feld.unbekannt": (id) => `There is no column ${id}.`,
    "feld.keineOption": (w, liste) => `"${w}" is not a choice of this column (${liste || "none"}).`,
    "feld.typ.text": "Text", "feld.typ.zahl": "Number", "feld.typ.datum": "Date", "feld.typ.auswahl": "Choice",
    "tab.datumUnklar": (x) => `"${x}" is not a date. Example: 12/04/2027`,
    "tab.zahlUnklar": (x) => `"${x}" is not a number.`,
    "tab.nichtBearbeitbar": (n) => `The column "${n}" is calculated and cannot be edited.`,
    "tab.satzName": "Please give the column set a name of its own (not \"standard\" or \"sollist\").",
    "tab.eigeneSpalte": (typ) => `Own column (${typ})`,
    "tp.h.ampelTitel": "Traffic light: on time, late, ahead, done (against the baseline)", "tp.h.id": "ID",
    "tp.h.idTitel": "Fixed task number, e.g. for importing actuals", "tp.h.gewerk": "Trade", "tp.h.geschoss": "Storey",
    "tp.h.abschnitt": "Section", "tp.h.anfangTitel": "Editing sets \"start no earlier than\"",
    "tp.h.menge": "Actual qty", "tp.h.mengeTitel": "Quantity done of the total, in the task's main unit",
    "tp.h.istAnfang": "Act. start", "tp.h.istEnde": "Act. finish", "tp.h.rest": "Rem.", "tp.h.restTitel": "Remaining duration in working days",
    "tp.h.basisAnfang": "BL start", "tp.h.basisEnde": "BL finish",
    "tp.h.abwAnfang": "Start var.", "tp.h.abwEnde": "Finish var.", "tp.h.abwDauer": "Dur. var.",
    "tp.h.abwTitel": "Variance against the baseline in working days (+ = later/longer)",
    "tp.f.verspaetet": "Late tasks", "tp.f.fertig": "Finished tasks", "tp.f.begonnen": "Started, not finished",
    "tp.b.sollist": "Planned/actual (traffic light)",
    "tp.sucheIn": "in", "tp.sucheAlle": "all columns",
    "tp.status": "Status date", "tp.statusTitel": "Date of the actuals (end of this day). Unfinished work is rescheduled after it; the critical path and the end follow.",
    "tp.statusStichtag": "= cut-off", "tp.statusStichtagTitel": "Set the status date to the cut-off date (red line)",
    "tp.statusWeg": "Remove the status date", "tp.statusLinie": (d) => `Status date ${d}`,
    "tp.basisplan": "Baseline", "tp.basisKeiner": "— no comparison", "tp.basisNeu": "+ Baseline",
    "tp.basisNeuTitel": "Save the current plan as a (further) baseline, e.g. \"Contract programme\"",
    "tp.basisFrage": "Name of the baseline (the same name replaces it)", "tp.basisVorschlag": (d) => `As of ${d}`,
    "tp.basisGespeichert": (n) => `Baseline "${n}" saved: grey bars and variances refer to it from now on.`,
    "tp.basisLoeschenFrage": (n) => `Delete baseline "${n}"?`,
    "tp.spalten": "Columns …", "tp.spaltenTitel": "Show, hide and order columns, add own columns",
    "tp.satz": "Columns", "tp.satz.standard": "Standard", "tp.satz.sollist": "Planned/actual",
    "tp.gemeinsam": "Edit together …", "tp.gemeinsamTitel": "Set one value for all selected tasks (Ctrl+click, Shift+click selects several)",
    "tp.istImport": "Import actuals …", "tp.istImportTitel": "Take actuals over from Excel (paste) or a CSV file, with a preview",
    "tp.csv": "CSV", "tp.csvTitel": "Download the visible table as CSV for Excel",
    "tp.kopiert": (z, s) => `${z} × ${s} cells copied (for Excel).`,
    "tp.eingefuegt": (n, u) => `${n} cells pasted${u ? `, ${u} calculated ones skipped` : ""}. Ctrl+Z takes it all back.`,
    "tp.einfuegenFehler": (n, m) => `${n} cells not taken over, e.g.: ${m}`,
    "tp.ausgefuellt": (n) => `${n} cells filled down.`, "tp.geleert": (n) => `${n} cells cleared.`,
    "tp.zurueckgenommen": "That would make a cycle in the predecessors; nothing changed.",
    "tp.kopfTitel": (lang) => `${lang ? lang + "\n" : ""}Click: select the whole column · ⇅ sort · drag the right edge: width`,
    "tp.sortieren": "Sort",
    "tp.importiertIst": (a, b, c) => `${a} tasks recognised, ${b} with changes, ${c} with actuals taken over.`,
    "sp.titel": "Table columns", "sp.hoch": "up", "sp.runter": "down",
    "sp.hinweis": "Tick = visible. Drag or ↑↓ to order. Drag the right edge of a column header for its width. Everything is saved with the project.",
    "sp.satzMerken": "Remember as column set …", "sp.satzFrage": "Name of the column set", "sp.satzLoeschen": "Delete column set",
    "sp.eigene": "Own column", "sp.name": "Name", "sp.namePlatzhalter": "e.g. Subcontractor", "sp.typ": "Type",
    "sp.optionen": "Choices", "sp.optionenPlatzhalter": "separated by ;, e.g. Miller Ltd; Smith Construction",
    "sp.anlegen": "Add", "sp.loeschen": "Delete column", "sp.loeschenFrage": (n) => `Delete column "${n}" with all its values?`,
    "sp.eigen": "own column", "sp.fertig": "Done",
    "gm.titel": (n) => `Edit ${n} tasks together`, "gm.spalte": "Column", "gm.wert": "Value",
    "gm.hinweis": "Applies to all selected tasks, as one step (Ctrl+Z). Leave empty to clear the value.",
    "gm.keine": "Please select tasks first (Ctrl+click or Shift+click in the table).",
    "dlg.ok": "Apply", "dlg.abbrechen": "Cancel",
    "im.titel": "Import actuals",
    "im.hinweis": "Select the rows in Excel, copy them and paste them here, or choose a CSV file. Columns: <b>task ID</b> (like V012), <b>name</b> or <b>element GlobalId</b>; <b>actual start</b>; <b>actual finish</b>; <b>quantity</b> or <b>%</b>; optionally <b>remaining duration</b>. With a header row in any order, without one in this order. Empty cells change nothing. MS Project XML goes through \"Import (.xml)\".",
    "im.datei": "CSV file …", "im.vorschau": "Preview",
    "im.h.zeile": "Row", "im.h.vorgang": "Task", "im.h.vorher": "before", "im.h.nachher": "after", "im.h.meldung": "Message",
    "im.uebernehmen": (n) => `Change ${n} tasks`, "im.keine": "No changes found.",
    "im.zusammen": (n, f, a) => `${n} rows read, ${f} with errors (skipped), ${a} tasks change.`,
    "im.fertig": (n, f) => `Actuals taken over: ${n} rows, ${f} with errors skipped. Ctrl+Z takes it back.`,
    "3d.f.sollist": "Planned/actual", "3d.sollistSoll": (n) => `planned = ${n}`, "3d.sollistOhne": "no baseline: planned = plan",
    "3d.melden": (b, v) => `${b} element(s) · ${v} task(s)`,
    "3d.melden.fertig": "✓ finished on", "3d.melden.begonnen": "▶ started on", "3d.melden.offen": "↺ reset",
    "3d.melden.fuer": "for", "3d.melden.bauteile": "selected elements", "3d.melden.vorgaenge": "whole tasks",
    "3d.melden.hinweis": "Ctrl+click selects more elements.",
    "3d.melden.ok": (n) => `Feedback saved: ${n} task(s) updated. Ctrl+Z takes it back.`,
    "kz.status": "Status", "kz.abwEnde": "End vs. baseline", "kz.verspaetet": "late", "kz.verschoben": "shifted",

    "tp.drucken": "Print …", "tp.druckenTitel": "Print the bar chart or save it as PDF (A4, A3, A1 landscape)",
    "dr.dialog": "Print bar chart / PDF", "dr.titel": "Construction programme", "dr.titelFeld": "Title", "dr.papier": "Paper", "dr.quer": "landscape",
    "dr.von": "from", "dr.bis": "to", "dr.spalten": "Columns", "dr.wieTabelle": "as in the table", "dr.gliederung": "group by section and storey",
    "dr.drucken": "Print / save as PDF", "dr.info": (n, p) => `${n} page(s) ${p} landscape. In the print dialog choose "Save as PDF" for a PDF file; margins "none".`,
    "dr.bauzeit": (a, e) => `Construction ${a} – ${e}`, "dr.stand": (d) => `As of ${d}`, "dr.status": (d) => `Status date ${d}`, "dr.basis": (n) => `Baseline "${n}"`,
    "dr.zeitraum": (a, e) => `Period ${a} – ${e}`, "dr.seite": (i, n) => `Page ${i} of ${n}`,
    "dr.l.normal": "Task", "dr.l.kritisch": "critical", "dr.l.fertig": "done", "dr.l.basis": "Baseline", "dr.l.status": "Status date",

    "sz.spitze": "Peak", "sz.spitzeTitel": "Most packages at work on one day", "sz.mio": "€m",
    "sz.kurve": "planned cash flow (cumulative)", "sz.variieren": "Vary automatically",
    "sz.variierenHinweis": "Plans every combination of sections per building and the same number of crews per trade, and proposes the shortest duration with the steadiest load (★). Nothing changes until you \"take over\".",
    "sz.maxBa": "at most sections", "sz.kolBereich": "Crews per trade", "sz.durchrechnen": "Calculate", "sz.rechnet": "calculating …",
    "sz.ergebnis": (n) => `${n} variants planned, the fastest:`, "sz.kolJe": "Crews/trade", "sz.streuung": "Spread",
    "sz.streuungTitel": "Standard deviation of packages per day: smaller = steadier", "sz.uebernehmen": "take over",

    "tp.kt": "cd", "ti.takt": "Takt", "box.regeln": "Trade sequence (rules)", "box.konflikte": "Conflicts",
    "st.konflikte": (n) => `${n} confl.`,
    "rg.hinweis": "The sequence applies to all sections and storeys at once. Lag in working days (wd) or calendar days (cd), e.g. screed → floor finish: FS + 21 cd drying. \"Above\" reaches over storeys: the façade and windows of a storey wait for the slab two storeys above in the same section, the top storeys for the top slab.",
    "rg.darueber": "Above", "rg.darueberText": (n) => `${n} ${n === 1 ? "storey" : "storeys"} above`, "rg.darueberTitel": "Storeys above: 0 = on the same spot; n = the predecessor n storeys higher in the same section, at most on the top storey that has it",
    "rg.vor": "Predecessor", "rg.nach": "Successor", "rg.typ": "Type", "rg.abstand": "Lag", "rg.at": "wd", "rg.kt": "cd",
    "rg.entfernen": "Remove rule", "rg.hinzu": "+ Rule", "rg.reset": "All rules to default",
    "rg.selbst": (g) => `"${g}" cannot be its own predecessor.`,
    "rg.doppelt": (v, g, n) => `The rule "${v}" → "${g}"${n ? ` (${n} ${n === 1 ? "storey" : "storeys"} above)` : " on the same spot"} exists already.`,
    "lp.titel": "Line of balance (location–time)", "lp.hinweis": "Each trade is a line through sections and storeys; flat lines = slow, crossings = overtaking.",
    "lp.konflikte": "Conflicts in red", "tk.titel": "Takt plan", "tk.hinweis": "One box per takt area (building · storey · section) and week in the trade colour; the trades run as a stair through the building.", "tk.ansicht": "View", "tk.taktplan": "Takt plan", "tk.linienplan": "Line of balance",
    "al.titel": "Crew load per trade and week", "al.gewerk": "Trade", "al.kol": "Crews",
    "al.hinweis": (s, g) => `Red frame: more packages at once than crews. Peak ${s} packages on one day, spread ${g}.`,
    "kf.hinweis": "The check only reports, it changes nothing. A click selects the tasks and jumps to the date.",
    "kf.n.ort": "same spot", "kf.n.abstand": "lag", "kf.n.kolonne": "crew",
    "kf.nurWarnungen": (n) => `warnings only (${n} hints hidden)`,
    "kf.ort": (a, b, o, n, d) => `${a} and ${b} at the same time in ${o}: ${n} wd from ${d}`,
    "kf.abstand": (a, b, o, soll, e, ist) => `${a} → ${b} in ${o}: lag ${soll} ${e} required, ${ist} wd kept`,
    "kf.kolonne": (g, n, k, d, tage) => `${g}: ${n} packages at once with ${k} crew(s), from ${d}, ${tage} wd`,
    "kf.keine": "No conflicts.", "kf.mehr": (n) => `… and ${n} more`,

    "kosten.art": (a) => `Unknown price kind "${a}" (position, gewerk or kg).`,
    "kosten.zeileUnklar": "Row without a kind (position, gewerk, kg) or key.",
    "kosten.lvKeinJson": "The file is not a JSON file.",
    "kosten.lvFormat": (f) => `Expected an LV export from LV-Studio (lvstudio-lv/1); the file has "${f}".`,
    "kosten.zielUnklar": (z) => `"${z}" is neither a task (V012), an item (1.01.0010) nor a lot (Lot 1).`,
    "tp.h.kosten": "Cost", "tp.h.kostenTitel": "Cost of the task: quantity of its elements × unit price",
    "tp.h.kostenPv": "Planned", "tp.h.kostenPvTitel": "Planned value up to the cut-off date (after the baseline)",
    "tp.h.kostenEv": "Earned", "tp.h.kostenEvTitel": "Earned value: actual quantity × unit price",
    "tp.h.kostenAc": "Actual cost", "tp.h.kostenAcTitel": "Payments and invoices that fall on the task",
    "tp.satz.kosten": "Costs",
    "ti.kosten": "Costs", "st.mio": (x) => `€${x}m`,
    "ko.tabelle": "Table", "ko.mio": (x) => `${x} m`,
    "ko.t.positionen": "Cost tracking per BoQ item", "ko.t.vorgaenge": "per task", "ko.t.lose": "per lot", "ko.t.gewerke": "per trade",
    "ko.t.kg": "per cost group", "ko.t.vergabe": "per work package (Vergabeeinheit)", "ko.t.wochen": "Cash flow per week", "ko.t.leistungsmeldung": "Progress report at the cut-off date",
    "ko.csvTitel": "This table as CSV for Excel (; and UTF-8)", "ko.alle": "All tables", "ko.alleTitel": "Download all eight tables as CSV",
    "ko.json": "Plan + costs (JSON)", "ko.jsonTitel": "Plan with the cost evaluation (bauablauf-kosten/1) for other tools and the Blender export",
    "ko.gesamt": "Total", "ko.pv": "Planned", "ko.ev": "Earned", "ko.ac": "Actual cost", "ko.stichtag": "Cut-off",
    "ko.voll": (a, b, c, d) => `${a} of ${b} cost lines with a price, ${c} of ${d} elements without a price.`,
    "ko.vollMengen": (x) => `Without a price: ${x}.`,
    "ko.basis": (n) => `planned = baseline "${n}"`, "ko.ohneBasis": "no baseline: planned = current plan",
    "ko.acOhneZiel": (e) => `${e} actual cost not assigned`,
    "ko.l.basis": "Planned (baseline)", "ko.l.aktuell": "Planned (current)", "ko.l.ev": "Earned", "ko.l.ac": "Actual cost",
    "ko.preise": "Prices",
    "ko.preiseHinweis": "Priority: LV-Studio (award) › IFC cost schedule › this table. It lists items without a price and benchmarks per trade or cost group for elements in no item. No prices are bundled.",
    "ko.preiseCsv": "Price table (CSV)", "ko.preiseImport": "Read price table …",
    "ko.art.position": "Item", "ko.art.gewerk": "Trade", "ko.art.kg": "CG", "ko.ohnePreis": "no price",
    "ko.allePreise": "All items have a price from the model or LV-Studio, and all elements are in an item.",
    "ko.lv": "Prices from LV-Studio",
    "ko.lvHinweis": "LV export from LV-Studio (lv.json, format lvstudio-lv/1): per item the awarded price from the X86 (else X84), matched by the full item number with its lot. Goes before the IFC cost schedule.",
    "ko.lvImport": "Read lv.json …", "ko.lvWeg": "Remove LV-Studio prices", "ko.lvStand": (n) => `${n} ${n === 1 ? "item" : "items"} with a price from LV-Studio.`,
    "ko.ist": "Actual costs (payments, invoices)",
    "ko.istHinweis": "Per row date, amount and what for: task (V012), item (1.01.0010) or lot (Lot 1). An amount per lot or task is spread over the items by value.",
    "ko.h.datum": "Date", "ko.h.betrag": "Amount", "ko.h.ziel": "for", "ko.h.text": "Text",
    "ko.zielPlatzhalter": "Lot 1, item or V012", "ko.textPlatzhalter": "e.g. 2nd payment",
    "ko.istEinfuegen": "Paste from Excel: date ⇥ amount ⇥ lot/item/task ⇥ text", "ko.istUebernehmen": "Take pasted rows over",
    "ko.istEntfernen": "Delete entry", "ko.keineIst": "none yet",
    "ko.preiseGelesen": (n, f) => `${n} prices taken over${f ? `, ${f} rows not readable` : ""}.`,
    "ko.lvGelesen": (n, o) => `${n} ${n === 1 ? "price" : "prices"} from LV-Studio taken over${o ? `, ${o} items without a match in the model` : ""}.`,
    "ko.lvMehr": (a, m, b) => [a ? `${a} ${a === 1 ? "lot" : "lots"} with a contractor.` : "", m ? `${m} ${m === 1 ? "item" : "items"} split over the elements by LV-Studio's quantity lines${b ? ` (${b} ${b === 1 ? "line" : "lines"} without an element in the model)` : ""}.` : ""].filter(Boolean).join(" "),
    "ko.istGelesen": (n, f) => `${n} actual costs taken over${f ? `, ${f} rows with errors` : ""}.`, "ko.zeile": (n) => `Row ${n}`,

    "3d.ansicht": "View", "3d.farbe": "Colour", "3d.f.status": "Status", "3d.f.abschnitt": "Section", "3d.f.gruppe": "Trade group", "3d.f.gewerk": "Trade",
    "3d.wachsen": "Walls grow", "3d.linien": "Cut lines",
    "3d.senkrecht": "vertical", "3d.senkrechtTitel": "vertical line (constant x)",
    "3d.waagrecht": "horizontal", "3d.waagrechtTitel": "horizontal line (constant y)",
    "3d.zeichenHilfe": "Click = set or pick a line · click beside the building or <kbd>Esc</kbd> = drop the pick · drag = move · <kbd>Del</kbd>/right click = delete · <kbd>R</kbd> direction · <kbd>Esc</kbd> without a pick = done",
    "3d.linieLoeschen": "Delete line", "3d.linieLoeschenTitel": "delete the picked cut line (Del)",
    "3d.zeichenNavi": "right drag = turn · wheel = zoom · middle or Shift + right = pan",
    "3d.zeichenHilfeTitel": "Mouse and keys while drawing",
    "3d.draufsicht": "Top view", "3d.draufsichtTitel": "look straight down on the building again",
    "3d.fertig": "Done", "3d.abspielen": "Play",
    "3d.grundriss": (g) => `Plan cut ${g}`,
    "3d.gesamt": "Whole building", "3d.schnitt": "Cutaway (façade south/east open)", "3d.schnittKurz": "Cutaway",
    "3d.schnittLabel": "Cutaway, façade south/east open", "3d.collage": "Collage of all views", "3d.collageKurz": "Collage",
    "3d.inArbeit": "in progress", "3d.fertigLegende": "done: material colour · ceilings and glass see-through",
    "3d.zeichenInfo": (n, g) => `${n} sections, ${g} walls/columns cut per storey`,
    "3d.bauzeit": (w) => `duration <b>${w} weeks</b>`,
    "3d.keinRecorder": "This browser cannot record videos (MediaRecorder missing).",
    "3d.aufnahme": (i, n, name, p) => `Recording ${i}/${n} · ${name} · ${p} %`,

    "mg.kg3": "300 Building – Structure", "mg.kg4": "400 Building – Services",
    "mg.g.lv": "BoQ positions (from the IFC cost schedule)", "mg.g.gewerk": "Trade", "mg.g.kg": "Cost group DIN 276",
    "mg.g.geschoss": "Storey", "mg.g.abschnitt": "Section", "mg.g.klasse": "IFC class",
    "mg.suchenTitel": "Search quantities", "mg.stand": "Progress at the cut-off date", "mg.auf": "Expand all",
    "mg.csv": "Export CSV", "mg.ohneVorgang": "no task",
    "mg.h.oz": "Item", "mg.h.kurztext": "Short text", "mg.h.menge": "Quantity", "mg.h.einh": "Unit", "mg.h.ep": "Unit price", "mg.h.gp": "Total",
    "mg.h.gruppe": "Group / element", "mg.h.erbracht": "done", "mg.h.herkunft": "Source",
    "mg.verknuepft": "linked elements", "mg.fest": "fixed quantity in the cost schedule",
    "mg.summe": "Total net", "mg.erbrachtSumme": (e) => `${e} done`,

    "box.abschnitte": "Construction sections", "box.kolonnen": "Crews per trade", "box.kalender": "Working calendar",
    "box.leistung": "Output rates per trade", "box.szenarien": "Scenarios", "box.filme": "Films",
    "hilfe": HILFE_EN, "hilfe.ok": "Got it",
    "menue": "Menu", "stationen": "Stations",
    "fe.eigenschaften": "Properties", "fe.gliederung": "Model outline", "fe.ablage": "Files", "fe.links": "Docked left",
    "ag.modell": "Model", "ag.imProgramm": "in the app", "ag.projekt": "Project file", "ag.geoeffnet": (u) => `opened ${u}`, "ag.gespeichert": (u) => `saved ${u}`,
    "ag.keinProjekt": "Not saved or opened in this session yet.", "ag.zwischenstand": "Last checkpoint",
    "ag.zwischenstandNr": (n) => `Last no. ${n} in this project, none in this session yet.`, "ag.exporte": "Last exported", "ag.keineExporte": "Nothing exported yet.",
    "ag.hinweis": "The browser cannot see folders: these are the files of this session. Open and save go through the browser's dialogs.", "fe.hinweise": "Notes", "fe.sperren": "Lock docking: the next window stacks below", "fe.rechts": "Docked right", "fe.schliessen": "Close",
    "le.ausklappen": "Expand bar", "le.einklappen": "Collapse bar", "fuge.name": "Drag the gap to resize the windows (double-click: default)", "mp.kasten": "Model check",
    "eg.leer": "Select an element in 3D or a task in the schedule.", "eg.bauteil": "Element", "eg.vorgangTitel": "Task", "eg.vonN": (i, n) => `${i} of ${n}`,
    "eg.klasse": "Class", "eg.name": "Name", "eg.geschoss": "Storey", "eg.abschnitt": "Section", "eg.vorgang": "Task", "eg.gewerk": "Trade",
    "eg.anfang": "Start", "eg.ende": "Finish", "eg.dauer": "Duration", "eg.puffer": "Float", "eg.at": "wd",
    "lp.verweis": (n) => `${n} ${n === 1 ? "conflict" : "conflicts"}: Notes`, "menue.sprache": "Language", "menue.ueber": "About Bauablauf-Studio",
    "kopf.thema": "Light / dark", "kopf.praesentation": "Presentation", "kopf.zurueck": "End the presentation (Esc)", "kopf.vollbild": "Full screen", "kopf.verkleinern": "Exit full screen",
    "tipp.station.modell.kurz": "The building in 3D, played over the construction period",
    "tipp.station.modell.lang": "The 3D model shows the building on the key date: ▶ plays the sequence, the slider sets the day. View and colour choose what you see, such as a section, a storey or a construction section. Clicking an element shows its task.",
    "tipp.station.abschnitte.kurz": "Set construction sections, crews, calendar and output rates",
    "tipp.station.abschnitte.lang": "Here the building is split into construction sections: take the suggestion ★ or draw your own cut lines (click a line to pick it, Del deletes it; turn with the right mouse button, zoom with the wheel). Crews, the working calendar and output rates decide how long each trade takes. Every change recalculates the schedule at once.",
    "tipp.station.terminplan.kurz": "Tasks, durations and dependencies like in MS Project",
    "tipp.station.terminplan.lang": "The schedule comes from the model, the sections and the rules; durations, predecessors and starts can be changed by hand. The critical path is red, a baseline grey. The column set Planned/actual records actual data, and export and import use MS Project XML and CSV.",
    "tipp.station.takt.kurz": "Trade sequence, takt plan, line of balance, crew load and conflicts",
    "tipp.station.takt.lang": "The takt plan shows a box per takt area and week in the trade colour, the line of balance (switch in the window head) each trade as a line through sections and storeys. The trade sequence sets predecessors and lags for all places at once, also over storeys: windows wait for the slab two storeys above. Crew load and conflicts report too many work packages or two trades in one place; they change nothing.",
    "tipp.station.mengen.kurz": "Quantities from the model, by item, trade, storey or section",
    "tipp.station.mengen.lang": "Quantities come from the IFC model and expand down to the single element. Progress shows how much is built by the key date. A click highlights the elements in 3D; as CSV the lists go on, for example into the bill of quantities.",
    "tipp.station.kosten.kurz": "Costs per task, S-curve, planned and actual on the key date",
    "tipp.station.kosten.lang": "Cost is quantity times unit price; prices come from LV-Studio, the IFC cost plan or your own price table. The S-curve compares planned value, earned value and actual cost. No prices are included; what has no price is counted.",
    "tipp.station.filme.kurz": "Films of the construction sequence, in the browser or as a Blender job",
    "tipp.station.filme.lang": "The films show the sequence as video, also as a collage of the whole building, the storeys and the section. In the browser it is quick, a Blender render job gives full quality. The scenarios for comparing are in the left bar.",
    "tipp.station.weitere.kurz": "What has no fixed place is here",
    "tipp.station.weitere.lang": "This station only appears when a function has no fixed place in the layout. That way every function stays reachable.",
    "tipp.baustein.ansicht.kurz": "The building in 3D on the key date; clicking an element shows its task",
    "tipp.baustein.3d-legende.kurz": "What the colours in 3D mean right now",
    "tipp.baustein.3d-ansichtwahl.kurz": "Whole building, section, per storey or collage",
    "tipp.baustein.3d-farbe.kurz": "Colours by status, section, trade or planned/actual",
    "tipp.baustein.3d-schalter.kurz": "Let walls grow, show cut lines",
    "tipp.baustein.3d-zeitregler.kurz": "▶ plays the sequence; the slider sets the key date",
    "tipp.baustein.terminplan.kurz": "Tasks with duration, predecessors and critical path; editable",
    "tipp.baustein.tp-sollist.kurz": "Status date, key date and baseline for planned/actual",
    "tipp.baustein.tp-spalten.kurz": "Choose a column set, order columns, add your own",
    "tipp.baustein.tp-austausch.kurz": "Actual data, CSV, print, MS Project and earliest start",
    "tipp.baustein.mengen.kurz": "Quantities from the model, expandable down to the element",
    "tipp.baustein.kosten.kurz": "Costs per task and lot, S-curve, planned and actual",
    "tipp.baustein.takt.kurz": "Line of balance and crew load per week",
    "tipp.baustein.regeln.kurz": "Predecessors and lags per trade, for all places at once",
    "tipp.baustein.konflikte.kurz": "Two trades in one place or too few crews; a click jumps there",
    "tipp.baustein.zeitleiste.kurz": "When each trade works; a click sets the key date",
    "tipp.baustein.abschnitte.kurz": "Choose construction sections or draw cut lines",
    "tipp.baustein.kolonnen.kurz": "How many crews per trade work at the same time",
    "tipp.baustein.leistung.kurz": "Output per crew and day; the durations follow from it",
    "tipp.baustein.kalender.kurz": "Public holidays by state and closures such as company holidays",
    "tipp.baustein.szenarien.kurz": "Keep the current state and compare variants",
    "tipp.baustein.filme.kurz": "Videos of the construction sequence, also as a collage",
    "tipp.baustein.kennzahlen.kurz": "Duration, weeks, sections, tasks and critical tasks",
    "tipp.baustein.stand.kurz": "The key date and which trades work on it",
    "tipp.baustein.menue.kurz": "Open project, save as, checkpoint, settings, guide, about",
    "tipp.baustein.verlauf.kurz": "Undo and redo, on every station (Ctrl+Z, Ctrl+Y)",
    "tipp.baustein.speichern.kurz": "Save the whole planning state as a project file (Ctrl+S)",
    "tipp.baustein.thema.kurz": "Light or dark; the choice is remembered",
    "tipp.baustein.vollbild.kurz": "Show the app full screen or make it smaller again",
    "tipp.baustein.eigenschaften.kurz": "What the selected element or task is",
    "tipp.baustein.gliederung.kurz": "Buildings, storeys, sections; a click selects their elements",
    "tipp.baustein.praesentation.kurz": "Large 3D with the date and trades, for meetings; Esc returns",
    "tipp.baustein.zurueck.kurz": "Back to the working view (Esc)",
    "tipp.baustein.ablage.kurz": "Model, project file, last checkpoint and exports of this session",
    "tipp.baustein.modellpruefung.kurz": "Elements with an uncertain assignment; a click selects them in 3D",
    "tipp.baustein.fensterKnopf.kurz": "Opens or closes its window on the right",
    "tipp.baustein.leisteKnopf.kurz": "Expands the bar: the names next to the symbols",
    "tipp.baustein.einstellungen.kurz": "Skin, your own logo for the left bar, this project's trade colours",
    "tipp.baustein.anleitung.kurz": "The whole guide and all tips",
    "tipp.baustein.ansichtKnoepfe.kurz": "The 3D views as buttons",
    "tipp.baustein.abspielen.kurz": "Plays or pauses the construction sequence",
    "tipp.baustein.springe.kurz": "Jumps to a station",
    "tipps.alle": "All tips", "tipps.mehr": "more …", "tipps.keineMehr": "No more tips", "tipps.ausGemacht": "Tips are off. To turn them on again: at the bottom of the guide.", "ei.titel": "Settings", "ei.darstellung": "Appearance", "ei.skin": "Skin", "ei.skinText": "How the program looks: font, corners, lines and selection colour. Every skin has the same parts in the same arrangement, and light and dark; it also recolours the frame; its font may make texts wider or narrower and with them what stands next to them. Kept in this browser.", "ei.logo": "Your logo", "ei.logoText": "Replaces the logo at the bottom of the left bar. It stands left-aligned and as wide as the folded bar; unfolded, the text stands next to it if there is one. Kept in this browser, for every project.", "ei.logoWaehlen": "Choose a logo …", "ei.logoStandard": "Default logo", "ei.logoNeben": "Text next to it", "ei.logoNebenLeer": "no text", "ei.logoKeins": "Default logo (learnbymaking)", "ei.logoArt": "Please choose an image: PNG, JPG, SVG or WebP.", "ei.logoGross": "The image is too large (at most {0} KB).", "ei.logoVoll": "The browser could not store the logo.", "ei.tipps": "Show tips", "ei.tippsText": "briefly when pointing at stations and building blocks, and once on the first visit of each station", "ei.wieder": "Show all tips again", "ei.wiederGemacht": "The first-visit tips will come again.", "ei.farben": "Trade colours", "ei.farbenText": "The colour of each trade in the takt plan, the line-of-balance chart, the crew load, the 3D view (colour “Trade”) and the legends. An own colour belongs to this project and is saved with it; ↶ takes it back.", "ei.farbeVon": "Colour of {0}", "ei.pipette": "Eyedropper", "ei.pipetteTitel": "Pick a colour from the screen", "ei.farbeZurueck": "Reset", "ei.farbeZurueckTitel": "Back to the standard colour {0}", "ei.farbenAlle": "Reset all",
    "st.wo": (n) => `${n} wk`, "st.ba": (n) => `${n} sec.`, "st.vorg": (n) => `${n} tasks`, "st.pos": (n) => `${n} items`,
    "st.bauteile": (n) => `${n} elements`,
    "ti.terminplan": "Schedule", "ti.mengen": "Quantities", "ti.anleitung": "Guide",
    "pr.fertig": "complete",
    "pr.schliessen": "close ×", "ti.modell": "Model", "ti.abschnitte": "Sections", "ti.filme": "Films",
    // building blocks (bs.<id>)
    "ti.weitere": "More",
    "bs.ansicht": "3D view", "bs.3d-legende": "3D: legend", "bs.3d-ansichtwahl": "3D: choose view", "bs.3d-farbe": "3D: colour",
    "bs.3d-schalter": "3D: growing walls, cut lines", "bs.3d-zeitregler": "3D: play and cut-off date",
    "bs.terminplan": "Schedule", "bs.tp-sollist": "Schedule: status date and baseline", "bs.tp-spalten": "Schedule: columns",
    "bs.tp-austausch": "Schedule: import, export, print", 
    "bs.mengen": "Quantities", "bs.kosten": "Costs", "bs.takt": "Takt (line of balance, crew load)", "bs.regeln": "Trade sequence (rules)",
    "bs.konflikte": "Conflicts", "bs.zeitleiste": "Trade timeline", "bs.abschnitte": "Sections", "bs.kolonnen": "Crews",
    "bs.leistung": "Output rates", "bs.kalender": "Working calendar", "bs.szenarien": "Scenarios", "bs.filme": "Films",
    "bs.kennzahlen": "Key figures", "bs.stand": "Status (date, trades at work)", "bs.menue": "Menu", "bs.eigenschaften": "Properties", "bs.gliederung": "Model outline", "bs.praesentation": "Presentation", "bs.zurueck": "End the presentation", "bs.ablage": "Files", "bs.modellpruefung": "Model check", "bs.fensterKnopf": "Symbol for a window", "bs.leisteKnopf": "Expand bar", "bs.einstellungen": "Settings", "bs.verlauf": "Undo, redo", "bs.speichern": "Save project", "bs.thema": "Light / dark", "bs.vollbild": "Full screen",
    "bs.anleitung": "Guide", "bs.ansichtKnoepfe": "3D views as buttons",
    "bs.abspielen": "Play", "bs.marke": "Wordmark", "bs.projektname": "Project name",
    "bs.springe": "Button to a station",
  },
};
