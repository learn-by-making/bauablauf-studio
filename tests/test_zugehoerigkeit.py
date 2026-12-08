"""Checks bauablauf/zugehoerigkeit.py on small models built in memory: which storey, building,
assembly and construction section an element belongs to, and that the room list, the analysis
and the module give the same answer.

    blender -b --python tests/test_zugehoerigkeit.py

Prints OK or the failed checks (exit code 1).
"""

import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

import ifcopenshell  # noqa: E402
import ifcopenshell.api.aggregate  # noqa: E402
import ifcopenshell.api.context  # noqa: E402
import ifcopenshell.api.feature  # noqa: E402
import ifcopenshell.api.nest  # noqa: E402
import ifcopenshell.api.geometry  # noqa: E402
import ifcopenshell.api.project  # noqa: E402
import ifcopenshell.api.pset  # noqa: E402
import ifcopenshell.api.root  # noqa: E402
import ifcopenshell.api.spatial  # noqa: E402
import ifcopenshell.api.unit  # noqa: E402

from bauablauf.modell import matrix  # noqa: E402
from bauablauf.raumbuch import tuerliste_csv  # noqa: E402
from bauablauf.terminplan import aus_plan  # noqa: E402
from bauablauf.zugehoerigkeit import Zugehoerigkeit  # noqa: E402
from pruefen import pruefen  # noqa: E402

FEHLER = []


def pruefe(bedingung, text):
    print(("  ok    " if bedingung else "  FEHLER ") + text)
    if not bedingung:
        FEHLER.append(text)


def geruest(einheit_mm=False):
    f = ifcopenshell.api.project.create_file(version="IFC4")
    project = ifcopenshell.api.root.create_entity(f, ifc_class="IfcProject", name="Test")
    if einheit_mm:
        mm = ifcopenshell.api.unit.add_si_unit(f, unit_type="LENGTHUNIT", prefix="MILLI")
        ifcopenshell.api.unit.assign_unit(f, units=[mm])
    else:
        ifcopenshell.api.unit.assign_unit(f, length={"is_metric": True, "raw": "METERS"})
    model = ifcopenshell.api.context.add_context(f, context_type="Model")
    body = ifcopenshell.api.context.add_context(f, context_type="Model", context_identifier="Body",
                                                target_view="MODEL_VIEW", parent=model)
    site = ifcopenshell.api.root.create_entity(f, ifc_class="IfcSite", name="Grundstück")
    ifcopenshell.api.aggregate.assign_object(f, products=[site], relating_object=project)
    return f, body, site


def gebaeude(f, site, name):
    gb = ifcopenshell.api.root.create_entity(f, ifc_class="IfcBuilding", name=name)
    ifcopenshell.api.aggregate.assign_object(f, products=[gb], relating_object=site)
    ifcopenshell.api.geometry.edit_object_placement(f, product=gb)
    return gb


def geschoss(f, gb, name, z, faktor=1.0):
    """A storey at height z (metres); Elevation in the file's unit."""
    s = ifcopenshell.api.root.create_entity(f, ifc_class="IfcBuildingStorey", name=name)
    ifcopenshell.api.aggregate.assign_object(f, products=[s], relating_object=gb)
    ifcopenshell.api.geometry.edit_object_placement(f, product=s, matrix=matrix(0, 0, z), is_si=True)
    s.Elevation = z / faktor
    return s


def bauteil(f, cls, name, z, behaelter=None):
    e = ifcopenshell.api.root.create_entity(f, ifc_class=cls, name=name)
    ifcopenshell.api.geometry.edit_object_placement(f, product=e, matrix=matrix(0, 0, z), is_si=True)
    if behaelter is not None:
        ifcopenshell.api.spatial.assign_container(f, products=[e], relating_structure=behaelter)
    return e


def modell_raum():
    """A door contained in a room (IfcSpace), the room part of the storey OG."""
    f, body, site = geruest()
    gb = gebaeude(f, site, "Haus")
    geschoss(f, gb, "EG", 0.0)
    og = geschoss(f, gb, "OG", 3.0)
    raum = ifcopenshell.api.root.create_entity(f, ifc_class="IfcSpace", name="1.01")
    ifcopenshell.api.aggregate.assign_object(f, products=[raum], relating_object=og)
    tuer = bauteil(f, "IfcDoor", "T1", 3.0, raum)
    return f, tuer


def modell_mm():
    """Millimetres; the storey DG has its height only in Elevation (placement at 0)."""
    f, body, site = geruest(einheit_mm=True)
    gb = gebaeude(f, site, "Haus")
    og = geschoss(f, gb, "OG", 3.0, faktor=0.001)
    dg = geschoss(f, gb, "DG", 0.0, faktor=0.001)
    dg.Elevation = 6000.0
    return f, bauteil(f, "IfcWall", "W OG", 3.0, og), bauteil(f, "IfcWall", "W DG", 6.0, dg)


