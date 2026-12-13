# Bauablauf-Studio 0.2.1 (Beta) – Release-Notes

Stand: 10.12.2026 · Lizenz: GPL-3.0-or-later · Herausgeber: learn-by-making

## Kurz gesagt

Bauablauf-Studio macht aus einem offenen IFC-Modell einen Bauablauf in 4D: Terminplan,
Bauabschnitte, Takt, Mengen und Kosten über die Zeit, mit einer 3D-Ansicht, die mit dem
Balkenplan verbunden ist. Es besteht aus drei Teilen:

- **Modellanalyse** (Python, IfcOpenShell): schlägt je Bauteil Kostengruppe (DIN 276:2018-12),
  Gewerk und Vergabeeinheit vor, mit Begründung und Sicherheit, und je Gebäude Bauabschnitte.
- **Bauablauf-Studio** (Web-App): eine einzige HTML-Datei je Modell. Sie öffnet per
  Doppelklick, läuft offline und schickt nichts ins Netz.
- **Blender-Add-on** (für Bonsai-Nutzer): dieselben Schritte als Knöpfe in Blender, dazu 4D-Filme.

0.2.1 ist ein Korrektur-Release: Fenster und Fassade eines Geschosses warten jetzt auf den
Rohbau darüber, und die neuen Arbeitsstufen gehören zur richtigen Gruppe. Dazu ist das Zeichnen
von Bauabschnitten aufgeräumt, der Film in Gewerkfarbe zeigt die Farben sauber, Zwischenstände
bekommen keine doppelten Nummern mehr, und vier Stellen in den Skins sind besser lesbar.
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
| `bauablauf_4d-0.2.1.zip` | Blender-Add-on, *Install from Disk*. Enthält Analyse, App und Skripte unter `vendor/`. |
| `Bauablauf-Studio_Buerohaus_Ziegelhof.html` | die volle Demo-App mit dem Bürohaus Ziegelhof, offline per Doppelklick |
| `Buerohaus_Ziegelhof_Stand_Monat_4.bauablauf.json` | Projektdatei dazu: Terminplan aus dem Modell, Basisplan, Ist-Daten und Abschläge bis 25.06.2027 |
| `Buerohaus_Ziegelhof.ifc` | das Modell des Ziegelhofs (IFC4), zum Ausprobieren im Add-on |
| `Buerohaus_Kastanienhof_4D_Collage.mp4` | Beispielfilm Bürohaus Kastanienhof: ganzes Gebäude, Schnittmodell und jedes Geschoss, 1920 × 1080, 66 s (derselbe Film wie in 0.1.0; er zeigt noch die frühere Fensterfolge) |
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
  Pfosten-Riegel-Fassade. Die Skizze aus dem Modell hat 345 Vorgänge und reicht vom 01.03.2027
  bis 12.03.2029.

## Neu und behoben in 0.2.1

**Bauabschnitte zeichnen**
- Die Zeichenleiste ist eine Zeile: Richtung, Draufsicht, Linie löschen, die Rückmeldung zur
  Bauzeit, „?“ und Fertig nebeneinander. Die Hinweise zu Maus und Tasten liegen hinter „?“:
  Zeigen mit der Maus öffnet sie, ein Klick hält sie offen, der nächste Klick oder Tipp schließt sie.
- In einer schmalen Ansicht bricht die Rückmeldung um, statt abgeschnitten zu werden, und die
  Hinweise bleiben in der Ansicht.
- Ein Klick neben die Gebäude oder `Esc` hebt die Auswahl einer Linie auf, ohne eine Linie zu
  setzen. `Esc` ohne gewählte Linie ist weiter „Fertig“.
- Beim Zeichnen sind Baugrube und Verfüllung ausgeblendet, damit der Boden des untersten
  Geschosses frei liegt; ein Klick in gedrehter Ansicht landet jetzt dort, wo man ihn sieht. Beim
  Verlassen der Zeichenansicht sind sie wieder da.
- Schnittlinien sind in der Zeichenansicht violett statt blau. So heben sie sich von jeder
  Abschnittsfarbe ab, auch vom Blau des ersten Abschnitts.

**Gewerkfarben und Film**
- Einstellungen › Gewerkfarben zeigt jedes Gewerk, das der Plan färbt, ohne die Zusatzvorgänge
  der Skizze wie „Baustelle“ oder „Gerüstarbeiten“. Mit einem eigenen Terminplan fehlt keine
  Zeile, und ein Gewerk mit eigener Farbe steht immer in der Liste, damit man es zurücksetzen kann.
