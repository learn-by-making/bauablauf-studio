# SPDX-License-Identifier: GPL-3.0-or-later
"""English UI texts. The add-on is written in German (like the project); Blender shows these
when its interface language is English (Edit › Preferences › Interface › Language)."""

import bpy

EN = {
    # panels and buttons
    "Bauablauf-Studio": "Bauablauf-Studio",
    "Modell analysieren": "Analyse model",
    "Bauablauf-Studio öffnen": "Open Bauablauf-Studio",
    "Plan übernehmen": "Apply plan",
    "Tabellen exportieren": "Export tables",
    "Tabellen schreiben": "Writing tables",
    "Tabellen geschrieben": "Tables written",
    "Projekt oder Plan": "Project or plan",
    "Sprache": "Language",
    "Kostenverfolgung je Position, Vorgang, Los, Gewerk und KG, Mittelabfluss je Woche und Leistungsmeldung als CSV für Excel.":
        "Cost tracking per item, task, lot, trade and cost group, cash flow per week and progress report as CSV for Excel.",
    "Erst die Projektdatei (*.bauablauf.json) oder „Plan + Kosten (JSON)“ wählen.":
        "First choose the project file (*.bauablauf.json) or \"Plan + costs (JSON)\".",
    "Plan wählen": "Choose plan",
    "4D-Film rendern": "Render 4D film",
    "In Bonsai laden": "Load in Bonsai",
    "In Bonsai neu laden": "Reload in Bonsai",
    "Abbrechen": "Cancel",
    "Öffnen": "Open",
    "IFC speichern": "Save IFC",
    "Ordner öffnen": "Open folder",
    "Protokoll öffnen": "Open log",
    "Analyse-Datei öffnen": "Open analysis file",
    "Vorhandene App öffnen": "Open existing app",
    # settings
    "IFC": "IFC",
    "Aus Bonsai": "From Bonsai",
    "Datei wählen": "Choose file",
    "IFC-Datei": "IFC file",
    "Ausgabe": "Output",
    "Plan (JSON)": "Plan (JSON)",
    "Original-IFC überschreiben": "Overwrite original IFC",
    "Ansicht": "View",
    "Gesamtansicht": "Whole building",
    "Schnitt": "Cutaway",
    "Geschoss": "Storey",
    "Alle + Collage": "All + collage",
    "Wachsen": "Grow",
    "Aus": "Off",
    "Wände": "Walls",
    "Rohbau": "Structure",
    "Rohbau + TGA": "Structure + services",
    "Bilder je Woche": "Frames per week",
    "Farbe im Bau": "Colour during construction",
    "Grün": "Green",
    "Gewerk": "Trade",
    "Bauteile im Bau grün, wie Bonsai sie zeigt": "Elements under construction in green, as Bonsai shows them",
    "Bauteile im Bau in der Farbe ihres Gewerks, mit Legende im Bild": "Elements under construction in their trade's colour, with a legend in the frame",
    "Zur Ansicht das IFC in Bonsai öffnen: File › Open IFC Project": "To view it, open the IFC in Bonsai: File › Open IFC Project",
    "Als Video": "As video",
    "Fokus": "Focus",
    "Ordner": "Folder",
    "Projektordner": "Project folder",
    # summary
    "Bauteile": "elements",
    "Geschosse": "storeys",
    "Gewerke": "Trades",
    "KG-Zuordnung": "Cost groups",
    "sicher": "confident",
    "mittel": "medium",
    "prüfen": "to check",
    "Bauteile prüfen (keine Regel)": "elements to check (no rule)",
    "LV-Positionen im IFC": "BoQ items in the IFC",
    "Bauabschnitte (Vorschlag)": "Construction sections (proposal)",
    "Viertel": "quarters",
    "Terminplan geschrieben": "Schedule written",
    "Fertig nach": "Done after",
    "Abgebrochen.": "Cancelled.",
    "Datei nicht gefunden": "File not found",
    # messages
    "Bonsai ist nicht installiert oder nicht aktiviert.": "Bonsai is not installed or not enabled.",
    "Bearbeiten › Einstellungen › Erweiterungen: „Bonsai“ installieren und aktivieren (bonsaibim.org). "
    "Bauablauf-Studio braucht Bonsai für IFC und 4D.":
        "Edit › Preferences › Get Extensions: install and enable “Bonsai” (bonsaibim.org). "
        "Bauablauf-Studio needs Bonsai for IFC and 4D.",
    "Programmdateien nicht gefunden. Add-on aus der Zip-Datei installieren oder in den Add-on-Einstellungen "
    "den Projektordner setzen.":
        "Program files not found. Install the add-on from its zip file, or set the project folder in the "
        "add-on preferences.",
    "Bonsai-Projekt erst speichern (Datei › Speichern).": "Save the Bonsai project first (File › Save).",
    "In Bonsai ist kein IFC geladen. Projekt öffnen oder „Datei wählen“.":
        "No IFC is loaded in Bonsai. Open a project or use “Choose file”.",
    "Ungespeicherte Änderungen: die Aufträge lesen die Datei auf der Festplatte.":
        "Unsaved changes: the jobs read the file on disk.",
    "Ungespeicherte Änderungen verwerfen?": "Discard unsaved changes?",
    "Läuft bereits.": "Already running.",
    # tooltips
    "Kostengruppen, Gewerke, Geschosse und Bauabschnitt-Vorschläge aus dem Modell ermitteln":
        "Find cost groups, trades, storeys and construction-section proposals in the model",
    "Bauablauf-Studio für dieses Modell bauen (eine HTML-Datei neben dem IFC) und im Browser öffnen":
        "Build Bauablauf-Studio for this model (one HTML file next to the IFC) and open it in the browser",
    "Den Plan aus Bauablauf-Studio als Terminplan (IfcWorkSchedule) ins IFC schreiben":
        "Write the plan from Bauablauf-Studio into the IFC as work schedule (IfcWorkSchedule)",
    "Bonsais 4D-Animation in einem eigenen Blender im Hintergrund rendern (die Szene bleibt unverändert)":
        "Render Bonsai's 4D animation in a separate background Blender (your scene stays unchanged)",
    "Das IFC mit dem neuen Terminplan in Bonsai laden (ersetzt die aktuelle Szene)":
        "Load the IFC with the new schedule in Bonsai (replaces the current scene)",
    "Den laufenden Hintergrund-Auftrag beenden": "Stop the running background job",
    "Datei oder Ordner mit dem Standardprogramm öffnen": "Open file or folder with the default program",
    "Das Bonsai-Projekt speichern, damit die Hintergrund-Aufträge den aktuellen Stand lesen":
        "Save the Bonsai project so the background jobs read the current state",
    "Das in Bonsai geladene IFC-Projekt verwenden": "Use the IFC project loaded in Bonsai",
    "Eine IFC-Datei auf der Festplatte verwenden": "Use an IFC file on disk",
    "Ordner für Analyse und Bauablauf-Studio (leer: neben dem IFC)":
        "Folder for the analysis and Bauablauf-Studio (empty: next to the IFC)",
    "Plan-Export aus Bauablauf-Studio (*.json)": "Plan exported from Bauablauf-Studio (*.json)",
    "Den Terminplan direkt ins IFC schreiben statt in eine Kopie *_mit_Plan.ifc":
        "Write the schedule into the IFC itself instead of a copy *_mit_Plan.ifc",
    "Das ganze Gebäude von schräg oben": "The whole building from above at an angle",
    "Fassade Süd/Ost offen, Blick aus Augenhöhe": "South/east façade open, view from eye level",
    "Alles über dem Geschoss ausgeblendet, Blick von oben": "Everything above the storey hidden, view from above",
    "Gesamt, Schnitt, bis zu vier Geschosse und eine Collage (nur Video)":
        "Whole, cutaway, up to four storeys and a collage (video only)",
    "Bauteile erscheinen, wenn ihr Vorgang beginnt": "Elements appear when their task starts",
    "Wände wachsen aus dem Boden (nicht die mit Fenstern)": "Walls rise from the floor (not those with windows)",
    "Wände, Stützen und Decken wachsen": "Walls, columns and slabs grow",
    "Auch Lüftung, Rohre und Kabeltrassen wachsen entlang ihrer Länge":
        "Ducts, pipes and cable trays also grow along their length",
    "Wie viele Videobilder eine Bauwoche dauert (24 Bilder = 1 Sekunde)":
        "How many video frames one construction week lasts (24 frames = 1 second)",
    "Aus: nur Standbilder (schnell, zum Prüfen)": "Off: stills only (quick check)",
    "Kamera auf einen Bauabschnitt richten: voller Name wie „Haus BA2“ oder kurz „BA2“, wenn eindeutig (leer: ganzes Modell)":
        "Frame the camera on one construction section: full name like “Haus BA2”, or “BA2” if unique (empty: whole model)",
    "Ordner für Filme und Bilder (leer: render/ neben dem IFC)":
        "Folder for films and images (empty: render/ next to the IFC)",
    "Erst Modell laden oder analysieren": "Load or analyse a model first",
}


def register():
    eintraege = {}
    for de, en in EN.items():
        for ctx in ("*", "Operator"):
            eintraege[(ctx, de)] = en
    bpy.app.translations.register(__package__, {"en_US": eintraege})


def unregister():
    bpy.app.translations.unregister(__package__)
