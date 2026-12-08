# SPDX-License-Identifier: GPL-3.0-or-later
"""The buttons. Each one starts a background job (see auftraege.py) and returns at once."""

from pathlib import Path

import bpy
from bpy.props import StringProperty
from bpy_extras.io_utils import ImportHelper

from . import auftraege, umgebung
from .auftraege import Auftrag, Schritt, blender_befehl

WACHSEN = {"KEINE": "KEINE", "WAENDE": "IfcWall", "ROHBAU": "IfcWall,IfcColumn,IfcSlab",
           "ALLES": "IfcWall,IfcColumn,IfcSlab,IfcDuctSegment,IfcPipeSegment,IfcCableCarrierSegment"}


def _voraussetzungen(op, context, ifc_noetig=True):
    """(root, ifc) or None after reporting what is missing."""
    if not umgebung.bonsai_aktiv():
        op.report({"ERROR"}, "Bonsai ist nicht installiert oder nicht aktiviert (bonsaibim.org).")
        return None
    root = umgebung.projekt_root()
    if root is None:
        op.report({"ERROR"}, "Programmdateien von Bauablauf-Studio nicht gefunden (siehe Add-on-Einstellungen).")
        return None
    ifc = umgebung.ifc_pfad(context)
    if ifc_noetig and (ifc is None or not ifc.is_file()):
        op.report({"ERROR"}, "Kein IFC: in Bonsai ein Projekt laden (und speichern) oder eine IFC-Datei wählen.")
        return None
    return root, ifc


def _starten(op, auftrag: Auftrag):
    try:
        auftraege.starten(auftrag)
    except Exception as ex:
        op.report({"ERROR"}, str(ex))
        return {"CANCELLED"}
    op.report({"INFO"}, f"Gestartet: {auftrag.schritte[0].titel}")
    return {"FINISHED"}


class _Laeuft:
    art = ""

    @classmethod
    def poll(cls, context):
        a = auftraege.AUFTRAEGE.get(cls.art)
        if a and a.laeuft:
            cls.poll_message_set("Läuft bereits.")
            return False
        return True


class BAUABLAUF_OT_analysieren(_Laeuft, bpy.types.Operator):
    """Kostengruppen, Gewerke, Geschosse und Bauabschnitt-Vorschläge aus dem Modell ermitteln"""
    bl_idname = "bauablauf.analysieren"
    bl_label = "Modell analysieren"
    art = "analyse"

    def execute(self, context):
        v = _voraussetzungen(self, context)
        if not v:
            return {"CANCELLED"}
        root, ifc = v
        out = umgebung.analyse_json(context, ifc)
        out.parent.mkdir(parents=True, exist_ok=True)
        auftraege.ANALYSEN.pop(str(ifc), None)

        def fertig(a):
            auftraege.analyse_laden(out, str(ifc))

        return _starten(self, Auftrag("analyse", [Schritt("Modell analysieren", blender_befehl(
            root / "scripts" / "analyse.py", ifc, out))], str(ifc), str(out), fertig))


class BAUABLAUF_OT_app_bauen(_Laeuft, bpy.types.Operator):
    """Bauablauf-Studio für dieses Modell bauen (eine HTML-Datei neben dem IFC) und im Browser öffnen"""
    bl_idname = "bauablauf.app_bauen"
    bl_label = "Bauablauf-Studio öffnen"
    art = "app"

    def execute(self, context):
        v = _voraussetzungen(self, context)
        if not v:
            return {"CANCELLED"}
        root, ifc = v
        out = umgebung.app_html(context, ifc)
        out.parent.mkdir(parents=True, exist_ok=True)
        return _starten(self, Auftrag("app", [Schritt("Bauablauf-Studio bauen", blender_befehl(
            root / "scripts" / "app_bauen.py", ifc, out))], str(ifc), str(out),
            lambda a: auftraege.oeffnen(a.ergebnis)))


class BAUABLAUF_OT_plan_waehlen(bpy.types.Operator, ImportHelper):
    """Plan-Export aus Bauablauf-Studio wählen (JSON)"""
    bl_idname = "bauablauf.plan_waehlen"
    bl_label = "Plan wählen"
    filename_ext = ".json"
    filter_glob: StringProperty(default="*.json", options={"HIDDEN"})

    def execute(self, context):
        context.scene.bauablauf.plan_datei = self.filepath
        return {"FINISHED"}


