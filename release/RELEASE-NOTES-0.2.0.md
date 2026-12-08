# Bauablauf-Studio 0.2.0 (Beta) – Release-Notes

Stand: 08.12.2026 · Lizenz: GPL-3.0-or-later · Herausgeber: learn-by-making

## Kurz gesagt

Bauablauf-Studio macht aus einem offenen IFC-Modell einen Bauablauf in 4D: Terminplan,
Bauabschnitte, Takt, Mengen und Kosten über die Zeit, mit einer 3D-Ansicht, die mit dem
Balkenplan verbunden ist. Es besteht aus drei Teilen:

- **Modellanalyse** (Python, IfcOpenShell): schlägt je Bauteil Kostengruppe (DIN 276:2018-12),
  Gewerk und Vergabeeinheit vor, mit Begründung und Sicherheit, und je Gebäude Bauabschnitte.
- **Bauablauf-Studio** (Web-App): eine einzige HTML-Datei je Modell. Sie öffnet per
  Doppelklick, läuft offline und schickt nichts ins Netz.
- **Blender-Add-on** (für Bonsai-Nutzer): dieselben Schritte als Knöpfe in Blender, dazu 4D-Filme.

0.2.0 gibt der App ein neues Aussehen mit vier Skins, macht das Zeichnen von Bauabschnitten
bequemer, gibt jedem Gewerk eine feste Farbe und zeigt den Taktplan als Kästchen-Matrix.
Installation und erste Schritte: `ANLEITUNG.md`.

## Haftungshinweis

Dies ist eine Beta. Sie wird unentgeltlich und ohne Gewährleistung bereitgestellt, soweit das
Gesetz es zulässt (GPL, Abschnitte 15 und 16). Terminpläne, Dauern, Mengen und Kosten sind
rechnerische Vorschläge aus dem Modell und aus Demo-Annahmen (Leistungswerte, Abstände, Preise).
Sie sind keine geprüften Planungsgrundlagen und ersetzen keine fachliche Planung und Prüfung.
Prüfe jedes Ergebnis, bevor du es für ein echtes Projekt verwendest. Für Schäden aus der Nutzung
wird nicht gehaftet, außer bei Vorsatz und grober Fahrlässigkeit und soweit zwingende gesetzliche
Vorschriften etwas anderes bestimmen. Der volle Wortlaut steht in `ANLEITUNG.md`.

## Downloads zu diesem Release

| Datei | Was |
|---|---|
| `bauablauf_4d-0.2.0.zip` | Blender-Add-on, *Install from Disk*. Enthält Analyse, App und Skripte unter `vendor/`. |
| `Bauablauf-Studio_Buerohaus_Ziegelhof.html` | die volle Demo-App mit dem Bürohaus Ziegelhof, offline per Doppelklick |
| `Buerohaus_Ziegelhof_Stand_Monat_4.bauablauf.json` | Projektdatei dazu: Terminplan aus dem Modell, Basisplan, Ist-Daten und Abschläge bis 25.06.2027 |
| `Buerohaus_Ziegelhof.ifc` | das Modell des Ziegelhofs (IFC4), zum Ausprobieren im Add-on |
| `Buerohaus_Kastanienhof_4D_Collage.mp4` | Beispielfilm Bürohaus Kastanienhof: ganzes Gebäude, Schnittmodell und jedes Geschoss, 1920 × 1080, 66 s (derselbe Film wie in 0.1.0) |
| `Bauablauf-Studio_Kastanienhof_Titelbild.png` | Titelbild: Kastanienhof in der App, Skin Standard |
| `Bauablauf-Studio_Ziegelhof_Arbeitsflaeche.png` | Bildschirmfoto der Ziegelhof-App, Skin Standard |
| `Bauablauf-Studio_Skins.png` | die vier Skins nebeneinander |
| `SHA256SUMS.txt` | Prüfsummen aller Downloads |

