# Bauablauf-Studio 0.2.1 (Beta) – Kurzanleitung

Bauablauf-Studio macht aus einem offenen IFC-Modell einen Bauablauf in 4D: Terminplan,
Bauabschnitte, Takt, Mengen und Kosten über die Zeit, mit einer 3D-Ansicht, die mit dem
Balkenplan verbunden ist. Diese Anleitung zeigt, wie du es installierst und die ersten Schritte
gehst. Die ausführliche Hilfe steht in der App selbst unter **Anleitung**.

## Haftungshinweis

Bauablauf-Studio ist freie Software unter der GNU General Public License, Version 3 oder später
(GPL-3.0-or-later, siehe `LICENSE`). Es ist eine Beta. Es wird unentgeltlich und **ohne
Gewährleistung** bereitgestellt, soweit das Gesetz es zulässt (GPL, Abschnitte 15 und 16).

Die Ergebnisse – Terminpläne, Dauern, Bauabschnitte, Mengen, Kostengruppen, Kosten und Filme –
sind **rechnerische Vorschläge**. Sie beruhen auf dem IFC-Modell und auf Annahmen, die in dieser
Version Demo-Werte sind (Leistungswerte, Abstände, Preise). Sie sind keine geprüften
Planungsgrundlagen und ersetzen nicht die Arbeit und die Verantwortung von Fachleuten in
Planung, Ausschreibung und Bauleitung. **Prüfe jedes Ergebnis, bevor du es für ein echtes
Projekt verwendest.**

Für Schäden aus der Nutzung wird nicht gehaftet, außer bei Vorsatz und grober Fahrlässigkeit und
soweit zwingende gesetzliche Vorschriften etwas anderes bestimmen.

Die Beispielgebäude, ihre Leistungsverzeichnisse und alle Preise sind erfunden.

## Was du brauchst

| Teil | Voraussetzung |
|---|---|
| Web-App (`Bauablauf-Studio_*.html`) | ein aktueller Browser (Chrome, Edge oder Firefox). Keine Installation, kein Internet, kein Konto. |
| Blender-Add-on (`bauablauf_4d-0.2.1.zip`) | Blender mit der Erweiterung **Bonsai** (bringt IfcOpenShell mit). **Getestet nur mit Blender 5.1.1 und Bonsai 0.9.0 unter Windows.** Das Add-on nennt Blender 4.2 als Mindestversion; ältere oder neuere Versionen und andere Betriebssysteme sind nicht geprüft. |
| Kommandozeile (eigene Modelle ohne Add-on) | dieses Repository, Blender mit Bonsai, Node.js 20 oder neuer. Siehe `README.md`, Abschnitt „Run it“. |

## 1 · Die Web-App ausprobieren (ohne Installation)

1. Aus den Release-Downloads `Bauablauf-Studio_Buerohaus_Ziegelhof.html` und
   `Buerohaus_Ziegelhof_Stand_Monat_4.bauablauf.json` herunterladen und in einen Ordner legen.
2. Die HTML-Datei per Doppelklick öffnen. Sie läuft im Browser, offline. Die Datei ist etwa
   7 MB groß, weil das ganze Modell, three.js und die Schriften darin stecken.
3. Oben in der Kopfleiste stehen die Stationen *Modell · Bauabschnitte · Terminplan · Takt ·
   Mengen · Kosten · Filme*. Hell oder dunkel schaltet der Knopf rechts oben; einen anderen
   **Skin** wählst du unter Einstellungen (rechte Leiste) › Darstellung. Alle Skins können dasselbe.
4. Ohne Projektdatei siehst du die **Skizze**: einen Terminplan, den das Studio allein aus dem
   Modell rechnet (Bauabschnitte × Geschosse × Vergabeeinheiten, Dauer aus Menge und
   Leistungswert).
5. Mit ☰ › **Projekt öffnen** die Datei `…_Stand_Monat_4.bauablauf.json` laden. Dann zeigt das Studio
   den Terminplan aus dem Modell mit Basisplan „Vertragsterminplan“, Ist-Daten und Abschlägen bis
   zum Statusdatum 25.06.2027: kritischer Weg, Abweichungen mit Ampel, S-Kurve, SPI und CPI.
6. **▶** spielt den Bauablauf in 3D ab. Klick in den Balkenplan setzt den Stichtag, Klick auf ein
   Bauteil wählt es und seinen Vorgang.
7. **Projekt speichern** (Strg+S) lädt deinen Stand als `*.bauablauf.json` herunter.
   ☰ › **Zwischenstand speichern** (Strg+Umschalt+S) lädt zusätzlich eine nummerierte Kopie als
   Sicherung herunter.