class BAUABLAUF_OT_plan_uebernehmen(_Laeuft, bpy.types.Operator):
    """Den Plan aus Bauablauf-Studio als Terminplan (IfcWorkSchedule) ins IFC schreiben"""
    bl_idname = "bauablauf.plan_uebernehmen"
    bl_label = "Plan übernehmen"
    art = "plan"

    def execute(self, context):
        v = _voraussetzungen(self, context)
        if not v:
            return {"CANCELLED"}
        root, ifc = v
        e = context.scene.bauablauf
        plan = Path(bpy.path.abspath(e.plan_datei)) if e.plan_datei else None
        if not plan or not plan.is_file():
            self.report({"ERROR"}, "Erst den Plan-Export (JSON) aus Bauablauf-Studio wählen.")
            return {"CANCELLED"}
        out = ifc if e.plan_ueberschreiben else ifc.with_name(ifc.stem.removesuffix("_mit_Plan") + "_mit_Plan.ifc")
        if out == ifc and umgebung.bonsai_ungespeichert():
            self.report({"ERROR"}, "Bonsai hat ungespeicherte Änderungen an diesem IFC. Erst speichern.")
            return {"CANCELLED"}
        return _starten(self, Auftrag("plan", [Schritt("Plan ins IFC schreiben", blender_befehl(
            root / "scripts" / "plan_ins_ifc.py", ifc, plan, out))], str(ifc), str(out)))


class BAUABLAUF_OT_tabellen_exportieren(_Laeuft, bpy.types.Operator):
    """Kostenverfolgung, Mittelabfluss und Leistungsmeldung als CSV-Tabellen schreiben (ohne LV-Studio)"""
    bl_idname = "bauablauf.tabellen_exportieren"
    bl_label = "Tabellen exportieren"
    art = "tabellen"

    def execute(self, context):
        v = _voraussetzungen(self, context, ifc_noetig=False)
        if not v:
            return {"CANCELLED"}
        root, ifc = v
        e = context.scene.bauablauf
        datei = Path(bpy.path.abspath(e.tabellen_datei)) if e.tabellen_datei else None
        if not datei or not datei.is_file():
            self.report({"ERROR"}, "Erst die Projektdatei (*.bauablauf.json) oder „Plan + Kosten (JSON)“ wählen.")
            return {"CANCELLED"}
        if e.tabellen_ordner:
            ordner = Path(bpy.path.abspath(e.tabellen_ordner))
        else:
            ordner = (ifc.parent if ifc else datei.parent) / "tabellen"
        args = [datei, ordner, f"--sprache={e.tabellen_sprache}"] + ([f"--ifc={ifc}"] if ifc and ifc.is_file() else [])
        return _starten(self, Auftrag("tabellen", [Schritt("Tabellen schreiben", blender_befehl(
            root / "scripts" / "tabellen.py", *args))], str(ifc or ""), str(ordner)))


class BAUABLAUF_OT_ifc_laden(bpy.types.Operator):
    """Das IFC mit dem neuen Terminplan in Bonsai laden (ersetzt die aktuelle Szene)"""
    bl_idname = "bauablauf.ifc_laden"
    bl_label = "In Bonsai laden"
    filepath: StringProperty(options={"HIDDEN", "SKIP_SAVE"})

    def invoke(self, context, event):
        if umgebung.bonsai_ungespeichert():
            return context.window_manager.invoke_confirm(
                self, event, title="Ungespeicherte Änderungen verwerfen?",
                message="Bonsai hat ungespeicherte Änderungen. Trotzdem neu laden?")
        return self.execute(context)

    def execute(self, context):
        if not umgebung.bonsai_aktiv():
            self.report({"ERROR"}, "Bonsai ist nicht aktiviert.")
            return {"CANCELLED"}
        pfad = self.filepath
        # the panel settings are per scene; Bonsai starts a fresh scene, so pick the IFC from Bonsai
        bpy.ops.bim.load_project(filepath=pfad)
        return {"FINISHED"}