Die gebauten Apps und Filme liegen nicht im Repository; sie entstehen mit den Skripten aus den
Modellen (siehe `README.md`).

## Die zwei Beispiele

- **Bürohaus Ziegelhof** (volle Demo): Bürohaus mit Untergeschoss und vier Geschossen, Stahlbeton
  und Mauerwerk mit WDVS. Rohbau, Ausbau, Beläge, Technik, Räume und Türen; 24 Lose mit 114
  Positionen (erfundene Preise). Der Terminplan aus dem Modell hat 155 Vorgänge vom 01.03.2027 bis
  27.07.2028; die Projektdatei „Stand Monat 4“ zeigt einen Bauablauf mit Verzug und Aufholen
  (Statusdatum 25.06.2027, Prognose Ende 08.08.2028, 8 Arbeitstage hinter dem Basisplan). Die
  Skizze allein aus dem Modell hat 244 Vorgänge und endet am 19.05.2028.
- **Bürohaus Kastanienhof** (Beispielfilm): ein quadratischer Ring von 43,20 × 43,20 m um einen
  begrünten Hof, Untergeschoss und drei Geschosse, Skelett aus Betonfertigteilen,
  Pfosten-Riegel-Fassade. Die Skizze aus dem Modell reicht vom 01.03.2027 bis 12.03.2029.

## Neu in 0.2.0

**Aussehen und Bedienung**
- **Ein Layout** nach dem gemeinsamen Design der learn-by-making-Programme: dunkle Kopfleiste mit
  den Stationen als Reiter, Fenster auf hellem Grund, Leisten links und rechts, Statusleiste.
  Hell oder dunkel, die Schrift Inter eingebettet (läuft offline).
- **Vier Skins**, jeder hell und dunkel: *Standard*, *System OS*, *System MS* und *Architekt*
  (IBM Plex, eingebettet). Ein Skin ändert Farben, Schrift, Ecken und Linien; Teile, Anordnung und
  Größen bleiben gleich. Gewählt unter Einstellungen › Darstellung.
- **Präsentationsmodus**: die 3D-Ansicht als Bühne mit großem Datum, Legende, Ansichten, Farbe,
  Abspielen und Gewerke-Zeitleiste (`Esc` zurück).
- **Rückgängig und Wiederholen in der ganzen App** (Strg+Z, Strg+Y).
- **Eigenes Logo** in der linken Leiste, mit Text daneben.
- **Verschiebbare Fugen** zwischen den Fenstern; Kästen lassen sich auf- und zuklappen.

**Bauabschnitte zeichnen**
- Eine Linie anklicken wählt sie, Entf löscht sie; Strg+Z nimmt genau die letzte Linie zurück,
  auch nach „Fertig“.
- Umsehen beim Zeichnen: rechts ziehen dreht, das Rad zoomt, die mittlere Taste schiebt;
  „Draufsicht“ sieht wieder senkrecht von oben. Neue Linien liegen dort, wo der Mauszeiger den
  Boden des untersten Geschosses trifft.

**Farbe je Gewerk**
- Jede Arbeitsstufe hat eine **feste Farbe**, keine Farbe kommt doppelt vor. Taktplan,
  Linienplan, Auslastung, 3D (Farbe „Gewerk“) und Legenden verwenden sie.
- **Eigene Gewerkfarben** unter Einstellungen › Gewerkfarben, mit Pipette. Sie gehören zum
  Projekt und werden mit ihm gespeichert.
- **Filme in Gewerkfarbe**: im Add-on und mit `render_4d.py --farbe=gewerk`, mit Legende.
- **Taktplan als Kästchen-Matrix**: Zeilen sind die Taktbereiche (Gebäude, Geschoss,
  Bauabschnitt), Spalten die Wochen, jedes Kästchen in der Farbe des Gewerks, das dort arbeitet.
  Der Linienplan bleibt als zweite Ansicht.

