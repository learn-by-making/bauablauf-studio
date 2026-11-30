"""Checks the model analysis on small synthetic models with the quirks of real exports:
millimetres without area/volume units, georeferenced coordinates far from the origin,
storey elevations in mm, elements without storey, furniture, and IFC2X3 classes
(IfcWallStandardCase, IfcFlowSegment with type, curtain wall with parts).

    blender -b --python tests/test_analyse_einheiten.py

Prints OK or the failed checks (exit code 1).
"""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import ifcopenshell  # noqa: E402
import ifcopenshell.api.aggregate  # noqa: E402
import ifcopenshell.api.context  # noqa: E402
import ifcopenshell.api.geometry  # noqa: E402
import ifcopenshell.api.project  # noqa: E402
import ifcopenshell.api.pset  # noqa: E402
import ifcopenshell.api.root  # noqa: E402
import ifcopenshell.api.spatial  # noqa: E402
import ifcopenshell.api.type  # noqa: E402
import ifcopenshell.api.unit  # noqa: E402

from bauablauf.analyse import analysieren  # noqa: E402
from bauablauf.modell import matrix  # noqa: E402

FEHLER = []


def pruefe(bedingung, text):
    print(("  ok    " if bedingung else "  FEHLER ") + text)
    if not bedingung:
        FEHLER.append(text)


def geruest(version, einheit_mm):
    f = ifcopenshell.api.project.create_file(version=version)
    project = ifcopenshell.api.root.create_entity(f, ifc_class="IfcProject", name="Test")
    if einheit_mm:  # only a length unit: areas and volumes then follow it (mm², mm³)
        mm = ifcopenshell.api.unit.add_si_unit(f, unit_type="LENGTHUNIT", prefix="MILLI")
        ifcopenshell.api.unit.assign_unit(f, units=[mm])
    else:
        ifcopenshell.api.unit.assign_unit(f, length={"is_metric": True, "raw": "METERS"})
    model = ifcopenshell.api.context.add_context(f, context_type="Model")
    body = ifcopenshell.api.context.add_context(f, context_type="Model", context_identifier="Body",
                                                target_view="MODEL_VIEW", parent=model)
    site = ifcopenshell.api.root.create_entity(f, ifc_class="IfcSite", name="Grundstück")
    ifcopenshell.api.aggregate.assign_object(f, products=[site], relating_object=project)
    building = ifcopenshell.api.root.create_entity(f, ifc_class="IfcBuilding", name="Haus")
    ifcopenshell.api.aggregate.assign_object(f, products=[building], relating_object=site)
    return f, body, site, building


def platziert(f, body, cls, name, m, rep, behaelter=None, **attr):
    e = ifcopenshell.api.root.create_entity(f, ifc_class=cls, name=name, **attr)
    ifcopenshell.api.geometry.edit_object_placement(f, product=e, matrix=m)
    if rep is not None:
        ifcopenshell.api.geometry.assign_representation(f, product=e, representation=rep)
    if behaelter is not None:
        ifcopenshell.api.spatial.assign_container(f, products=[e], relating_structure=behaelter)
    return e