class BAUABLAUF_OT_film_rendern(_Laeuft, bpy.types.Operator):
    """Bonsais 4D-Animation in einem eigenen Blender im Hintergrund rendern (die Szene bleibt unverändert)"""
    bl_idname = "bauablauf.film_rendern"
    bl_label = "4D-Film rendern"
    art = "render"

    def execute(self, context):
        v = _voraussetzungen(self, context)
        if not v:
            return {"CANCELLED"}
        root, ifc = v
        e = context.scene.bauablauf
        f, pfad = umgebung.bonsai_ifc()
        if f is not None and pfad and Path(pfad).resolve() == ifc and not f.by_type("IfcWorkSchedule"):
            self.report({"ERROR"}, "Das IFC hat keinen Terminplan (IfcWorkSchedule). Zuerst „Plan übernehmen“.")
            return {"CANCELLED"}
        out = umgebung.render_ordner(context, ifc)
        out.parent.mkdir(parents=True, exist_ok=True)
        skript = root / "blender" / "render_4d.py"
        basis = [f"--fpw={e.fpw}", f"--wachsen={WACHSEN[e.wachsen]}"]
        if e.farbe == "GEWERK":
            basis.append("--farbe=gewerk")
        if e.fokus.strip():
            basis.append(f"--fokus={e.fokus.strip()}")
        stem = ifc.stem if not e.fokus.strip() else f"{ifc.stem}_{e.fokus.strip()}"

        def schritt(titel, *flags, bilder=0):
            return Schritt(titel, blender_befehl(skript, ifc, out, *basis, *flags), bilder)

        geschosse = [g for g in umgebung.geschosse(context)]
        if e.ansicht in ("GESAMT", "SCHNITT"):
            flags = ["--schnitt"] if e.ansicht == "SCHNITT" else []
            titel = "Schnitt" if flags else "Gesamtansicht"
            schritte = [schritt(titel, *flags, *([] if e.video else ["--stills"]), bilder=0 if e.video else 5)]
        elif e.ansicht == "GESCHOSS":
            if e.geschoss in ("", "-"):
                self.report({"ERROR"}, "Erst ein Geschoss wählen (Modell laden oder analysieren).")
                return {"CANCELLED"}
            schritte = [schritt(f"Geschoss {e.geschoss}", f"--geschoss={e.geschoss}",
                                *(["--video"] if e.video else []), bilder=0 if e.video else 4)]
        else:  # all views as videos, then the collage (up to 6 clips: whole, 4 storeys, cutaway)
            auswahl = geschosse[-4:][::-1]  # top-down, like scripts/alles.ps1
            schritte = [schritt("Gesamtansicht"), schritt("Schnitt", "--schnitt")]
            schritte += [schritt(f"Geschoss {g}", f"--geschoss={g}", "--video") for g in auswahl]
            clips = ([out / f"{stem}_4D.mp4"] + [out / f"{stem}_Geschoss_{g}.mp4" for g in auswahl]
                     + [out / f"{stem}_4D_Schnitt.mp4"])
            schritte.append(Schritt("Collage", blender_befehl(root / "blender" / "collage.py",
                                                              out / f"{stem}_Collage.mp4", *clips)))
        return _starten(self, Auftrag("render", schritte, str(ifc), str(out)))


class BAUABLAUF_OT_abbrechen(bpy.types.Operator):
    """Den laufenden Hintergrund-Auftrag beenden"""
    bl_idname = "bauablauf.abbrechen"
    bl_label = "Abbrechen"
    art: StringProperty(options={"HIDDEN"})

    def execute(self, context):
        auftraege.abbrechen(self.art)
        return {"FINISHED"}


class BAUABLAUF_OT_oeffnen(bpy.types.Operator):
    """Datei oder Ordner mit dem Standardprogramm öffnen"""
    bl_idname = "bauablauf.oeffnen"
    bl_label = "Öffnen"
    filepath: StringProperty(options={"HIDDEN"})

    def execute(self, context):
        if not Path(self.filepath).exists():
            self.report({"ERROR"}, f"Nicht gefunden: {self.filepath}")
            return {"CANCELLED"}
        auftraege.oeffnen(self.filepath)
        return {"FINISHED"}


class BAUABLAUF_OT_ifc_speichern(bpy.types.Operator):
    """Das Bonsai-Projekt speichern, damit die Hintergrund-Aufträge den aktuellen Stand lesen"""
    bl_idname = "bauablauf.ifc_speichern"
    bl_label = "IFC speichern"

    def execute(self, context):
        return bpy.ops.bim.save_project()


KLASSEN = (BAUABLAUF_OT_analysieren, BAUABLAUF_OT_app_bauen, BAUABLAUF_OT_plan_waehlen,
           BAUABLAUF_OT_plan_uebernehmen, BAUABLAUF_OT_tabellen_exportieren, BAUABLAUF_OT_ifc_laden, BAUABLAUF_OT_film_rendern,
           BAUABLAUF_OT_abbrechen, BAUABLAUF_OT_oeffnen, BAUABLAUF_OT_ifc_speichern)


def register():
    for k in KLASSEN:
        bpy.utils.register_class(k)


def unregister():
    for k in reversed(KLASSEN):
        bpy.utils.unregister_class(k)