**Speichern**
- **Zwischenstand speichern** (☰ oder Strg+Umschalt+S): lädt eine nummerierte Kopie als
  Sicherung herunter, `<Datei> Stand 03 <Datum>.bauablauf.json`. Die Arbeitsdatei behält ihren
  Namen.
- Das Öffnen einer Projektdatei setzt den Namen, unter dem „Projekt speichern“ von da an
  speichert. „Projekt speichern unter …“ schlägt weiter den Namen des Modells vor.

**Auf der Kommandozeile**
- `app/cli.mjs` geht denselben Weg zum Plan wie die App: gewählter Basisplan, Abweichungen,
  Kosten und Gewerkfarben stehen im Plan, `--projekt` liest eine Projektdatei der App. Das
  Ergebnis ist dasselbe wie „Plan exportieren“ in der App.

## Weggefallen

- Die alten Layouts (Stapel, Reiter, 4D-Planungstisch, 4D-Präsentation, Schlicht) und der
  Layout-Gestalter. An ihre Stelle treten das eine Layout und die Skins.

## Wer 0.1.0 kennt

- **Die Farben im Linienplan sind andere.** Die Farbe hängt jetzt fest am Gewerk, nicht mehr an
  der Stelle in der Liste. Darum hat fast jedes Gewerk eine andere Farbe als in 0.1.0.
- **Projektdateien aus 0.1.0** öffnet die App wie bisher. `scripts/tabellen.py` braucht aber die
  Tabellenspalten, die 0.1.0 noch nicht in die Datei schrieb, und hält bei einer alten Datei mit
  einer Meldung an. Abhilfe: die Datei in der App öffnen und neu speichern.
- **Speichern** verwendet nach dem Öffnen einer Projektdatei deren Namen (siehe oben).

## Was funktioniert

**Aus dem Modell**
- Analyse beliebiger IFC-Modelle: Kostengruppe, Gewerk und Vergabeeinheit je Bauteil über einen
  Katalog (44 Vergabeeinheiten nach VOB/C, 117 Bauteilarten mit Kostengruppe, Einheit,
  Arbeitsschritt und Leistungswert), jeweils mit Begründung und Sicherheit.
- Bauabschnitte (gerade Schnitte oder Viertel) mit Empfehlung. Ortbetondecken, Bodenplatten und
  Fundamente über mehreren Abschnitten werden nach Fläche auf die Abschnitte geteilt.
- Terminplan aus dem Modell allein (Skizze): Arbeitspakete Abschnitt × Geschoss × Vergabeeinheit
  (oder Kostengruppe oder Gewerk), Dauer aus Menge, Leistungswert und Kolonnen, Arbeitsschritte
  in fester Folge, Trocknungs- und Wartezeiten, Inbetriebnahme und Mängelbeseitigung als
  Zusatzvorgänge, Arbeitskalender mit den Feiertagen aller 16 Länder und Schließzeiten.
- Oder der Terminplan, den das Modell selbst mitbringt (IfcWorkSchedule mit seinem
  IfcWorkCalendar), mit den Bauteilen je Vorgang.

**Im Bauablauf-Studio**
- Terminplan wie in MS Project: Gliederung, Balkenplan mit kritischem Weg, Puffer, Basispläne,
  Bearbeiten in Zellen, Balken ziehen, Rückgängig/Wiederholen, MS-Project-XML hin und zurück.
- Soll-Ist: Ist-Daten, Fortschritt nach Menge, Statusdatum mit Neuplanung der Restarbeit,
  Abweichungen mit Ampel, Rückmeldung von Bauteilen per Klick in 3D, Import aus Excel/CSV.
- Tabelle wie in einer Tabellenkalkulation: Spalten, Spaltensätze, eigene Spalten, Kopieren und
  Einfügen mit Excel.
- Kosten (5D): Kosten je Vorgang aus Menge × Einheitspreis, S-Kurve, erbrachter Wert,
  Ist-Kosten, SPI/CPI, Mittelabfluss, Leistungsmeldung. Es werden keine Preise mitgeliefert.
