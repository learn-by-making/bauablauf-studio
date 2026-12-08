# SPDX-License-Identifier: GPL-3.0-or-later
"""Panel settings (per scene, saved with the .blend) and add-on preferences."""

import bpy
from bpy.props import BoolProperty, EnumProperty, IntProperty, StringProperty

from . import umgebung

_GESCHOSSE: list = []  # Blender needs the enum items kept alive


def _geschoss_items(self, context):
    global _GESCHOSSE
    namen = umgebung.geschosse(context) if context else []
    _GESCHOSSE = [(n, n, "") for n in namen] or [("-", "–", "Erst Modell laden oder analysieren")]
    return _GESCHOSSE


class BauablaufEinstellungen(bpy.types.PropertyGroup):
    quelle: EnumProperty(
        name="IFC",
        items=[("BONSAI", "Aus Bonsai", "Das in Bonsai geladene IFC-Projekt verwenden"),
               ("DATEI", "Datei wählen", "Eine IFC-Datei auf der Festplatte verwenden")],
        default="BONSAI")
    ifc_datei: StringProperty(name="IFC-Datei", subtype="FILE_PATH", description="IFC-Datei für die Auswertung")
    ausgabe_ordner: StringProperty(
        name="Ausgabe", subtype="DIR_PATH",
        description="Ordner für Analyse und Bauablauf-Studio (leer: neben dem IFC)")

    plan_datei: StringProperty(name="Plan (JSON)", subtype="FILE_PATH",
                               description="Plan-Export aus Bauablauf-Studio (*.json)")
    plan_ueberschreiben: BoolProperty(
        name="Original-IFC überschreiben", default=False,
        description="Den Terminplan direkt ins IFC schreiben statt in eine Kopie *_mit_Plan.ifc")

    tabellen_datei: StringProperty(
        name="Projekt oder Plan", subtype="FILE_PATH",
        description="Projektdatei (*.bauablauf.json) oder „Plan + Kosten (JSON)“ aus Bauablauf-Studio")
    tabellen_ordner: StringProperty(name="Ordner", subtype="DIR_PATH",
                                    description="Ordner für die CSV-Tabellen (leer: tabellen/ neben dem IFC)")
    tabellen_sprache: EnumProperty(
        name="Sprache",
        items=[("de", "Deutsch", "Deutsche Spaltennamen und Zahlen (1234,56) für deutsches Excel"),
               ("en", "English", "English headers and numbers (1234.56)")],
        default="de")

    ansicht: EnumProperty(
        name="Ansicht",
        items=[("GESAMT", "Gesamtansicht", "Das ganze Gebäude von schräg oben"),
               ("SCHNITT", "Schnitt", "Fassade Süd/Ost offen, Blick aus Augenhöhe"),
               ("GESCHOSS", "Geschoss", "Alles über dem Geschoss ausgeblendet, Blick von oben"),
               ("ALLE", "Alle + Collage", "Gesamt, Schnitt, bis zu vier Geschosse und eine Collage (nur Video)")],
        default="GESAMT")
    geschoss: EnumProperty(name="Geschoss", items=_geschoss_items)
    wachsen: EnumProperty(
        name="Wachsen",
        items=[("KEINE", "Aus", "Bauteile erscheinen, wenn ihr Vorgang beginnt"),
               ("WAENDE", "Wände", "Wände wachsen aus dem Boden (nicht die mit Fenstern)"),
               ("ROHBAU", "Rohbau", "Wände, Stützen und Decken wachsen"),
               ("ALLES", "Rohbau + TGA", "Auch Lüftung, Rohre und Kabeltrassen wachsen entlang ihrer Länge")],
        default="WAENDE")
    farbe: EnumProperty(
        name="Farbe im Bau",
        items=[("GRUEN", "Grün", "Bauteile im Bau grün, wie Bonsai sie zeigt"),
               ("GEWERK", "Gewerk", "Bauteile im Bau in der Farbe ihres Gewerks, mit Legende im Bild")],
        default="GRUEN")
    fpw: IntProperty(name="Bilder je Woche", default=30, min=2, max=240,
                     description="Wie viele Videobilder eine Bauwoche dauert (24 Bilder = 1 Sekunde)")
    video: BoolProperty(name="Als Video", default=True,
                        description="Aus: nur Standbilder (schnell, zum Prüfen)")
    fokus: StringProperty(name="Fokus", default="",
                          description="Kamera auf einen Bauabschnitt richten: voller Name wie „Haus BA2“ oder kurz „BA2“, "
                                      "wenn eindeutig (leer: ganzes Modell)")
    render_ordner: StringProperty(name="Ordner", subtype="DIR_PATH",
                                  description="Ordner für Filme und Bilder (leer: render/ neben dem IFC)")


class BauablaufAddonEinstellungen(bpy.types.AddonPreferences):
    bl_idname = umgebung.PAKET

    projektordner: StringProperty(
        name="Projektordner", subtype="DIR_PATH",
        description="Nur für Entwicklung: Repository mit scripts/, bauablauf/, app/ und blender/ "
                    "(leer: die mitgelieferte Kopie)")

    def draw(self, context):
        self.layout.prop(self, "projektordner")
        root = umgebung.projekt_root()
        self.layout.label(text=str(root) if root else "Programmdateien nicht gefunden",
                          icon="CHECKMARK" if root else "ERROR", translate=False)


KLASSEN = (BauablaufEinstellungen, BauablaufAddonEinstellungen)


def register():
    for k in KLASSEN:
        bpy.utils.register_class(k)
    bpy.types.Scene.bauablauf = bpy.props.PointerProperty(type=BauablaufEinstellungen)


def unregister():
    del bpy.types.Scene.bauablauf
    for k in reversed(KLASSEN):
        bpy.utils.unregister_class(k)
