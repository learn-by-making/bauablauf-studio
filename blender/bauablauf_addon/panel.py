# SPDX-License-Identifier: GPL-3.0-or-later
"""Sidebar panel in the 3D viewport, tab "Bauablauf"."""

import textwrap
import time
from pathlib import Path

import bpy
from bpy.app.translations import pgettext_iface as _

from . import auftraege, umgebung


def _text(layout, text: str, icon="NONE", breite=42):
    """A label that wraps (the sidebar is narrow)."""
    zeilen = textwrap.wrap(text, breite) or [""]
    col = layout.column(align=True)
    col.scale_y = 0.85
    for i, z in enumerate(zeilen):
        col.label(text=z, icon=icon if i == 0 else "BLANK1", translate=False)


def _auftrag(layout, art: str, ifc) -> auftraege.Auftrag | None:
    """Status of the job for this IFC: progress bar and cancel, or error, or done."""
    a = auftraege.AUFTRAEGE.get(art)
    if not a or (ifc and a.ifc != str(ifc)):
        return None
    if a.laeuft:
        row = layout.row(align=True)
        # without progress information (analysis, app) show the elapsed time instead
        stand = f"{a.fortschritt:.0%}" if a.fortschritt > 0 else f"{time.time() - a.beginn:.0f} s"
        row.progress(factor=a.fortschritt, type="BAR", text=f"{_(a.schritte[a.index].titel)} … {stand}"
                     + (f" ({a.index + 1}/{len(a.schritte)})" if len(a.schritte) > 1 else ""))
        row.operator("bauablauf.abbrechen", text="", icon="CANCEL").art = art
    elif a.status == "fehler":
        box = layout.box()
        _text(box, _(a.meldung), icon="ERROR")
        box.operator("bauablauf.oeffnen", text="Protokoll öffnen", icon="TEXT").filepath = str(a.log)
    elif a.status == "abgebrochen":
        layout.label(text="Abgebrochen.", icon="INFO")
    return a


class BAUABLAUF_PT_haupt(bpy.types.Panel):
    bl_label = "Bauablauf-Studio"
    bl_idname = "BAUABLAUF_PT_haupt"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Bauablauf"

    def draw(self, context):
        layout = self.layout
        e = context.scene.bauablauf
        if not umgebung.bonsai_aktiv():
            box = layout.box()
            _text(box, _("Bonsai ist nicht installiert oder nicht aktiviert."), icon="ERROR")
            _text(box, _("Bearbeiten › Einstellungen › Erweiterungen: „Bonsai“ installieren und aktivieren "
                         "(bonsaibim.org). Bauablauf-Studio braucht Bonsai für IFC und 4D."))
            return
        if umgebung.projekt_root() is None:
            box = layout.box()
            _text(box, _("Programmdateien nicht gefunden. Add-on aus der Zip-Datei installieren oder in den "
                         "Add-on-Einstellungen den Projektordner setzen."), icon="ERROR")
            return
        layout.row().prop(e, "quelle", expand=True)
        ifc = umgebung.ifc_pfad(context)
        if e.quelle == "DATEI":
            layout.prop(e, "ifc_datei", text="")
            _text(layout, _("Zur Ansicht das IFC in Bonsai öffnen: File › Open IFC Project"), icon="INFO")
        elif ifc is None:
            f, _pfad = umgebung.bonsai_ifc()
            _text(layout, _("Bonsai-Projekt erst speichern (Datei › Speichern).") if f is not None
                  else _("In Bonsai ist kein IFC geladen. Projekt öffnen oder „Datei wählen“."), icon="INFO")
            if f is not None:
                layout.operator("bauablauf.ifc_speichern", icon="FILE_TICK")
        if ifc is not None:
            if not ifc.is_file():
                layout.label(text="Datei nicht gefunden", icon="ERROR")
            else:
                layout.label(text=ifc.name, icon="FILE", translate=False)
            if e.quelle == "BONSAI" and umgebung.bonsai_ungespeichert():
                box = layout.box()
                _text(box, _("Ungespeicherte Änderungen: die Aufträge lesen die Datei auf der Festplatte."),
                      icon="ERROR")
                box.operator("bauablauf.ifc_speichern", icon="FILE_TICK")
        layout.prop(e, "ausgabe_ordner")