- Film in Gewerkfarbe: ein Bauteil zeigt die volle Gewerkfarbe vom Anfang bis zum Ende seines
  Vorgangs und danach seine eigene Farbe; vorher blendete die Farbe während des Vorgangs über.
- Ein Bauteil, an dem zwei Vorgänge nacheinander arbeiten, zeigt zwischen ihnen seine eigene Farbe
  und wechselt erst mit dem zweiten Vorgang in dessen Gewerkfarbe.
- Vorgänge, die nach einem Los mit genau einer Arbeitsstufe heißen, zeigen im Film die Farbe dieser
  Stufe statt Grün: „Fenster“, „WDVS“ und „Abdichtung“, wie im Terminplan des Ziegelhof-Modells.
  Setzt das Projekt eine eigene Farbe für die Stufe, nimmt der Film diese.

**Terminplan-Logik**
- **Fenster kommen nicht mehr zu früh.** „Fassade und Fenster“ eines Geschosses beginnt erst, wenn
  im selben Bauabschnitt die Decke zwei Geschosse darüber steht; in den obersten Geschossen, wenn
  die oberste Decke (Dachdecke) steht. Geschosse ohne Fenster, etwa Untergeschosse, planen wie bisher.
- Die Regel steht in der Station Takt unter *Gewerkefolge (Regeln)*: unter dem Vorgänger
  („Rohbau Decken · 2 Geschosse darüber“) und in der neuen Spalte „Darüber“. Sie lässt sich ändern
  und löschen wie jede Regel und mit „+ Regel“ (Feld „Darüber“) wieder anlegen. Eine Regel, die es
  schon gibt, lehnt die App mit einer Meldung ab.
- Folgt über einem Geschoss keine Decke mehr, gilt dort die normale Regel für dasselbe Geschoss,
  sofern die Arbeitsstufe eine für denselben Vorgänger hat.
- Die neuen Arbeitsstufen gehören zur Gruppe ihrer Arbeit: Dachabdichtung, Dachbegrünung und
  Klempner zur Hülle, Innenputz zum Innenausbau, Aufzug zur TGA. Farbe „Gruppe“, die
  Gruppenüberschriften bei Kolonnen und Leistungswerten und die Konfliktprüfung folgen. Kein Datum
  ändert sich dadurch.

**Speichern**
- Die Nummern der Zwischenstände wiederholen sich nicht mehr. Der Browser merkt die letzte Nummer
  je Arbeitsdatei; nach dem Öffnen eines älteren Stands, einer alten Datei ohne Nummer oder einer
  anderen Datei zwischendurch zählt er von der höheren Nummer weiter.

**Skins**
- System OS, nachts: die Kopfleiste ist dunkler, so hebt sich der Kasten der Logo-Vorschau in den
  Einstellungen ab.
- Rote Namen kritischer Vorgänge auf einer gewählten Zeile sind nachts in jedem Skin lesbar; sie
  nehmen dort ein helleres Rot. Am Tag bleibt es, wie es war.
- Architekt, am Tag: die Linien der Fenster sind hellgrau statt fast schwarz, weiter 1 px breit.
- Der gestrichelte Rahmen einer bearbeitbaren Zelle in der gewählten Zeile ist in jedem Skin, am
  Tag und nachts, zu sehen; er ist dafür etwas dunkler als vorher.

**Unter der Haube**
- In 0.2.0 standen noch interne Arbeitskürzel in Kommentaren, in Testköpfen und in
  `app/README.md`. Sie sind umformuliert.
- Die Release-Notes 0.2.0 nannten „44 Vergabeeinheiten nach VOB/C, 117 Bauteilarten“. Richtig sind
  42 Vergabeeinheiten und 116 Bauteilarten.
- Die Release-Notes 0.2.0 nannten einen Knopf „Plan exportieren“. Er heißt „Plan + Kosten (JSON)“
  und steht in der Station Kosten; `app/README.md`, der Kopf von `app/cli.mjs` und die Anleitung
  nennen ihn jetzt so.
- Wieder Tests für Modelle mit mehreren Gebäuden, an einem kleinen Beispiel mit zwei Gebäuden:
  Varianten über beide Gebäude, Bauabschnitte und gezeichnete Schnittlinien je Gebäude.

## Wer 0.2.0 kennt