def modell_mm_georeferenziert():
    """IFC4 in millimetres, building at Gauß-Krüger-like coordinates (600 km / 5800 km)."""
    f, body, site, building = geruest("IFC4", einheit_mm=True)
    x0, y0 = 600_000.0, 5_800_000.0  # metres
    ifcopenshell.api.geometry.edit_object_placement(f, product=building, matrix=matrix(x0, y0, 0))
    eg = ifcopenshell.api.root.create_entity(f, ifc_class="IfcBuildingStorey", name="EG")
    og = ifcopenshell.api.root.create_entity(f, ifc_class="IfcBuildingStorey", name="OG")
    for s, z in ((eg, 0.0), (og, 3.0)):
        ifcopenshell.api.aggregate.assign_object(f, products=[s], relating_object=building)
        ifcopenshell.api.geometry.edit_object_placement(f, product=s, matrix=matrix(x0, y0, z))
        s.Elevation = z * 1000  # mm
    wand = platziert(f, body, "IfcWall", "Außenwand", matrix(x0, y0, 0),
                     ifcopenshell.api.geometry.add_wall_representation(f, context=body, length=5, height=3,
                                                                       thickness=0.2), eg)
    p = ifcopenshell.api.pset.add_pset(f, product=wand, name="Pset_WallCommon")
    ifcopenshell.api.pset.edit_pset(f, pset=p, properties={"IsExternal": True, "LoadBearing": True})
    q = ifcopenshell.api.pset.add_qto(f, product=wand, name="Qto_WallBaseQuantities")
    ifcopenshell.api.pset.edit_qto(f, qto=q, properties={"NetSideArea": 15_000_000.0})  # mm²
    platziert(f, body, "IfcSlab", "Decke", matrix(x0, y0, 3.0),  # no Qto: from the geometry
              ifcopenshell.api.geometry.add_slab_representation(
                  f, context=body, depth=0.25, polyline=[(0, 0), (5, 0), (5, 4), (0, 4)]), og,
              predefined_type="FLOOR")
    platziert(f, body, "IfcFurniture", "Tisch", matrix(x0 + 1, y0 + 1, 0),
              ifcopenshell.api.geometry.add_wall_representation(f, context=body, length=1, height=0.7,
                                                                thickness=0.8), eg)
    # contained in the building, not in a storey: the storey comes from its height
    platziert(f, body, "IfcColumn", "Stütze ohne Geschoss", matrix(x0 + 2, y0 + 2, 3.0),
              ifcopenshell.api.geometry.add_wall_representation(f, context=body, length=0.3, height=2.75,
                                                                thickness=0.3), building)
    return f


def modell_ifc2x3():
    f, body, site, building = geruest("IFC2X3", einheit_mm=False)
    eg = ifcopenshell.api.root.create_entity(f, ifc_class="IfcBuildingStorey", name="Level 1")
    ifcopenshell.api.aggregate.assign_object(f, products=[eg], relating_object=building)
    ifcopenshell.api.geometry.edit_object_placement(f, product=eg)
    eg.Elevation = 0.0
    wand = platziert(f, body, "IfcWallStandardCase", "Basic Wall:Interior - Partition (92mm Stud):1",
                     matrix(0, 0, 0), ifcopenshell.api.geometry.add_wall_representation(
                         f, context=body, length=4, height=2.7, thickness=0.12), eg)
    typ = ifcopenshell.api.root.create_entity(f, ifc_class="IfcWallType", name="Interior - Partition (92mm Stud)")
    ifcopenshell.api.type.assign_type(f, related_objects=[wand], relating_type=typ)
    p = ifcopenshell.api.pset.add_pset(f, product=wand, name="Pset_WallCommon")
    ifcopenshell.api.pset.edit_pset(f, pset=p, properties={"IsExternal": False, "LoadBearing": False})
    rohr = platziert(f, body, "IfcFlowSegment", "Pipe Types:Standard:1", matrix(0, 1, 2.5, 0),
                     ifcopenshell.api.geometry.add_wall_representation(f, context=body, length=6, height=0.05,
                                                                       thickness=0.05), eg)
    rtyp = ifcopenshell.api.root.create_entity(f, ifc_class="IfcPipeSegmentType", name="Standard")
    ifcopenshell.api.type.assign_type(f, related_objects=[rohr], relating_type=rtyp)
    cw = platziert(f, body, "IfcCurtainWall", "Curtain Wall:1", matrix(0, 5, 0), None, eg)
    for i in range(2):
        teil = platziert(f, body, "IfcPlate", f"Panel {i}", matrix(i * 1.5, 5, 0),
                         ifcopenshell.api.geometry.add_wall_representation(f, context=body, length=1.5, height=2.7,
                                                                           thickness=0.03))
        ifcopenshell.api.aggregate.assign_object(f, products=[teil], relating_object=cw)
    return f