def modell_ohne_geschoss():
    """Haus with EG (0 m) and OG (3 m); elements in the building, not in a storey.
    Schuppen without storeys."""
    f, body, site = geruest()
    haus = gebaeude(f, site, "Haus")
    geschoss(f, haus, "EG", 0.0)
    geschoss(f, haus, "OG", 3.0)
    schuppen = gebaeude(f, site, "Schuppen")
    return f, {
        "oben": bauteil(f, "IfcColumn", "Stütze oben", 2.8, haus),  # within 0.3 m below OG: OG
        "mitte": bauteil(f, "IfcColumn", "Stütze Mitte", 2.0, haus),
        "tief": bauteil(f, "IfcColumn", "Stütze tief", -1.0, haus),  # below every storey: the lowest
        "schuppen": bauteil(f, "IfcColumn", "Stütze Schuppen", 0.5, schuppen),
        "draussen": bauteil(f, "IfcColumn", "Stütze ohne Gebäude", 0.5, site),
    }


def modell_namen():
    """Haus: two storeys named EG, one storey without a name. Nebenhaus: EG too.
    Altbau: every storey at 0 (a broken export), the elements tell the heights."""
    f, body, site = geruest()
    haus = gebaeude(f, site, "Haus")
    eg = geschoss(f, haus, "EG", 0.0)
    eg2 = geschoss(f, haus, "EG", 3.0)
    leer = geschoss(f, haus, "", 6.0)
    neben = gebaeude(f, site, "Nebenhaus")
    eg_n = geschoss(f, neben, "EG", 0.0)
    alt = gebaeude(f, site, "Altbau")
    a, b = geschoss(f, alt, "A", 0.0), geschoss(f, alt, "B", 0.0)
    w = {n: bauteil(f, "IfcWall", n, z, s_) for n, z, s_ in (
        ("eg", 0.0, eg), ("eg2", 3.0, eg2), ("leer", 6.0, leer), ("neben", 0.0, eg_n),
        ("a", 0.0, a), ("b1", 2.9, b), ("b2", 3.1, b), ("b3", 3.0, b))}
    return f, w


def modell_baugruppen():
    """In OG: a curtain wall with two plates (aggregation), an element assembly with a member
    that nests a plate, a wall with an opening and a door filling it. Only the wholes and the
    wall are contained in the storey."""
    f, body, site = geruest()
    haus = gebaeude(f, site, "Haus")
    geschoss(f, haus, "EG", 0.0)
    og = geschoss(f, haus, "OG", 3.0)
    cw = bauteil(f, "IfcCurtainWall", "Fassade", 3.0, og)
    platten = [bauteil(f, "IfcPlate", f"Platte {i}", 3.0) for i in range(2)]
    ifcopenshell.api.aggregate.assign_object(f, products=platten, relating_object=cw)
    gruppe = bauteil(f, "IfcElementAssembly", "Fachwerk", 3.0, og)
    stab = bauteil(f, "IfcMember", "Stab", 3.0)
    ifcopenshell.api.aggregate.assign_object(f, products=[stab], relating_object=gruppe)
    blech = bauteil(f, "IfcPlate", "Knotenblech", 3.0)
    ifcopenshell.api.nest.assign_object(f, related_objects=[blech], relating_object=stab)
    wand = bauteil(f, "IfcWall", "Wand", 3.0, og)
    oeffnung = bauteil(f, "IfcOpeningElement", "Öffnung", 3.0)
    ifcopenshell.api.feature.add_feature(f, feature=oeffnung, element=wand)
    tuer = bauteil(f, "IfcDoor", "Tür", 3.0)
    ifcopenshell.api.feature.add_filling(f, opening=oeffnung, element=tuer)
    return f, {"cw": cw, "platte": platten[0], "gruppe": gruppe, "stab": stab, "blech": blech,
               "wand": wand, "tuer": tuer, "platten": platten}


def vorgang(i, abschnitt, elemente, anteile=None):
    return {"id": i, "abschnitt": abschnitt, "name": f"Vorgang {i}", "gruppe": "Rohbau", "gewerk": "Rohbau",
            "elemente": [e.GlobalId for e in elemente], "vor": [], "start": "2027-03-01", "ende": "2027-03-05",
            "dauer": 5, "anteile": anteile or {}}


