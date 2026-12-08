# SPDX-License-Identifier: GPL-3.0-or-later
"""Headless test of the Bauablauf-Studio add-on: buttons through the real background jobs.

    blender -b --python blender/tests/test_addon.py -- MODEL.ifc WORK_DIR [--installiert] [--plan]
                                                       [--render=gesamt,schnitt,geschoss,fokus,fokus-falsch,video,alle,gewerk]
    blender -b --factory-startup --python blender/tests/test_addon.py -- MODEL.ifc WORK_DIR --ohne-bonsai

MODEL.ifc is copied to WORK_DIR, so every output (analysis, app, plan IFC, renders) lands
there. Without --installiert the add-on is registered straight from blender/bauablauf_addon/
(development); with it, the installed extension bl_ext.user_default.bauablauf_4d is enabled.
--plan makes a plan with `node app/cli.mjs` from the analysis and runs "Plan übernehmen"
and "In Bonsai laden". Use an isolated Blender profile (BLENDER_USER_CONFIG/_SCRIPTS/_EXTENSIONS)
in which Bonsai is enabled. Exits with 1 on the first failed check.
"""

import shutil
import subprocess
import sys
import time
import traceback
from pathlib import Path

import bpy

args = sys.argv[sys.argv.index("--") + 1:]
QUELLE = Path(args[0]).resolve()
WORK = Path(args[1]).resolve()
INSTALLIERT = "--installiert" in args
RENDER = next((a.split("=", 1)[1].split(",") for a in args if a.startswith("--render=")), [])
MIT_PLAN = "--plan" in args
OHNE_BONSAI = "--ohne-bonsai" in args  # run with --factory-startup: Bonsai is not enabled
REPO = Path(__file__).resolve().parents[2]
FEHLER = []


def pruefe(bedingung, text):
    print(("  ok   " if bedingung else "  FEHLER ") + text)
    if not bedingung:
        FEHLER.append(text)
    return bedingung


class Layout:
    """Stands in for bpy.types.UILayout: records what a panel draws, as indented text."""

    def __init__(self, zeilen, tiefe=0):
        self.zeilen, self.tiefe = zeilen, tiefe
        self.scale_y, self.enabled, self.alert = 1.0, True, False

    def _neu(self, art):
        self.zeilen.append("  " * self.tiefe + f"[{art}]")
        return Layout(self.zeilen, self.tiefe + 1)

    def row(self, **k):
        return Layout(self.zeilen, self.tiefe)

    def column(self, **k):
        return Layout(self.zeilen, self.tiefe)

    def box(self):
        return self._neu("box")

    def label(self, text="", icon="NONE", translate=True):
        self.zeilen.append("  " * self.tiefe + (f"({icon}) " if icon not in ("NONE", "BLANK1") else "") + text)

    def prop(self, data, name, text=None, **k):
        wert = getattr(data, name)
        self.zeilen.append("  " * self.tiefe + f"<{text if text is not None else name}: {wert!r}>")

    def operator(self, idname, text=None, icon="NONE", **k):
        mod, name = idname.split(".")
        op = getattr(getattr(bpy.ops, mod), name)
        self.zeilen.append("  " * self.tiefe + f"[Knopf {text or op.get_rna_type().name}]")
        return type("Op", (), {})()

    def progress(self, factor=0, type="BAR", text=""):
        self.zeilen.append("  " * self.tiefe + f"[Fortschritt {factor:.0%}: {text}]")


def panel_text(addon) -> str:
    """Draw all panels of the add-on into text (headless there is no UI to screenshot)."""
    zeilen = []
    for klasse in addon.panel.KLASSEN:
        if hasattr(klasse, "poll") and not klasse.poll(bpy.context):
            continue
        zeilen.append(f"== {klasse.bl_label}")
        obj = type("P", (), {"layout": Layout(zeilen, 1)})()
        klasse.draw(obj, bpy.context)
    return "\n".join(zeilen)


def warte(addon, art):
    t = time.time()
    a = addon.auftraege.warten(art, zeitlimit=3600)
    print(f"  {art}: {a.status} nach {time.time() - t:.0f} s {a.meldung}")
    if a.status != "fertig":
        print(addon.auftraege.log_ende(a, 30))
    return a


def ifc_laden(pfad):
    bpy.ops.bim.load_project(filepath=str(pfad), skip_recent=True)
    import bonsai.tool as tool
    return tool.Ifc.get()