def main():
    print("== IFC4 in mm, weit vom Nullpunkt")
    a = analysieren(modell_mm_georeferenziert(), geometrie=True)
    el = {e["name"]: e for e in a["elemente"]}
    pruefe(a["ursprung"][:2] == [600_000.0, 5_800_000.0] and a["ursprung"][2] == 0.0,
           f"lokaler Ursprung {a['ursprung']}")
    pruefe(all(-1 <= v <= 10 for e in a["elemente"] for v in e["min"] + e["max"]),
           "alle Koordinaten lokal (0 … 10 m)")
    pruefe(abs(el["Außenwand"]["menge"] - 15.0) < 1e-6 and el["Außenwand"]["einheit"] == "m²",
           f"Wandfläche 15 000 000 mm² → {el['Außenwand']['menge']} {el['Außenwand']['einheit']}")
    pruefe(el["Außenwand"]["kg"] == "331", f"Außenwand KG 331 (ist {el['Außenwand']['kg']})")
    pruefe(abs(el["Decke"]["menge"] - 5.0) < 0.01 and el["Decke"]["mengenquelle"].startswith("Geometrie"),
           f"Deckenvolumen aus Geometrie {el['Decke']['menge']} m³")
    pruefe({(g["name"], g["hoehe"]) for g in a["geschosse"]} == {("EG", 0.0), ("OG", 3.0)},
           f"Geschosshöhen in m: {[(g['name'], g['hoehe']) for g in a['geschosse']]}")
    st = el.get("Stütze ohne Geschoss", {})
    pruefe(st.get("geschoss") == "OG" and st.get("geschossquelle") == "Höhenlage",
           f"Stütze ohne Geschoss → {st.get('geschoss')} ({st.get('geschossquelle')})")
    pruefe("Tisch" not in el and a["modellpruefung"]["nicht_eingeplant"], "Möblierung nicht eingeplant")
    pruefe(a["modellpruefung"]["einheiten"]["laenge"] == "mm", "Einheit mm erkannt")

    print("== IFC2X3")
    a = analysieren(modell_ifc2x3(), geometrie=False)
    el = {e["name"]: e for e in a["elemente"]}
    w = el["Basic Wall:Interior - Partition (92mm Stud):1"]
    pruefe(w["klasse"] == "IfcWall" and w.get("ifc_klasse") == "IfcWallStandardCase",
           "IfcWallStandardCase → IfcWall")
    pruefe(w["gewerk"] == "Trockenbau" and w["kg"] == "342", f"Ständerwand → {w['gewerk']} {w['kg']}")
    # from the geometry: both faces / 2, the end faces count half too (here +0.32 m²)
    pruefe(abs(w["menge"] - 10.8) < 0.5, f"Wandfläche aus Geometrie ≈ 10,8 m² ({w['menge']})")
    r = el["Pipe Types:Standard:1"]
    pruefe(r["klasse"] == "IfcPipeSegment" and r["gewerk"] == "Heizung/Sanitär Rohinstallation",
           f"IfcFlowSegment + IfcPipeSegmentType → {r['klasse']}, {r['gewerk']}")
    pruefe(r["einheit"] == "m" and abs(r["menge"] - 6.0) < 0.1, f"Rohrlänge {r['menge']} {r['einheit']}")
    cw = el.get("Curtain Wall:1", {})
    pruefe(cw.get("teile") == 2 and cw.get("kg") == "337" and not any(n.startswith("Panel") for n in el),
           "Pfosten-Riegel-Fassade mit 2 Teilen als ein Bauteil (KG 337)")
    if FEHLER:
        print(f"{len(FEHLER)} FEHLER")
        sys.exit(1)
    print("OK")


main()