- Takt: Gewerkefolge als Regeln, Taktplan als Kästchen-Matrix, Linienplan, Auslastung,
  Konfliktprüfung (meldet nur).
- Szenarien nebeneinander und automatisches Variieren von Abschnitten und Kolonnen.
- Bauabschnitte selbst zeichnen, mit sofortiger Rückmeldung zur Bauzeit.
- 3D-Ansichten: ganzes Gebäude, Schnitt, jedes Geschoss, Collage; Farbe nach Gewerk, Bauabschnitt
  oder Gruppe; Film im Browser aufnehmen.
- Drucken/PDF des Balkenplans auf A4 bis A1 quer.
- Deutsch und Englisch. Projekt speichern und öffnen als `*.bauablauf.json`
  (Format `bauablauf-projekt/3`), Zwischenstände als nummerierte Kopien.

**In Blender (Add-on)**
- Modell analysieren, Studio öffnen, Tabellen exportieren, Plan ins IFC übernehmen und in Bonsai
  laden, 4D-Film rendern (ganzes Gebäude, Schnitt, Geschoss, Collage), auf Wunsch in
  Gewerkfarbe. Jeder Auftrag läuft in einem eigenen Blender im Hintergrund; die offene Szene
  bleibt unverändert.

## Anschluss an LV-Studio

Bauablauf-Studio und LV-Studio sind getrennte Programme. Sie tauschen nur versionierte Dateien
aus, keinen Code:

| Richtung | Format | Inhalt |
|---|---|---|
| Bauablauf → LV-Studio | `bauablauf-plan/1` | Terminplan mit Basisplan und Losen je Vorgang |
| Bauablauf → LV-Studio | `bauablauf-kosten/1` | Leistungsmeldung, Mittelabfluss (im Plan enthalten) |
| LV-Studio → Bauablauf | `lvstudio-lv/1` | Positionen, Auftragspreise |
| LV-Studio → Bauablauf | `lvstudio-fruehester-beginn/1` | je Los „Anfang nicht früher als“ |

Dazu GAEB DA XML 3.2 (X83/X84) aus den Demo-Modellen.

## Bekannte Grenzen und offene Punkte

- **Beta:** geprüft an den Demo-Modellen und einzelnen Testmodellen, nicht an echten Projekten.
- **Getestet nur mit Blender 5.1.1 und Bonsai 0.9.0 unter Windows.** Das Add-on nennt Blender
  4.2 als Mindestversion; andere Blender-Versionen, macOS und Linux sind nicht geprüft.
- **Leistungswerte und Abstände** sind Demo-Annahmen. Sie sind in der App änderbar und sollten
  geändert werden. Die Technik (TGA) wird noch aus Strang-Metern geschätzt, nicht nach Fläche;
  der Aushub nicht nach Volumen. Weihnachtsruhe ist keine Vorgabe, sie muss als Schließzeit
  eingetragen werden.
- **Bauablauf-Logik:** die Fassade wartet noch nicht auf das Gerüst, der Innenausbau nicht
  ausdrücklich auf das dichte Dach. Fenster und Fassade beginnen in einem Geschoss, sobald dort
  Decke und Mauerwerk stehen, auch wenn der Rohbau darüber noch fehlt. Konflikte am selben Ort
  werden gemeldet, nicht gelöst.
- **Gerüst:** ist als Vorgang und im LV da, hat aber keine Geometrie; die Filme zeigen es nicht.
- **Zeichnen in gedrehter Ansicht:** wo Erdbau (Baugrube, Verfüllung) über dem untersten
  Geschoss liegt, wie beim Ziegelhof, landet ein Klick in gedrehter Ansicht etwas neben der
  gemeinten Stelle. In der Draufsicht trifft er.