def modell_geplant():
    """Haus BA1 and BA2 from a plan: a wall in BA1, a stair whose whole is in BA2 (the flight has
    no task of its own), a slab split between BA1 and BA2. A second model has only the demo Pset."""
    f, body, site = geruest()
    haus = gebaeude(f, site, "Haus")
    eg = geschoss(f, haus, "EG", 0.0)
    wand = bauteil(f, "IfcWall", "Wand", 0.0, eg)
    treppe = bauteil(f, "IfcStair", "Treppe", 0.0, eg)
    lauf = bauteil(f, "IfcStairFlight", "Lauf", 0.0)
    ifcopenshell.api.aggregate.assign_object(f, products=[lauf], relating_object=treppe)
    decke = bauteil(f, "IfcSlab", "Decke", 3.0, eg)
    frei = bauteil(f, "IfcWall", "Wand ohne Vorgang", 0.0, eg)
    aus_plan(f, {"projekt": "Test", "start": "2027-03-01", "ende": "2027-03-12", "vorgaenge": [
        vorgang("V1", "Haus BA1", [wand]),
        vorgang("V2", "Haus BA1", [decke], {decke.GlobalId: {"bereich": [0, 0, 5, 10]}}),
        vorgang("V3", "Haus BA2", [treppe]),
        vorgang("V4", "Haus BA2", [decke], {decke.GlobalId: {"bereich": [5, 0, 10, 10]}}),
    ]})
    g, _, site2 = geruest()
    demo = bauteil(g, "IfcWall", "Demo-Wand", 0.0, gebaeude(g, site2, "Demo"))
    ps = ifcopenshell.api.pset.add_pset(g, product=demo, name="LVS_Bauteil")
    ifcopenshell.api.pset.edit_pset(g, pset=ps, properties={"Bauabschnitt": "BA3"})
    return f, {"wand": wand, "treppe": treppe, "lauf": lauf, "decke": decke, "frei": frei}, g, demo


def modell_zwei_haeuser():
    """Two buildings with a BA1 each, from a plan."""
    f, body, site = geruest()
    haus = bauteil(f, "IfcWall", "Wand Haus", 0.0, geschoss(f, gebaeude(f, site, "Haus"), "EG", 0.0))
    hof = bauteil(f, "IfcWall", "Wand Hof", 0.0, geschoss(f, gebaeude(f, site, "Hof"), "EG", 0.0))
    aus_plan(f, {"projekt": "Test", "start": "2027-03-01", "ende": "2027-03-12", "vorgaenge": [
        vorgang("V1", "Haus BA1", [haus]), vorgang("V2", "Hof BA1", [hof])]})
    return f


def fehler(aufruf) -> str | None:
    """The message of the ValueError aufruf raises, or None."""
    try:
        aufruf()
    except ValueError as err:
        return str(err)
    return None


def bericht(f) -> list[str]:
    with tempfile.TemporaryDirectory() as d:
        pfad = Path(d) / "modell.ifc"
        f.write(str(pfad))
        return pruefen(pfad)