class _Unter:
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Bauablauf"
    bl_parent_id = "BAUABLAUF_PT_haupt"

    @classmethod
    def poll(cls, context):
        return umgebung.bonsai_aktiv() and umgebung.projekt_root() is not None


class BAUABLAUF_PT_analyse(_Unter, bpy.types.Panel):
    bl_label = "Modell analysieren"
    bl_idname = "BAUABLAUF_PT_analyse"

    def draw(self, context):
        layout = self.layout
        ifc = umgebung.ifc_pfad(context)
        layout.operator("bauablauf.analysieren", icon="VIEWZOOM")
        _auftrag(layout, "analyse", ifc)
        z = auftraege.zusammenfassung(ifc, umgebung.analyse_json(context, ifc) if ifc else None)
        if not z:
            return
        box = layout.box()
        col = box.column(align=True)
        col.label(text=z["projekt"], icon="HOME", translate=False)
        col.label(text=f"{z['elemente']} {_('Bauteile')}, {z['geschosse']} {_('Geschosse')}, "
                       f"{z['gewerke']} {_('Gewerke')}", translate=False)
        if z["elemente"]:
            n = z["elemente"]
            col.label(text=f"{_('KG-Zuordnung')}: {z['kg_sicher'] / n:.0%} {_('sicher')}, "
                           f"{z.get('kg_mittel', 0) / n:.0%} {_('mittel')}", translate=False)
        if z["kg_gruppen"]:
            col.label(text="KG " + ", ".join(f"{k}: {m}" for k, m in z["kg_gruppen"]), translate=False)
        if z["kg_pruefen"]:
            col.label(text=f"{z['kg_pruefen']} {_('Bauteile prüfen (keine Regel)')}", icon="ERROR", translate=False)
        if z["positionen"]:
            col.label(text=f"{z['positionen']} {_('LV-Positionen im IFC')}", translate=False)
        sub = box.column(align=True)
        sub.label(text="Gewerke", icon="TOOL_SETTINGS")
        for name, n in z["top_gewerke"]:
            sub.label(text=f"   {n:>5}  {name}", translate=False)
        sub = box.column(align=True)
        sub.label(text="Bauabschnitte (Vorschlag)", icon="MOD_ARRAY")
        for gb in z["gebaeude"]:
            art = f" {_('Viertel')}" if gb["art"] else ""
            sub.label(text=f"   {gb['name']}: {gb['abschnitte']}{art} ({gb['flaeche']:.0f} m²)", translate=False)
        box.operator("bauablauf.oeffnen", text="Analyse-Datei öffnen", icon="TEXT").filepath = z.get("json", "")


class BAUABLAUF_PT_app(_Unter, bpy.types.Panel):
    bl_label = "Bauablauf-Studio"
    bl_idname = "BAUABLAUF_PT_app"

    def draw(self, context):
        layout = self.layout
        ifc = umgebung.ifc_pfad(context)
        layout.operator("bauablauf.app_bauen", icon="URL")
        a = _auftrag(layout, "app", ifc)
        html = umgebung.app_html(context, ifc) if ifc else None
        if html and html.is_file() and not (a and a.laeuft):
            row = layout.row()
            row.label(text=html.name, icon="CHECKMARK", translate=False)
            row.operator("bauablauf.oeffnen", text="", icon="FILE_FOLDER").filepath = str(html.parent)
            layout.operator("bauablauf.oeffnen", text="Vorhandene App öffnen", icon="WORLD").filepath = str(html)