- **Fenster beginnen später.** Im ersten Bauabschnitt beginnt „Fassade und Fenster“ im Erdgeschoss
  des Ziegelhofs am 02.07.2027 statt am 03.06.2027, im Erdgeschoss des Kastanienhofs am 02.08.2027
  statt am 26.04.2027. Die oberen Geschosse rücken weniger weit.
- **Die Enddaten der beiden Beispiele bleiben** in der Standardeinstellung: Ziegelhof-Skizze
  19.05.2028, Terminplan aus dem Modell 27.07.2028, „Stand Monat 4“ mit Prognose 08.08.2028,
  Kastanienhof 12.03.2029. Die Fassade hatte genug Puffer.
- **In anderen Einstellungen rückt das Ende**, jedes Mal nur wegen der Fensterregel (frisch
  analysierte Demo-Modelle, Beginn 01.03.2027):

  | Modell, Einstellung | 0.2.0 | 0.2.1 |
  |---|---|---|
  | Ziegelhof, nach Kostengruppe | 06.03.2028 | 06.04.2028 |
  | Ziegelhof, nach Kostengruppe, abschnittsweise | 28.02.2028 | 29.03.2028 |
  | Kastanienhof, nach Vergabeeinheit, abschnittsweise | 27.12.2028 | 03.01.2029 |
  | Kastanienhof, nach Kostengruppe, abschnittsweise | 25.01.2029 | 07.02.2029 |
  | Eichenhain, nach Kostengruppe (auch abschnittsweise) | 15.03.2028 | 24.04.2028 |
  | Bürohaus Kanalbogen, nach Kostengruppe | 06.06.2029 | 23.08.2029 |
  | Bürohaus Kanalbogen, nach Kostengruppe, abschnittsweise | 03.05.2029 | 05.06.2029 |
  | Praxishaus, nach Kostengruppe (auch abschnittsweise) | 17.11.2027 | 04.01.2028 |
  | Werkhof, nach Gewerk (auch abschnittsweise) | 18.05.2027 | 19.05.2027 |

  Alle anderen Kombinationen aus Gliederung (Vergabeeinheit, Gewerk, Kostengruppe dreistellig
  und zweistellig) und Reihenfolge enden wie in 0.2.0.
- **Gruppen:** Farbe „Gruppe“ zeigt Dachabdichtung, Dachbegrünung, Klempner, Innenputz und Aufzug
  in ihrer neuen Gruppe. Überschneidungen in derselben Gruppe meldet die Konfliktprüfung als
  Hinweis, nicht als Warnung; mit den neuen Gruppen und den späteren Fenstern werden einige
  Warnungen zu Hinweisen und einige Hinweise zu Warnungen. Die Skizze des Ziegelhofs hat 59 statt
  64 Warnungen, die des Kastanienhofs 113 statt 116.
- **„Gerüst vorhalten“ dauert länger**, weil die Fassade später fertig ist: Ziegelhof-Skizze
  44 statt 23 Arbeitstage, Kastanienhof 69 statt 54. Das ändert die Kostenkurven, nicht die Enddaten.
- **Die Schnittlinie ist in der Zeichenansicht violett.** In der normalen 3D-Ansicht bleibt sie blau.
- **Einstellungen › Gewerkfarben** ist in der Skizze kürzer (Ziegelhof 27 statt 33 Zeilen,
  Kastanienhof 30 statt 36), weil die Zusatzvorgänge fehlen.
- **Zwischenstand-Nummern** merkt der Browser jetzt je Arbeitsdatei, nicht je Modell.
- **Projektdateien aus 0.2.0** öffnet 0.2.1 wie bisher; das Format bleibt `bauablauf-projekt/3`.
  Regeln sind je Arbeitsstufe gespeichert: eine Datei mit eigener Regel für „Fassade und Fenster“
  behält sie, alle anderen bekommen die neue Regel. Umgekehrt öffnet 0.2.0 eine Datei aus 0.2.1
  ohne Warnung, plant die Fenster aber nach der alten Regel und lässt die Regel über Geschosse beim
  Speichern weg; eine so gespeicherte Datei lässt sich in 0.2.1 weiter bearbeiten.

## Was funktioniert

**Aus dem Modell**
- Analyse beliebiger IFC-Modelle: Kostengruppe, Gewerk und Vergabeeinheit je Bauteil über einen
  Katalog (42 Vergabeeinheiten nach VOB/C, 116 Bauteilarten mit Kostengruppe, Einheit,
  Arbeitsschritt und Leistungswert), jeweils mit Begründung und Sicherheit.