def main():
    print("== Bauteil in einem Raum")
    f, tuer = modell_raum()
    g = Zugehoerigkeit(f).geschoss_von(tuer)
    pruefe(g.name == "OG" and g.quelle == "ifc", f"Tür im Raum gehört zum Geschoss OG (ist {g.name}, {g.quelle})")
    pruefe(abs(g.hoehe_m - 3.0) < 1e-6, f"Höhe des Geschosses 3,0 m (ist {g.hoehe_m})")
    zeile = tuerliste_csv(f).splitlines()[1].split(";")
    pruefe(zeile[3] == "OG", f"Türliste nennt dasselbe Geschoss (ist {zeile[3]!r})")

    print("== Millimeter")
    f, w_og, w_dg = modell_mm()
    z = Zugehoerigkeit(f)
    g_og, g_dg = z.geschoss_von(w_og), z.geschoss_von(w_dg)
    pruefe(abs(g_og.hoehe_m - 3.0) < 1e-6, f"OG auf 3,0 m aus der Platzierung in mm (ist {g_og.hoehe_m})")
    pruefe(abs(g_dg.hoehe_m - 6.0) < 1e-6, f"DG auf 6,0 m aus Elevation 6000 mm (ist {g_dg.hoehe_m})")
    pruefe(g_og.gebaeude == "Haus", f"Gebäude Haus (ist {g_og.gebaeude!r})")

    print("== Ohne Geschoss: nach der Höhenlage")
    f, e = modell_ohne_geschoss()
    z = Zugehoerigkeit(f)
    for k, name, quelle in (("oben", "OG", "hoehe"), ("mitte", "EG", "hoehe"), ("tief", "EG", "hoehe"),
                            ("schuppen", "ohne Geschoss", "keins")):
        g = z.geschoss_von(e[k])
        pruefe((g.name, g.quelle) == (name, quelle), f"{e[k].Name}: {name}, {quelle} (ist {g.name}, {g.quelle})")
    g = z.geschoss_von(e["schuppen"])
    pruefe(g.storey is None and g.gebaeude == "Schuppen" and abs(g.hoehe_m - 0.5) < 1e-6,
           f"künstliches Geschoss im Schuppen auf 0,5 m (ist {g.gebaeude}, {g.hoehe_m})")
    pruefe(z.gebaeude_von(e["mitte"]).name == "Haus", "Stütze im Haus gehört zum Haus")
    gb = z.gebaeude_von(e["draussen"])
    pruefe(gb.name == "Gebäude" and gb.building is None, f"ohne Gebäude: „Gebäude“ (ist {gb.name})")
    zeilen = bericht(f)
    kopf = next(zeile for zeile in zeilen if zeile.startswith("| Klasse |"))
    stuetzen = next(zeile for zeile in zeilen if zeile.startswith("| IfcColumn |"))
    pruefe(kopf.startswith("| Klasse | EG | OG |") and "| Schuppen/ohne Geschoss |" in kopf
           and stuetzen.startswith("| IfcColumn | 2 | 1 |"),
           f"Prüfbericht: Stützen nach der Höhenlage im Haus ({kopf} / {stuetzen})")
    pruefe(any(zeile.startswith("- ohne Geschoss: 5") for zeile in zeilen),
           "Prüfbericht: ohne Geschoss im Modell bleibt ein Befund (5)")
    g = Zugehoerigkeit(f, unterkante={e["mitte"].id(): 3.5}).geschoss_von(e["mitte"])
    pruefe(g.name == "OG", f"mitgegebene Unterkante 3,5 m entscheidet: OG (ist {g.name})")

    print("== Eindeutige Namen, Höhen aus den Bauteilen")
    f, w = modell_namen()
    z = Zugehoerigkeit(f)
    for k, name, gb in (("eg", "EG", "Haus"), ("eg2", "EG (2)", "Haus"), ("leer", "Geschoss +6.00", "Haus"),
                        ("neben", "EG", "Nebenhaus")):
        g = z.geschoss_von(w[k])
        pruefe((g.name, g.gebaeude) == (name, gb), f"{k}: {gb} {name} (ist {g.gebaeude} {g.name})")
    g = z.geschoss_von(w["b1"])
    pruefe(abs(g.hoehe_m - 3.0) < 1e-6 and g.hoehe_aus_bauteilen, f"Altbau B: 3,0 m aus den Wänden (ist {g.hoehe_m})")
    pruefe(abs(z.geschoss_von(w["a"]).hoehe_m) < 1e-6, "Altbau A bleibt auf 0 m")
    pruefe([(g.gebaeude, g.name) for g in z.geschosse()] == [
        ("Altbau", "A"), ("Altbau", "B"), ("Haus", "EG"), ("Haus", "EG (2)"), ("Haus", "Geschoss +6.00"),
        ("Nebenhaus", "EG")], "alle Geschosse nach Gebäude und Höhe")
    pruefe([z.kennung(z.geschoss_von(w[k])) for k in ("eg", "eg2", "neben", "a")]
           == ["Haus/EG", "EG (2)", "Nebenhaus/EG", "A"], "Kennung: mit Gebäude, wo der Name nicht eindeutig ist")
    kopf = next(zeile for zeile in bericht(f) if zeile.startswith("| Klasse |"))
    pruefe("| Haus/EG | EG (2) |" in kopf and "| Nebenhaus/EG |" in kopf,
           f"Prüfbericht: Spalten je Geschoss mit Kennung (ist {kopf})")
    g = Zugehoerigkeit(f, unterkante={w["b1"].id(): 2.9}).geschoss_von(w["b1"])
    pruefe(abs(g.hoehe_m - 2.9) < 1e-6, f"mit Unterkanten zählen nur die mitgegebenen Bauteile (ist {g.hoehe_m})")

    print("== Baugruppen")
    f, e = modell_baugruppen()
    z = Zugehoerigkeit(f)
    for k in ("platte", "stab", "blech", "tuer"):
        g = z.geschoss_von(e[k])
        pruefe((g.name, g.quelle) == ("OG", "ifc"), f"{e[k].Name}: über das Ganze im OG (ist {g.name}, {g.quelle})")
    pruefe(z.baugruppe_von(e["platte"]) == e["cw"], "Platte gehört zur Fassade")
    pruefe(z.baugruppe_von(e["blech"]) == e["gruppe"], "Knotenblech (verschachtelt im Stab) gehört zum Fachwerk")
    pruefe(z.kette_von(e["blech"]) == [e["blech"], e["stab"], e["gruppe"]], "Kette: Knotenblech, Stab, Fachwerk")
    pruefe(z.kette_von(e["wand"]) == [e["wand"]], "Kette der Wand: nur die Wand")
    pruefe(z.baugruppe_von(e["cw"]) is None, "die Fassade ist selbst kein Teil")
    pruefe(z.baugruppe_von(e["tuer"]) is None, "eine Tür in einer Öffnung ist kein Teil der Wand")
    pruefe({x.Name for x in z.teile_von(e["gruppe"])} == {"Stab", "Knotenblech"}, "Teile des Fachwerks: Stab und Knotenblech")
    pruefe({x.Name for x in z.teile_von(e["cw"])} == {"Platte 0", "Platte 1"}, "Teile der Fassade")
    pruefe(z.teile_von(e["wand"]) == [], "die Wand hat keine Teile (die Öffnung zählt nicht)")

    print("== Bauabschnitte")
    f, e, g, demo = modell_geplant()
    z = Zugehoerigkeit(f)
    namen = lambda x: [a.name for a in z.abschnitte_von(x)]  # noqa: E731
    pruefe(namen(e["wand"]) == ["Haus BA1"], f"Wand in Haus BA1 (ist {namen(e['wand'])})")
    pruefe(namen(e["lauf"]) == ["Haus BA2"], f"Treppenlauf mit dem Vorgang der Treppe in Haus BA2 (ist {namen(e['lauf'])})")
    pruefe(sorted(namen(e["decke"])) == ["Haus BA1", "Haus BA2"], f"Decke in beiden Abschnitten (ist {namen(e['decke'])})")
    bereiche = {a.name: a.bereich for a in z.abschnitte_von(e["decke"])}
    pruefe(bereiche.get("Haus BA2") == (5.0, 0.0, 10.0, 10.0), f"Anteil der Decke in BA2 (ist {bereiche.get('Haus BA2')})")
    pruefe(z.abschnitte_von(e["wand"])[0].bereich is None, "die Wand liegt ganz in BA1")
    pruefe(namen(e["frei"]) == [], "ohne Vorgang: kein Abschnitt")
    pruefe([a.name for a in Zugehoerigkeit(g).abschnitte_von(demo)] == ["BA3"], "ohne Plan: aus LVS_Bauteil.Bauabschnitt")
    pruefe(Zugehoerigkeit(g).abschnitte_von(demo)[0].bereich is None, "Demo-Pset: ganzes Bauteil")

    print("== Fokus auf einen Bauabschnitt")
    pruefe(z.abschnitte() == ["Haus BA1", "Haus BA2"], f"alle Abschnitte des Modells (ist {z.abschnitte()})")
    pruefe(z.abschnitt_suchen("Haus BA2") == "Haus BA2", "voller Name")
    pruefe(z.abschnitt_suchen("BA2") == "Haus BA2", "kurzer Name, eindeutig")
    pruefe(Zugehoerigkeit(g).abschnitt_suchen("BA3") == "BA3", "Demo-Pset: Name wie im Pset")
    pruefe(fehler(lambda: z.abschnitt_suchen("BA9")) is not None and "Haus BA1" in fehler(lambda: z.abschnitt_suchen("BA9")),
           f"unbekannt: Fehler nennt die gültigen Namen (ist {fehler(lambda: z.abschnitt_suchen('BA9'))})")
    leer = Zugehoerigkeit(modell_raum()[0])
    pruefe(leer.abschnitte() == [], "Modell ohne Plan und Pset: keine Abschnitte")
    pruefe("keine Bauabschnitte" in (fehler(lambda: leer.abschnitt_suchen("BA1")) or ""),
           f"ohne Abschnitte: klare Meldung (ist {fehler(lambda: leer.abschnitt_suchen('BA1'))})")
    zwei = Zugehoerigkeit(modell_zwei_haeuser())
    pruefe(zwei.abschnitt_suchen("Hof BA1") == "Hof BA1", "zwei Häuser: voller Name")
    pruefe("mehrdeutig" in (fehler(lambda: zwei.abschnitt_suchen("BA1")) or ""),
           f"zwei Häuser: kurzer Name ist mehrdeutig (ist {fehler(lambda: zwei.abschnitt_suchen('BA1'))})")

    print("OK" if not FEHLER else f"{len(FEHLER)} FEHLER")
    sys.exit(1 if FEHLER else 0)


if __name__ == "__main__":
    main()