class BAUABLAUF_PT_plan(_Unter, bpy.types.Panel):
    bl_label = "Plan übernehmen"
    bl_idname = "BAUABLAUF_PT_plan"

    def draw(self, context):
        layout = self.layout
        e = context.scene.bauablauf
        ifc = umgebung.ifc_pfad(context)
        row = layout.row(align=True)
        row.prop(e, "plan_datei", text="")
        layout.prop(e, "plan_ueberschreiben")
        layout.operator("bauablauf.plan_uebernehmen", icon="IMPORT")
        a = _auftrag(layout, "plan", ifc)
        if a and a.status == "fertig":
            _text(layout, f"{_('Terminplan geschrieben')}: {Path(a.ergebnis).name}", icon="CHECKMARK")
            op = layout.operator("bauablauf.ifc_laden", icon="FILE_REFRESH",
                                 text="In Bonsai neu laden" if a.ergebnis == a.ifc else "In Bonsai laden")
            op.filepath = a.ergebnis


class BAUABLAUF_PT_tabellen(_Unter, bpy.types.Panel):
    bl_label = "Tabellen exportieren"
    bl_idname = "BAUABLAUF_PT_tabellen"

    def draw(self, context):
        layout = self.layout
        e = context.scene.bauablauf
        ifc = umgebung.ifc_pfad(context)
        _text(layout, _("Kostenverfolgung je Position, Vorgang, Los, Gewerk und KG, Mittelabfluss je Woche "
                        "und Leistungsmeldung als CSV für Excel."))
        layout.prop(e, "tabellen_datei")
        layout.prop(e, "tabellen_ordner")
        layout.prop(e, "tabellen_sprache")
        layout.operator("bauablauf.tabellen_exportieren", icon="SPREADSHEET")
        a = _auftrag(layout, "tabellen", ifc if ifc and ifc.is_file() else None)
        if a and a.status == "fertig":
            _text(layout, _("Tabellen geschrieben"), icon="CHECKMARK")
            layout.operator("bauablauf.oeffnen", text="Ordner öffnen", icon="FILE_FOLDER").filepath = a.ergebnis


class BAUABLAUF_PT_film(_Unter, bpy.types.Panel):
    bl_label = "4D-Film rendern"
    bl_idname = "BAUABLAUF_PT_film"

    def draw(self, context):
        layout = self.layout
        e = context.scene.bauablauf
        ifc = umgebung.ifc_pfad(context)
        layout.prop(e, "ansicht")
        if e.ansicht == "GESCHOSS":
            layout.prop(e, "geschoss")
        layout.prop(e, "wachsen")
        layout.prop(e, "farbe")
        layout.prop(e, "fpw")
        sub = layout.row()
        sub.enabled = e.ansicht != "ALLE"
        sub.prop(e, "video")
        layout.prop(e, "fokus")
        layout.prop(e, "render_ordner")
        layout.operator("bauablauf.film_rendern", icon="RENDER_ANIMATION")
        a = _auftrag(layout, "render", ifc)
        if a and a.status == "fertig":
            _text(layout, f"{_('Fertig nach')} {a.dauer / 60:.1f} min", icon="CHECKMARK")
        if ifc and not (a and a.laeuft):
            ordner = umgebung.render_ordner(context, ifc)
            if ordner.is_dir():
                layout.operator("bauablauf.oeffnen", text="Ordner öffnen", icon="FILE_FOLDER").filepath = str(ordner)


KLASSEN = (BAUABLAUF_PT_haupt, BAUABLAUF_PT_analyse, BAUABLAUF_PT_app, BAUABLAUF_PT_plan, BAUABLAUF_PT_tabellen, BAUABLAUF_PT_film)


def register():
    for k in KLASSEN:
        bpy.utils.register_class(k)


def unregister():
    for k in reversed(KLASSEN):
        bpy.utils.unregister_class(k)
