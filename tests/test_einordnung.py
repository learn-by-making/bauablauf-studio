"""Checks bauablauf/einordnung.py on small elements built in memory: one call for the elements of a building
gives per element trade, cost group, catalogue row, Vergabeeinheit and reason — a load-bearing wall, a façade
element, an element no catalogue row matches (fallback row, low confidence), and a position rule (a floor
covering on the ground slab is 324, the same covering on its own stays 353).

    pwsh -NoProfile -File scripts\\blender-einzeln.ps1 --python tests\\test_einordnung.py

Prints OK or the failed checks (exit code 1).
"""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import ifcopenshell  # noqa: E402
import ifcopenshell.api.pset  # noqa: E402
import ifcopenshell.api.root  # noqa: E402
import ifcopenshell.api.unit  # noqa: E402

from bauablauf import katalog  # noqa: E402
from bauablauf.einordnung import einordnung, ifc_klasse, vordefiniert  # noqa: E402

FEHLER = []
FELDER = ["gewerk", "kg", "grund", "sicherheit", "art", "ve", "art_sicherheit", "art_grund", "aussen_quelle"]


def pruefe(bedingung, text):
    print(("  ok    " if bedingung else "  FEHLER ") + text)
    if not bedingung:
        FEHLER.append(text)


f = ifcopenshell.file(schema="IFC4")
ifcopenshell.api.root.create_entity(f, ifc_class="IfcProject", name="Probe")
ifcopenshell.api.unit.assign_unit(f)


def element(cls, name, typ=None, pset=None, werte=None):
    e = ifcopenshell.api.root.create_entity(f, ifc_class=cls, name=name, predefined_type=typ)
    if pset:
        ifcopenshell.api.pset.edit_pset(f, pset=ifcopenshell.api.pset.add_pset(f, product=e, name=pset), properties=werte)
    return e


def bauteil(e, lo, hi, aussen_geom=None, senkrecht=True):
    typ = vordefiniert(e)
    return {"element": e, "klasse": ifc_klasse(e), "typ": "" if typ == "NOTDEFINED" else typ, "min": list(lo), "max": list(hi),
            "aussen_geom": aussen_geom, "kontext": {"eltern": None, "senkrecht": senkrecht}}


wand = element("IfcWall", "Innenwand Achse B", pset="Pset_WallCommon", werte={"LoadBearing": True, "IsExternal": False})
fassade = element("IfcCurtainWall", "Glasfassade Süd")
kasten = element("IfcBuildingElementProxy", "Kasten 17")
platte = element("IfcSlab", "Bodenplatte", typ="BASESLAB")
belag = element("IfcCovering", "Linoleum Flur", typ="FLOORING")
belag_oben = element("IfcCovering", "Linoleum Flur 1. OG", typ="FLOORING")

print("== ein Aufruf je Gebäude, ein Ergebnis je Bauteil")
haus = [bauteil(wand, (0, 5, 0), (10, 5.2, 3)),
        bauteil(fassade, (0, 0, 0), (10, 0.2, 3), aussen_geom=True),
        bauteil(kasten, (2, 2, 0), (3, 3, 1)),
        bauteil(platte, (0, 0, -0.3), (10, 10, 0), senkrecht=False),
        bauteil(belag, (0, 0, 0), (10, 10, 0.02), senkrecht=False)]
r = einordnung(haus)
pruefe(len(r) == len(haus), f"{len(r)} Ergebnisse für {len(haus)} Bauteile")
pruefe(all(list(x) == FELDER for x in r), "jedes mit " + ", ".join(FELDER))
w, fa, ka, pl, be = r

print("== tragende Wand")
pruefe(w["gewerk"] == "Rohbau Wände und Stützen" and w["kg"] == "341", f"Rohbau Wände und Stützen, KG 341 (ist {w['gewerk']}, {w['kg']})")
pruefe(w["sicherheit"] == "hoch" and "Pset IsExternal" in w["grund"], f"sicher aus dem Pset (ist {w['sicherheit']}, {w['grund']})")
pruefe(w["art"] == "beton.wand" and w["ve"] == katalog.ve_text("beton"), f"Zeile beton.wand, Betonarbeiten (ist {w['art']}, {w['ve']})")
pruefe(w["aussen_quelle"] == "Pset IsExternal", f"innen/außen aus dem Pset (ist {w['aussen_quelle']})")

print("== Fassadenbauteil")
pruefe(fa["gewerk"] == "Fassade und Fenster" and fa["kg"] == "337", f"Fassade und Fenster, KG 337 (ist {fa['gewerk']}, {fa['kg']})")
pruefe(katalog.ART[fa["art"]]["stufe"] == "Fassade und Fenster" and fa["art_sicherheit"] != "niedrig",
       f"eine Fassaden-Zeile, nicht geraten (ist {fa['art']}, {fa['art_sicherheit']})")
pruefe(fa["aussen_quelle"] == "Lage am Gebäuderand", f"außen nach der Lage (ist {fa['aussen_quelle']})")

print("== ohne passende Zeile")
pruefe(ka["kg"] == "300" and "keine Regel" in ka["grund"], f"kein Gewerk nach Regel: KG 300 (ist {ka['kg']}, {ka['grund']})")
pruefe(ka["art"] == katalog.ERSATZ[ka["gewerk"]], f"Ersatzzeile des Gewerks {ka['gewerk']} (ist {ka['art']})")
pruefe(ka["art_sicherheit"] == "niedrig" and "keine Zeile passt" in ka["art_grund"],
       f"Vertrauen niedrig, Grund genannt (ist {ka['art_sicherheit']}, {ka['art_grund']})")

print("== Lage-Regel")
pruefe(pl["gewerk"] == "Gründung" and pl["kg"] == "322", f"Bodenplatte: Gründung, KG 322 (ist {pl['gewerk']}, {pl['kg']})")
pruefe(be["gewerk"] == "Bodenbelag" and be["kg"] == "324" and "Bodenplatte" in be["grund"],
       f"Belag auf der Bodenplatte: KG 324 (ist {be['kg']}, {be['grund']})")
allein = einordnung([bauteil(belag_oben, (0, 0, 3.3), (10, 10, 3.32), senkrecht=False)])[0]
pruefe(allein["kg"] == "353" and "Bodenplatte" not in allein["grund"], f"derselbe Belag ohne Bodenplatte: KG 353 (ist {allein['kg']})")
pruefe(be["art"] == allein["art"] and katalog.ART[be["art"]]["ve"] == "bodenbelag",
       f"die Zeile folgt dem Bauteil, nicht der Lage (ist {be['art']}, {allein['art']})")

if FEHLER:
    print(f"{len(FEHLER)} FEHLER")
    sys.exit(1)
print("OK")