- **Gewerkfarben:** Zusatzvorgänge (Baustelle, Gerüst, Reinigung …) und Kostengruppen bekommen
  Ersatzfarben; eigene Farben für sie wirken in der App, aber nicht im Film. Liest ein Film den
  Terminplan aus dem IFC und heißen dessen Vorgänge nach Losen statt nach Arbeitsstufen, bleiben
  diese Vorgänge in der Grundfarbe.
- **Skins:** System OS zeigt unter Windows die Schrift von Standard. Die Schrift eines Skins
  kann Texte breiter oder schmaler machen; Rahmen, Leisten, Achsen und Zeilenhöhen bleiben gleich.
- **Fenster** lassen sich links und rechts andocken, noch nicht unten und nicht schwebend.
- **Mengen:** keine Aufmaßregeln nach VOB; Anstrich zieht Fenster ab, Türen nicht.
- **Analyse:** ohne `IsExternal` wird „außen“ über den Umriss bestimmt; das klappt nur bei etwa
  rechteckigen Gebäuden.
- **Kalender:** nur landesweite Feiertage, keine regionalen. Das mit `plan_ins_ifc.py`
  geschriebene IFC hat die Termine, aber einen einfachen Mo–Fr-Kalender.
- **Keine Ressourcenglättung** über Kolonnen je Gewerk hinaus.
- **GAEB:** mit LV-Studios Lesern importiert, nicht gegen das XSD oder eine echte AVA geprüft.
  Ob LV-Studio die Lose je Vorgang schon auswertet, ist noch nicht geprüft.
- **Tests:** die Node-Tests (180) lesen die erzeugten Demo-Daten (`demo/analyse/eichenhain.json`, `ziegelhof.json`, `demo/ziegelhof/`). In einem frischen Klon schlagen sie fehl, bis die Demos mit Blender erzeugt sind (`README.md`, „Run it“).
- **Keine Online-Demo:** die App gibt es auch in 0.2.0 nur als Download. Eine Demo zum
  Ausprobieren im Browser kommt.

## Als Nächstes

- Online-Demo (GitHub Pages)
- Fenster unten und schwebend andocken
- Lösungsvorschläge für Konflikte am selben Ort
- Gerüst als Geometrie in den Filmen
- Tests mit weiteren Blender-Versionen und Betriebssystemen; später extensions.blender.org

## Lizenzen

- Das ganze Projekt – Analyse, Terminplanung, Web-App, Skripte, Blender-Add-on, Dokumentation
  und Demo-Daten – steht unter **GPL-3.0-or-later** (`LICENSE`). Es gibt keine zusätzlichen
  Bedingungen nach Abschnitt 7.
- Fremde Software und Schriften behalten ihre Lizenz; die Liste mit Name, Lizenz und Link steht
  in `NOTICE`.

## Gebaut auf

- **Blender** (GPL-2.0-or-later) – Szene, Animation, Render, Video
- **Bonsai** (GPL-3.0-or-later) – IFC in Blender, Terminplan- und Kosten-Oberfläche
- **IfcOpenShell** (LGPL-3.0-or-later) mit ifc5d – IFC lesen und schreiben, Geometrie, Mengen
- **three.js** r170 (MIT) – 3D im Browser, in jede HTML-Datei eingebettet
- **Inter** 4.1 und **IBM Plex** Sans Condensed und Mono (SIL Open Font License 1.1) – Schriften,
  in jede HTML-Datei eingebettet
- **NumPy** (BSD-3-Clause) – Rechnen mit Feldern in der Analyse, kommt mit Blender
- **FFmpeg** (LGPL-2.1-or-later, in Blender eingebaut) – schreibt die MP4-Filme
- **Node.js** (MIT) – Kommandozeile `app/cli.mjs`, Tests und Hilfsskripte

Name, Lizenz, Link und Verwendung jedes Projekts stehen in `NOTICE`.

Danke an alle, die diese Werkzeuge offen entwickeln.

## Alle Daten sind erfunden

Die Demo-Gebäude, Leistungsverzeichnisse und Preise sind erfunden und dienen nur zur Vorführung.