- Bauabschnitte (gerade Schnitte oder Viertel) mit Empfehlung. Ortbetondecken, Bodenplatten und
  Fundamente über mehreren Abschnitten werden nach Fläche auf die Abschnitte geteilt.
- Terminplan aus dem Modell allein (Skizze): Arbeitspakete Abschnitt × Geschoss × Vergabeeinheit
  (oder Kostengruppe oder Gewerk), Dauer aus Menge, Leistungswert und Kolonnen, Arbeitsschritte
  in fester Folge, Fenster und Fassade nach dem Rohbau zwei Geschosse darüber, Trocknungs- und
  Wartezeiten, Inbetriebnahme und Mängelbeseitigung als Zusatzvorgänge, Arbeitskalender mit den
  Feiertagen aller 16 Länder und Schließzeiten.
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
- Takt: Gewerkefolge als Regeln, auch über Geschosse (Spalte „Darüber“), Taktplan als
  Kästchen-Matrix, Linienplan, Auslastung, Konfliktprüfung (meldet nur).
- Szenarien nebeneinander und automatisches Variieren von Abschnitten und Kolonnen.
- Bauabschnitte selbst zeichnen, mit sofortiger Rückmeldung zur Bauzeit: Leiste in einer Zeile,
  Linien wählen, verschieben, löschen und die Auswahl aufheben, Umsehen und Draufsicht.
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
  ausdrücklich auf das dichte Dach. Konflikte am selben Ort werden gemeldet, nicht gelöst.
- **Fensterregel:**
  - Der Terminplan, den das Ziegelhof-Modell selbst mitbringt (und mit ihm „Stand Monat 4“),
    behält seine eigene, frühere Fensterregel: dort beginnen die Fenster nach den Stützen des
    Geschosses darüber.
  - Ein Geschoss mit Fassade (WDVS, Bekleidung), aber ohne Fenster wartet nicht auf den Rohbau
    darüber.
  - Nach Kostengruppe ist ein Paket ein Vorgang; die Fenster warten darum auf das ganze Paket,
    das die Decke darüber enthält, und so unter Umständen auf eine Decke mehr. In der groben
    Gliederung nach zweistelligen Kostengruppen, wo Fenster und Wände ein Paket teilen, wirkt die
    Regel nicht.
- **Gerüst:** ist als Vorgang und im LV da, hat aber keine Geometrie; die Filme zeigen es nicht.
- **Gewerkfarben:** Zusatzvorgänge (Baustelle, Gerüst, Reinigung …) und Kostengruppen bekommen
  Ersatzfarben; eigene Farben für sie wirken in der App, aber nicht im Film. Liest ein Film den
  Terminplan aus dem IFC und heißen dessen Vorgänge nach Losen mit mehreren Arbeitsstufen (zum
  Beispiel „Betonarbeiten“), bleiben diese Vorgänge in der Grundfarbe. Laufen an einem Bauteil
  zwei Vorgänge zur selben Zeit, trennt der Film in Gewerkfarbe ihre Farben nicht sauber.
- **Beispielfilm:** die Kastanienhof-Collage ist noch der Film aus 0.1.0 und zeigt die frühere
  Fensterfolge (Fenster im Erdgeschoss, während darüber noch der Rohbau wächst).
- **Zwischenstand:** ein anderer Browser, oder einer, dessen Speicher geleert wurde, kennt nur die
  Nummer in der Datei; dort kann sich eine Nummer wiederholen.
- **Tastenkürzel:** Strg+Umschalt+S kann der Browser selbst belegen (etwa Edge). Dann:
  ☰ › Zwischenstand speichern.
- **Touch-Geräte:** das Hinweisfeld der Zeichenleiste ist nur in einem nachgestellten
  Touch-Browser geprüft, nicht an einem Gerät.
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
- **Tests:** die Node-Tests (221) lesen die erzeugten Demo-Daten (`demo/analyse/eichenhain.json`, `ziegelhof.json`, `buerohaus.json`, `kastanienhof.json`, `demo/ziegelhof/`). In einem frischen Klon schlagen sie fehl, bis die Demos mit Blender erzeugt sind (`README.md`, „Run it“).
- **Keine Online-Demo:** die App gibt es auch in 0.2.1 nur als Download. Eine Demo zum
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