def main():
    WORK.mkdir(parents=True, exist_ok=True)
    ifc = WORK / QUELLE.name
    shutil.copy2(QUELLE, ifc)

    print("== Registrieren", "(installierte Erweiterung)" if INSTALLIERT else "(aus dem Repository)")
    if INSTALLIERT:
        bpy.ops.preferences.addon_enable(module="bl_ext.user_default.bauablauf_4d")
        addon = sys.modules["bl_ext.user_default.bauablauf_4d"]
    else:
        sys.path.insert(0, str(REPO / "blender"))
        import bauablauf_addon as addon
        addon.register()
    pruefe(hasattr(bpy.types, "BAUABLAUF_PT_haupt"), "Panel registriert")
    if not OHNE_BONSAI:
        pruefe(addon.umgebung.bonsai_aktiv(), "Bonsai aktiv")
    root = addon.umgebung.projekt_root()
    pruefe(root is not None, f"Programmdateien: {root}")
    if INSTALLIERT:
        pruefe(root and root.name == "vendor", "mitgelieferte Kopie (vendor/) wird benutzt")

    if OHNE_BONSAI:
        print("== Ohne Bonsai")
        pruefe(not addon.umgebung.bonsai_aktiv(), "Bonsai als fehlend erkannt")
        text = panel_text(addon)
        print(text)
        pruefe("(ERROR) Bonsai" in text and "bonsaibim.org" in text, "Panel zeigt den Hinweis")
        bpy.context.scene.bauablauf.quelle = "DATEI"
        bpy.context.scene.bauablauf.ifc_datei = str(ifc)
        try:
            ergebnis = bpy.ops.bauablauf.analysieren()
        except RuntimeError as ex:  # operator errors are raised in background mode
            ergebnis = str(ex)
        print("  Knopf:", ergebnis)
        pruefe(ergebnis != {"FINISHED"} and "analyse" not in addon.auftraege.AUFTRAEGE, "Knopf startet nichts")
        return

    print("== IFC in Bonsai laden")
    f = ifc_laden(ifc)
    pruefe(f is not None and addon.umgebung.ifc_pfad(bpy.context) == ifc, f"Bonsai-Projekt: {ifc.name}")
    e = bpy.context.scene.bauablauf
    pruefe(len(addon.umgebung.geschosse(bpy.context)) > 0, f"Geschosse: {addon.umgebung.geschosse(bpy.context)}")
    text = panel_text(addon)
    pruefe("<farbe: 'GRUEN'>" in text, "Film: Auswahl „Farbe im Bau“, Vorgabe Grün")
    pruefe("Open IFC Project" not in text, "aus Bonsai: kein Hinweis zur Ansicht")
    e.quelle, e.ifc_datei = "DATEI", str(ifc)
    hinweis = bpy.app.translations.pgettext_iface("Zur Ansicht das IFC in Bonsai öffnen: File › Open IFC Project")  # English UI: translated
    pruefe(f"(INFO) {hinweis}" in " ".join(panel_text(addon).split()),
           "Datei wählen: Hinweis, wie man das IFC ansieht")
    e.quelle = "BONSAI"

    print("== Modell analysieren")
    pruefe(bpy.ops.bauablauf.analysieren() == {"FINISHED"}, "Knopf gestartet")
    pruefe(addon.auftraege.AUFTRAEGE["analyse"].laeuft, "läuft im Hintergrund (Operator kehrt sofort zurück)")
    a = warte(addon, "analyse")
    z = addon.auftraege.zusammenfassung(ifc)
    if pruefe(a.status == "fertig" and z and z["elemente"] > 0, "Zusammenfassung gefüllt"):
        print(f"  {z['elemente']} Bauteile, {z['geschosse']} Geschosse, {z['gewerke']} Gewerke, "
              f"KG {z['mit_kg']}/{z['elemente']}, Gebäude {z['gebaeude']}")

    namen = addon.auftraege.zusammenfassen({"geschosse": [
        {"gebaeude": "Haus", "name": "EG", "hoehe": 0.0}, {"gebaeude": "Haus", "name": "OG", "hoehe": 3.0},
        {"gebaeude": "Nebenhaus", "name": "EG", "hoehe": 0.0}]}, "x.ifc")["geschoss_namen"]
    pruefe(namen == ["Haus/EG", "Nebenhaus/EG", "OG"], f"Geschossnamen für --geschoss wie im Film (ist {namen})")

    print("== Bauablauf-Studio öffnen")
    pruefe(bpy.ops.bauablauf.app_bauen() == {"FINISHED"}, "Knopf gestartet")
    a = warte(addon, "app")
    html = Path(a.ergebnis)
    pruefe(a.status == "fertig" and html.is_file() and html.stat().st_size > 10_000,
           f"{html.name} ({html.stat().st_size / 1e6:.1f} MB)" if html.is_file() else "HTML fehlt")

    if MIT_PLAN:
        print("== Plan übernehmen")
        plan = WORK / "plan.json"
        r = subprocess.run(["node", str(root / "app" / "cli.mjs"), z["json"], str(plan)], capture_output=True, text=True,
                           encoding="utf-8")
        print("  node:", (r.stdout or r.stderr).strip().splitlines()[:1])
        if pruefe(plan.is_file(), "Plan-JSON aus app/cli.mjs"):
            e.plan_datei = str(plan)
            pruefe(bpy.ops.bauablauf.plan_uebernehmen() == {"FINISHED"}, "Knopf gestartet")
            a = warte(addon, "plan")
            neu = Path(a.ergebnis)
            pruefe(a.status == "fertig" and neu.is_file() and neu.name.endswith("_mit_Plan.ifc"), f"{neu.name} geschrieben")
            print("== Panel nach Plan übernehmen\n" + panel_text(addon))
            pruefe(bpy.ops.bauablauf.ifc_laden(filepath=str(neu)) == {"FINISHED"}, "In Bonsai laden")
            import bonsai.tool as tool
            ws = [w.Name for w in tool.Ifc.get().by_type("IfcWorkSchedule")]
            pruefe(ws == ["Terminplan (Bauablauf-Studio)"], f"Bonsai zeigt den neuen Terminplan: {ws}")
            e = bpy.context.scene.bauablauf  # fresh scene after loading
            pruefe(addon.umgebung.ifc_pfad(bpy.context) == neu, "Knöpfe arbeiten jetzt mit dem neuen IFC")

    for art in RENDER:
        e = bpy.context.scene.bauablauf
        cur = addon.umgebung.ifc_pfad(bpy.context)
        print(f"== 4D-Film rendern: {art}" + (" (Videos + Collage)" if art == "alle" else " (Video)" if art == "video" else " (Standbilder)"))
        e.video = False
        e.fpw = 10
        e.fokus = ""
        e.farbe = "GEWERK" if art == "gewerk" else "GRUEN"
        if art == "video":
            e.ansicht = "GESAMT"
            e.video = True
        elif art == "alle":
            e.ansicht = "ALLE"
            e.video = True
            e.fpw = 5
        elif art == "geschoss":
            e.ansicht = "GESCHOSS"
            e.geschoss = addon.umgebung.geschosse(bpy.context)[0]
        elif art == "schnitt":
            e.ansicht = "SCHNITT"
        elif art in ("fokus", "fokus-falsch"):
            e.ansicht = "GESAMT"
            import bonsai.tool as tool
            sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
            from bauablauf.zugehoerigkeit import Zugehoerigkeit
            abschnitte = Zugehoerigkeit(tool.Ifc.get()).abschnitte()
            if art == "fokus" and not pruefe(abschnitte, "das Modell hat Bauabschnitte"):
                continue
            e.fokus = abschnitte[0] if art == "fokus" else "BA9"
            print(f"  Fokus: {e.fokus}")
        else:
            e.ansicht = "GESAMT"
        e.render_ordner = str(WORK / "render")
        vorher = set((WORK / "render").glob("*.png"))
        pruefe(bpy.ops.bauablauf.film_rendern() == {"FINISHED"}, "Knopf gestartet")
        t0 = time.time()
        a = addon.auftraege.AUFTRAEGE["render"]
        verlauf = []
        while a.laeuft:
            addon.auftraege.pruefen(a)
            if not verlauf or verlauf[-1] != round(a.fortschritt, 2):
                verlauf.append(round(a.fortschritt, 2))
            time.sleep(0.5)
        print(f"  render: {a.status} nach {time.time() - t0:.0f} s, Fortschritt {verlauf} {a.meldung}")
        mit_farbe = [s for s in a.schritte if "--farbe=gewerk" in s.befehl]
        if art == "gewerk":
            log = Path(a.log).read_text(encoding="utf-8", errors="replace") if a.log else ""
            pruefe(len(mit_farbe) == len(a.schritte) and "Legende:" in log and "Farbe je Gewerk:" in log,
                   "Farbe Gewerk: --farbe=gewerk bis zu render_4d.py durchgereicht, Legende im Bild")
        else:
            pruefe(not mit_farbe, "Farbe Grün: render_4d.py ohne --farbe")
        if a.status != "fertig":
            print(addon.auftraege.log_ende(a, 30))
        if art == "fokus-falsch":
            pruefe(a.status != "fertig" and "unbekannter Bauabschnitt" in a.meldung,
                   f"falscher Fokus: verständliche Meldung (ist {a.meldung!r})")
            continue
        if art == "video":
            pruefe(a.status == "fertig" and any((WORK / "render").glob("*_4D.mp4")), "Video geschrieben")
        elif art == "alle":
            videos = sorted(p.name for p in (WORK / "render").glob("*.mp4"))
            pruefe(a.status == "fertig" and any(v.endswith("_Collage.mp4") for v in videos)
                   and len(videos) == len(a.schritte), f"{len(a.schritte)} Schritte, Videos: {videos}")
        else:
            neu = sorted(set((WORK / "render").glob("*.png")) - vorher)
            pruefe(a.status == "fertig" and len(neu) == (4 if art == "geschoss" else 5),
                   f"{len(neu)} Bilder: {[p.name for p in neu]}")
        pruefe(len(verlauf) > 2, "Fortschritt wurde angezeigt")

    print("== Panel (als Text)\n" + panel_text(addon))


try:
    main()
except Exception:
    traceback.print_exc()
    FEHLER.append("Ausnahme")
print("\nERGEBNIS:", "alles ok" if not FEHLER else f"{len(FEHLER)} Fehler: {FEHLER}")
sys.stdout.flush()
sys.exit(1 if FEHLER else 0)