Die App schickt nichts ins Internet. Der Arbeitsstand wird zusätzlich im Speicher des Browsers
gemerkt (localStorage) und bleibt auf deinem Rechner.

## 2 · Das Blender-Add-on installieren

1. `bauablauf_4d-0.2.1.zip` herunterladen. Nicht entpacken.
2. In Blender: *Edit › Preferences › Get Extensions* (deutsch: *Bearbeiten › Einstellungen ›
   Erweiterungen*), rechts oben das Menü **▾**, dann **Install from Disk…** und die Zip-Datei
   wählen. Es ist kein Internetzugang nötig.
3. Prüfen, dass **Bonsai** installiert und aktiviert ist. Ohne Bonsai zeigt das Add-on einen
   Hinweis, und die Knöpfe tun nichts.
4. In der 3D-Ansicht die Seitenleiste öffnen (Taste **N**), Reiter **Bauablauf**.

## 3 · Erste Schritte im Add-on

1. Ein IFC-Modell in Bonsai öffnen und speichern, oder im Add-on unter *Datei wählen* eine
   IFC-Datei angeben (zum Ausprobieren `Buerohaus_Ziegelhof.ifc` aus den Release-Downloads).
2. **Modell analysieren**: das Panel zeigt Bauteile, Geschosse, Gewerke, wie sicher die
   Kostengruppen nach DIN 276 sind, und vorgeschlagene Bauabschnitte.
3. **Bauablauf-Studio öffnen**: schreibt die Web-App neben das IFC und öffnet sie im Browser.
4. In der App planen und den Plan herunterladen (Station Kosten, **Plan + Kosten (JSON)**);
   dann im Add-on **Plan übernehmen**: der Plan wird
   als Terminplan ins IFC geschrieben (`<Modell>_mit_Plan.ifc`). **In Bonsai laden** zeigt ihn in
   Bonsai unter *Scheduling*.
5. **4D-Film rendern**: ganzes Gebäude, Schnitt, einzelne Geschosse oder alles mit Collage.
   *Farbe im Bau*: **Grün** (wie Bonsai) oder **Gewerk** (jedes Gewerk in seiner Gewerkfarbe, voll bis zum Ende seines Vorgangs, danach in der Farbe des Bauteils; mit Legende im Bild).
   **Tabellen exportieren** schreibt Kostenverfolgung, Mittelabfluss und Leistungsmeldung als CSV.

Jeder Knopf startet ein eigenes Blender im Hintergrund. Die offene Szene bleibt unverändert; die
Aufträge lesen die IFC-Datei auf der Festplatte, also vorher in Bonsai speichern. Ein Film des
Kastanienhofs dauert pro Ansicht einige Minuten.

## 4 · Was du wissen solltest

- **Leistungswerte, Abstände und Preise sind Demo-Annahmen.** Sie lassen sich in der App ändern
  und sollten für ein echtes Projekt geändert werden.
- **Fassade und Fenster** eines Geschosses beginnen in der Skizze erst, wenn im selben Bauabschnitt die Decke
  zwei Geschosse darüber steht; in den obersten Geschossen, wenn die oberste Decke (Dachdecke) steht. Die Regel
  steht in der Station Takt unter *Gewerkefolge (Regeln)* (Spalte „Darüber“) und lässt sich dort ändern oder löschen.
- **Mengen** folgen keinen Aufmaßregeln nach VOB.
- Die Analyse arbeitet mit dem, was ein Modell mitbringt. Je besser Klassen, Materialien,
  `IsExternal` und Geschosse gepflegt sind, desto besser die Vorschläge. Jeder Vorschlag zeigt
  Begründung und Sicherheit.
- **Filme aus der heruntergeladenen Demo-App:** „Im Browser“ geht sofort. Der
  *Blender-Render-Auftrag* (.bat) braucht einen Klon dieses Repositorys, auf den die
  Umgebungsvariable `BAUABLAUF_STUDIO` zeigt, und `Buerohaus_Ziegelhof.ifc` im selben Ordner wie
  die .bat. Einfacher ist der Weg über das Add-on (Abschnitt 3).
- Mehr zu Grenzen und offenen Punkten: `release/RELEASE-NOTES-0.2.1.md`.

## Lizenz und Quellen

GPL-3.0-or-later. Fremde Software und ihre Lizenzen: `NOTICE` (unter anderem three.js, MIT;
IfcOpenShell, Bonsai und Blender sind die Laufzeitumgebung und nicht enthalten).
