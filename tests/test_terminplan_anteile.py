"""Checks bauablauf.terminplan.aus_plan with a split slab: an element with shares in two tasks
(task field `anteile`, bauablauf-plan/1) becomes an output of both tasks, and each task carries
LVS_Vorgang.Anteile with the share's plan bounds in IFC coordinates (local + `ursprung`).
A task without split elements has no such property.

    pwsh -NoProfile -File scripts\\blender-einzeln.ps1 --python tests\\test_terminplan_anteile.py

Prints OK or the failed checks (exit code 1).
"""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import ifcopenshell  # noqa: E402
import ifcopenshell.api.root  # noqa: E402
import ifcopenshell.api.unit  # noqa: E402
import ifcopenshell.util.element  # noqa: E402
import ifcopenshell.util.sequence  # noqa: E402

from bauablauf.terminplan import anteile_lesen, aus_plan  # noqa: E402

FEHLER = []


def pruefe(bedingung, text):
    print(("  ok    " if bedingung else "  FEHLER ") + text)
    if not bedingung:
        FEHLER.append(text)


f = ifcopenshell.file(schema="IFC4")
ifcopenshell.api.root.create_entity(f, ifc_class="IfcProject", name="Probe")
ifcopenshell.api.unit.assign_unit(f)
decke = ifcopenshell.api.root.create_entity(f, ifc_class="IfcSlab", name="Decke über UG")
wand = ifcopenshell.api.root.create_entity(f, ifc_class="IfcWall", name="Wand")
g = decke.GlobalId


def vorgang(id_, abschnitt, start, ende, elemente, anteile=None):
    return {"id": id_, "name": f"Rohbau Decken UG {abschnitt}", "gewerk": "Rohbau Decken", "gruppe": "Rohbau",
            "abschnitt": abschnitt, "start": start, "ende": ende, "dauer": 5, "vor": [], "elemente": elemente,
            **({"anteile": anteile} if anteile else {})}


plan = {"format": "bauablauf-plan/1", "projekt": "Probe", "start": "2027-03-01", "ende": "2027-03-19",
        "ursprung": [1000.0, 2000.0, 0.0],
        "vorgaenge": [
            vorgang("V001", "BA1", "2027-03-01", "2027-03-05", [g, wand.GlobalId],
                    {g: {"anteil": 0.4, "bereich": [0.0, 0.0, 8.0, 12.0]}}),
            vorgang("V002", "BA2", "2027-03-08", "2027-03-12", [g], {g: {"anteil": 0.6, "bereich": [8.0, 0.0, 20.0, 12.0]}}),
            vorgang("V003", "BA2", "2027-03-15", "2027-03-19", [wand.GlobalId]),
        ]}
aus_plan(f, plan)
tasks = {t.Identification: t for t in f.by_type("IfcTask")}
baut = [i for i, t in tasks.items() if decke in ifcopenshell.util.sequence.get_task_outputs(t)]
pruefe(sorted(baut) == ["V001", "V002"], f"die geteilte Decke ist Ergebnis von V001 und V002 ({baut})")
a1 = anteile_lesen(ifcopenshell.util.element.get_pset(tasks["V001"], "LVS_Vorgang", "Anteile"))
a2 = anteile_lesen(ifcopenshell.util.element.get_pset(tasks["V002"], "LVS_Vorgang", "Anteile"))
pruefe(a1 == {g: (1000.0, 2000.0, 1008.0, 2012.0)}, f"V001: Anteil in IFC-Koordinaten ({a1})")
pruefe(a2 == {g: (1008.0, 2000.0, 1020.0, 2012.0)}, f"V002: Anteil in IFC-Koordinaten ({a2})")
pruefe(ifcopenshell.util.element.get_pset(tasks["V003"], "LVS_Vorgang") is None, "V003 (nichts geteilt) ohne LVS_Vorgang")
pruefe(wand in ifcopenshell.util.sequence.get_task_outputs(tasks["V001"]), "die Wand bleibt Ergebnis von V001")

if FEHLER:
    print(f"{len(FEHLER)} FEHLER")
    sys.exit(1)
print("OK")
