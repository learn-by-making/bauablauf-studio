"""Checks bauablauf/filmplan.py on small models built in memory: when an element appears in the
film, which piece the film shows and its colour while in construction (--farbe=gewerk). Boxes (Masse) are given by hand, as Blender would measure
them; time runs at 30 frames per week from Monday 1 March 2027.

    blender -b --python tests/test_filmplan.py

Prints OK or the failed checks (exit code 1).
"""

import sys
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import ifcopenshell  # noqa: E402
import ifcopenshell.api.aggregate  # noqa: E402
import ifcopenshell.api.context  # noqa: E402
import ifcopenshell.api.feature  # noqa: E402
import ifcopenshell.api.geometry  # noqa: E402
import ifcopenshell.api.nest  # noqa: E402
import ifcopenshell.api.project  # noqa: E402
import ifcopenshell.api.pset  # noqa: E402
import ifcopenshell.api.root  # noqa: E402
import ifcopenshell.api.spatial  # noqa: E402
import ifcopenshell.api.unit  # noqa: E402
import ifcopenshell.util.element  # noqa: E402

from bauablauf.filmplan import Filmplan, Masse  # noqa: E402
from bauablauf.modell import matrix  # noqa: E402
from bauablauf.terminplan import aus_plan  # noqa: E402
from bauablauf.zugehoerigkeit import Zugehoerigkeit  # noqa: E402

FEHLER = []
NULL = datetime(2027, 3, 1)


def pruefe(bedingung, text):
    print(("  ok    " if bedingung else "  FEHLER ") + text)
    if not bedingung:
        FEHLER.append(text)


def bild_von(dt: datetime) -> float:
    """30 frames per week from 1 March 2027, frame 1 at midnight."""
    return 1 + (dt - NULL) / timedelta(weeks=1) * 30


def bild(tag: str, uhr: str) -> float:
    return bild_von(datetime.fromisoformat(f"{tag}T{uhr}"))


def geruest():
    f = ifcopenshell.api.project.create_file(version="IFC4")
    project = ifcopenshell.api.root.create_entity(f, ifc_class="IfcProject", name="Test")
    ifcopenshell.api.unit.assign_unit(f, length={"is_metric": True, "raw": "METERS"})
    ifcopenshell.api.context.add_context(f, context_type="Model")
    site = ifcopenshell.api.root.create_entity(f, ifc_class="IfcSite", name="Grundstück")
    ifcopenshell.api.aggregate.assign_object(f, products=[site], relating_object=project)
    haus = ifcopenshell.api.root.create_entity(f, ifc_class="IfcBuilding", name="Haus")
    ifcopenshell.api.aggregate.assign_object(f, products=[haus], relating_object=site)
    ifcopenshell.api.geometry.edit_object_placement(f, product=haus)
    return f, haus


def geschoss(f, haus, name, z):
    s = ifcopenshell.api.root.create_entity(f, ifc_class="IfcBuildingStorey", name=name)
    ifcopenshell.api.aggregate.assign_object(f, products=[s], relating_object=haus)
    ifcopenshell.api.geometry.edit_object_placement(f, product=s, matrix=matrix(0, 0, z), is_si=True)
    s.Elevation = z
    return s


def bauteil(f, cls, name, z, behaelter=None, typ=None):
    e = ifcopenshell.api.root.create_entity(f, ifc_class=cls, name=name, predefined_type=typ)
    ifcopenshell.api.geometry.edit_object_placement(f, product=e, matrix=matrix(0, 0, z), is_si=True)
    if behaelter is not None:
        ifcopenshell.api.spatial.assign_container(f, products=[e], relating_structure=behaelter)
    return e


def vorgang(i, start, ende, elemente, abschnitt="Haus BA1", anteile=None, gewerk="Rohbau"):
    return {"id": i, "abschnitt": abschnitt, "name": f"Vorgang {i}", "gruppe": "Rohbau", "gewerk": gewerk,
            "elemente": [e.GlobalId for e in elemente], "vor": [], "start": start, "ende": ende,
            "dauer": 5, "anteile": anteile or {}}


def planen(f, vorgaenge, farben=None):
    aus_plan(f, {"projekt": "Test", "start": "2027-03-01", "ende": "2027-04-30", "vorgaenge": vorgaenge,
                 **({"farben": farben} if farben else {})})


def filmplan(f, versatz_z=0.0):
    return Filmplan(f, Zugehoerigkeit(f), bild_von, versatz_z)


# --- Beginn -------------------------------------------------------------------------------
def modell_beginn():
    """EG with tasks, OG without any. A curtain wall (with a plate, and a member nesting a
    bracket) built by two tasks; a kitchenette without a task in each storey; a room and an
    opening without tasks."""
    f, haus = geruest()
    eg = geschoss(f, haus, "EG", 0.0)
    og = geschoss(f, haus, "OG", 3.0)
    wand = bauteil(f, "IfcWall", "Wand", 0.0, eg)
    cw = bauteil(f, "IfcCurtainWall", "Fassade", 0.0, eg)
    platte = bauteil(f, "IfcPlate", "Platte", 0.0)
    stab = bauteil(f, "IfcMember", "Pfosten", 0.0)
    ifcopenshell.api.aggregate.assign_object(f, products=[platte, stab], relating_object=cw)
    halter = bauteil(f, "IfcDiscreteAccessory", "Halter", 0.0)
    ifcopenshell.api.nest.assign_object(f, related_objects=[halter], relating_object=stab)
    kueche_eg = bauteil(f, "IfcFurniture", "Teeküche EG", 0.0, eg)
    kueche_og = bauteil(f, "IfcFurniture", "Teeküche OG", 3.0, og)
    raum = bauteil(f, "IfcSpace", "Raum", 0.0)
    ifcopenshell.api.aggregate.assign_object(f, products=[raum], relating_object=eg)
    oeffnung = bauteil(f, "IfcOpeningElement", "Öffnung", 0.0)
    ifcopenshell.api.feature.add_feature(f, feature=oeffnung, element=wand)
    planen(f, [vorgang("V1", "2027-03-01", "2027-03-05", [wand]),
               vorgang("V2", "2027-03-15", "2027-03-19", [cw]),
               vorgang("V3", "2027-03-08", "2027-03-12", [cw]),
               vorgang("V4", "2027-03-22", "2027-03-26", [wand])])
    return f, {"wand": wand, "cw": cw, "platte": platte, "stab": stab, "halter": halter,
               "kueche_eg": kueche_eg, "kueche_og": kueche_og, "raum": raum, "oeffnung": oeffnung}


def test_beginn():
    print("== Beginn: Teile, ohne Vorgang")
    f, e = modell_beginn()
    beginn = filmplan(f).beginn()
    erster_cw = bild("2027-03-08", "07:00:00")
    for name in ("platte", "stab", "halter"):
        b = beginn.get(e[name].id())
        pruefe(b is not None and abs(b.bild - erster_cw) < 1e-9 and b.wegen == "baugruppe",
               f"{name}: erscheint mit dem ersten Vorgang der Fassade, Bild {erster_cw:.2f} (ist {b})")
    ende_eg = bild("2027-03-26", "16:00:00")
    b = beginn.get(e["kueche_eg"].id())
    pruefe(b is not None and abs(b.bild - ende_eg) < 1e-9 and b.wegen == "geschoss",
           f"Teeküche EG ohne Vorgang: erscheint am Ende des EG, Bild {ende_eg:.2f} (ist {b})")
    pruefe(e["kueche_og"].id() not in beginn, "Teeküche OG: Geschoss ohne Vorgang, bleibt wie bei Bonsai")
    for name in ("wand", "cw"):
        pruefe(e[name].id() not in beginn, f"{name}: hat einen eigenen Vorgang, Bonsai zeigt es")
    for name in ("raum", "oeffnung"):
        pruefe(e[name].id() not in beginn, f"{name}: IfcSpace/IfcOpeningElement ausgenommen")


# --- Stücke -------------------------------------------------------------------------------
def modell_stuecke():
    """A slab split between BA1 and BA2, a footing with one share only (in BA1), and a beam
    with a share in a task that has no time."""
    f, haus = geruest()
    eg = geschoss(f, haus, "EG", 0.0)
    decke = bauteil(f, "IfcSlab", "Decke", 3.0, eg)
    fundament = bauteil(f, "IfcFooting", "Fundament", -1.0, eg)
    balken = bauteil(f, "IfcBeam", "Balken", 2.5, eg)
    planen(f, [
        vorgang("V1", "2027-03-01", "2027-03-05", [decke, fundament, balken], "Haus BA1",
                {decke.GlobalId: {"bereich": [0, 0, 5, 10]}, fundament.GlobalId: {"bereich": [0, 0, 5, 10]},
                 balken.GlobalId: {"bereich": [0, 0, 5, 10]}}),
        vorgang("V2", "2027-03-08", "2027-03-12", [decke], "Haus BA2", {decke.GlobalId: {"bereich": [5, 0, 10, 10]}}),
        vorgang("V3", "2027-03-15", "2027-03-19", [balken], "Haus BA2", {balken.GlobalId: {"bereich": [5, 0, 10, 10]}}),
    ])
    ohne_zeit = next(t for t in f.by_type("IfcTask") if t.Identification == "V3")
    ohne_zeit.TaskTime = None
    return f, {"decke": decke, "fundament": fundament, "balken": balken}


def test_stuecke():
    print("== Stücke: geteilte Bauteile")
    f, e = modell_stuecke()
    stuecke = filmplan(f).stuecke()
    decke = [s for s in stuecke if s.element == e["decke"]]
    pruefe(len(decke) == 2, f"die geteilte Decke wird zwei Stücke (ist {len(decke)})")
    if len(decke) == 2:
        a, b = sorted(decke, key=lambda s: s.anfang)
        pruefe(a.vorgang.Identification == "V1" and b.vorgang.Identification == "V2",
               f"je Stück sein Vorgang (ist {a.vorgang.Identification}, {b.vorgang.Identification})")
        pruefe(tuple(a.bereich) == (0, 0, 5, 10) and tuple(b.bereich) == (5, 0, 10, 10),
               f"je Stück sein Bereich (ist {a.bereich}, {b.bereich})")
        pruefe(abs(a.anfang - bild("2027-03-01", "07:00:00")) < 1e-9 and abs(a.ende - bild("2027-03-05", "16:00:00")) < 1e-9,
               f"Stück BA1: Anfang und Ende seines Vorgangs (ist {a.anfang:.2f}–{a.ende:.2f})")
        pruefe(abs(b.anfang - bild("2027-03-08", "07:00:00")) < 1e-9 and abs(b.ende - bild("2027-03-12", "16:00:00")) < 1e-9,
               f"Stück BA2: Anfang und Ende seines Vorgangs (ist {b.anfang:.2f}–{b.ende:.2f})")
    pruefe(not any(s.element == e["fundament"] for s in stuecke), "ein Bauteil mit nur einem Anteil wird nicht geteilt")
    pruefe(not any(s.element == e["balken"] for s in stuecke), "ein Vorgang ohne Zeit zählt nicht: der Balken bleibt ganz")


# --- Wachsen ------------------------------------------------------------------------------
def box(x=0.0, y=0.0, groesse=(1.0, 1.0, 1.0), z=0.0):
    """Masse of an object at (x, y, z) with a local box of `groesse`, not rotated."""
    return Masse((x, y, z), (x + groesse[0], y + groesse[1], z + groesse[2]), groesse, (x, y, z))


def modell_wachsen():
    """V1: three walls and two columns (columns placed east of the walls); V2: one wall alone;
    V3: one day, one wall; V4: a wall with a window, a wall with a door; V5: a duct (long in
    local y), a slab, a covering, a beam."""
    f, haus = geruest()
    eg = geschoss(f, haus, "EG", 0.0)
    w = {n: bauteil(f, "IfcWall", n, 0.0, eg) for n in ("W1", "W2", "W3", "allein", "kurz", "fenster", "tuer")}
    st = {n: bauteil(f, "IfcColumn", n, 0.0, eg) for n in ("S1", "S2")}
    for wand, fuellung in ((w["fenster"], "IfcWindow"), (w["tuer"], "IfcDoor")):
        oeffnung = bauteil(f, "IfcOpeningElement", "Öffnung", 0.0)
        ifcopenshell.api.feature.add_feature(f, feature=oeffnung, element=wand)
        ifcopenshell.api.feature.add_filling(f, opening=oeffnung, element=bauteil(f, fuellung, fuellung, 0.0))
    kanal = bauteil(f, "IfcDuctSegment", "Kanal", 2.8, eg)
    decke = bauteil(f, "IfcSlab", "Decke", 3.0, eg)
    belag = bauteil(f, "IfcCovering", "Belag", 0.0, eg)
    balken = bauteil(f, "IfcBeam", "Balken", 2.6, eg)
    planen(f, [vorgang("V1", "2027-03-01", "2027-03-12", [w["W3"], st["S1"], w["W1"], w["W2"], st["S2"]]),
               vorgang("V2", "2027-03-15", "2027-03-19", [w["allein"]]),
               vorgang("V3", "2027-03-22", "2027-03-22", [w["kurz"]]),
               vorgang("V4", "2027-03-23", "2027-03-26", [w["fenster"], w["tuer"]]),
               vorgang("V5", "2027-03-29", "2027-04-02", [kanal, decke, belag, balken])])
    m = {(w["W1"].id(), None): box(0.0, 0.04), (w["W2"].id(), None): box(0.04, 5.0),  # x 0.0 = 0.0 rounded: by y
         (w["W3"].id(), None): box(3.0), (st["S1"].id(), None): box(9.0), (st["S2"].id(), None): box(8.0),
         (w["allein"].id(), None): box(), (w["kurz"].id(), None): box(),
         (w["fenster"].id(), None): box(), (w["tuer"].id(), None): box(),
         (kanal.id(), None): box(groesse=(0.4, 6.0, 0.3)), (decke.id(), None): box(groesse=(8.0, 6.0, 0.25)),
         (belag.id(), None): box(groesse=(8.0, 6.0, 0.05)), (balken.id(), None): box(groesse=(6.0, 0.3, 0.5))}
    return f, {**w, **st, "kanal": kanal, "decke": decke, "belag": belag, "balken": balken}, m


def test_wachsen():
    print("== Wachsen: Reihenfolge, Staffelung, Achse")
    f, e, m = modell_wachsen()
    alle = ["IfcWall", "IfcColumn", "IfcDuctSegment", "IfcSlab", "IfcCovering", "IfcBeam"]
    wachsen = {key[0]: (achse, anfang, ende) for key, achse, anfang, ende in filmplan(f).wachsen(m, alle)}
    v1 = [n for n in ("S1", "S2", "W1", "W2", "W3")]
    reihe = sorted(v1, key=lambda n: wachsen[e[n].id()][1])
    pruefe(reihe == ["S2", "S1", "W1", "W2", "W3"], f"Stützen zuerst, dann nach x, dann y (ist {reihe})")
    s, c = bild("2027-03-01", "07:00:00"), bild("2027-03-12", "16:00:00")
    dauer = c - s
    ok = all(abs(wachsen[e[n].id()][1] - (s + 0.6 * dauer * i / 4)) < 1e-9
             and abs(wachsen[e[n].id()][2] - wachsen[e[n].id()][1] - 0.4 * dauer) < 1e-9 for i, n in enumerate(reihe))
    pruefe(ok, "Anfang i × 0,6 × Dauer / (n − 1), je 0,4 × Dauer")
    a = wachsen[e["allein"].id()]
    pruefe(abs(a[1] - bild("2027-03-15", "07:00:00")) < 1e-9 and abs(a[2] - bild("2027-03-19", "16:00:00")) < 1e-9,
           f"ein Bauteil allein wächst über die ganze Dauer (ist {a[1]:.2f}–{a[2]:.2f})")
    k = wachsen[e["kurz"].id()]
    pruefe(abs(k[2] - k[1] - 2) < 1e-9, f"ein Vorgang von einem Tag wächst über 2 Bilder (ist {k[2] - k[1]:.2f})")
    pruefe(e["fenster"].id() not in wachsen, "eine Wand mit Fenster wächst nicht")
    pruefe(e["tuer"].id() in wachsen, "eine Wand mit Tür wächst")
    achsen = {n: wachsen[e[n].id()][0] for n in ("kanal", "decke", "belag", "balken", "W1", "S1")}
    pruefe(achsen == {"kanal": 1, "decke": 0, "belag": 0, "balken": 2, "W1": 2, "S1": 2},
           f"Kanal längs (lokal y), Decke und Belag entlang x, sonst z (ist {achsen})")
    nur_waende = {key[0] for key, *_ in filmplan(f).wachsen(m, ["IfcWall"])}
    pruefe(e["S1"].id() not in nur_waende and e["W1"].id() in nur_waende and e["decke"].id() not in nur_waende,
           "nur die Klassen aus --wachsen wachsen")


def test_wachsen_stueck():
    print("== Wachsen: ein Stück wächst mit seinem Vorgang")
    f, e = modell_stuecke()
    v1, v2 = (next(t for t in f.by_type("IfcTask") if t.Identification == i) for i in ("V1", "V2"))
    m = {(e["decke"].id(), None): box(groesse=(10.0, 10.0, 0.25)),
         (e["decke"].id(), v1.id()): box(groesse=(5.0, 10.0, 0.25)),
         (e["decke"].id(), v2.id()): box(5.0, groesse=(5.0, 10.0, 0.25))}
    keys = {key: (anfang, ende) for key, _, anfang, ende in filmplan(f).wachsen(m, ["IfcSlab"])}
    pruefe(set(keys) == {(e["decke"].id(), v1.id()), (e["decke"].id(), v2.id())},
           f"die Stücke wachsen, nicht das ganze Bauteil (ist {sorted(keys, key=str)})")
    ohne_v2 = {k: x for k, x in m.items() if k != (e["decke"].id(), v2.id())}
    keys = {key for key, *_ in filmplan(f).wachsen(ohne_v2, ["IfcSlab"])}
    pruefe(keys == {(e["decke"].id(), v1.id()), (e["decke"].id(), None)},
           f"fehlt ein Stück (leer geschnitten), wächst mit seinem Vorgang das ganze Bauteil (ist {sorted(keys, key=str)})")


# --- Farbe im Bau (--farbe=gewerk) ---------------------------------------------------------
def linear(hex_):
    """the sRGB colour #rrggbb in Blender's linear RGB"""
    k = [int(hex_[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in k)


def gleich(a, b):
    return a is not None and b is not None and all(abs(x - y) < 1e-9 for x, y in zip(a, b))


def modell_farbe():
    """A wall (Gründung), a slab split between Rohbau Decken (BA1) and Estrich (BA2), a column of a
    trade the list does not know, a beam built by two tasks (Gründung, then Maler), a covering of a
    step split by Vergabeeinheit („Estrich (Los 3)“)."""
    f, haus = geruest()
    eg = geschoss(f, haus, "EG", 0.0)
    wand = bauteil(f, "IfcWall", "Wand", 0.0, eg)
    decke = bauteil(f, "IfcSlab", "Decke", 3.0, eg)
    stuetze = bauteil(f, "IfcColumn", "Stütze", 0.0, eg)
    balken = bauteil(f, "IfcBeam", "Balken", 2.5, eg)
    belag = bauteil(f, "IfcCovering", "Belag", 0.0, eg)
    planen(f, [
        vorgang("V1", "2027-03-01", "2027-03-05", [wand], gewerk="Gründung"),
        vorgang("V2", "2027-03-08", "2027-03-12", [decke], "Haus BA1", {decke.GlobalId: {"bereich": [0, 0, 5, 10]}}, gewerk="Rohbau Decken"),
        vorgang("V3", "2027-03-15", "2027-03-19", [decke], "Haus BA2", {decke.GlobalId: {"bereich": [5, 0, 10, 10]}}, gewerk="Estrich"),
        vorgang("V4", "2027-03-01", "2027-03-05", [stuetze], gewerk="Baustelle"),
        vorgang("V5", "2027-03-01", "2027-03-05", [balken], gewerk="Gründung"),
        vorgang("V6", "2027-03-22", "2027-03-26", [balken], gewerk="Maler"),
        vorgang("V7", "2027-03-22", "2027-03-26", [belag], gewerk="Estrich (Los 3)"),
    ])
    tasks = {t.Identification: t for t in f.by_type("IfcTask") if t.Identification and t.Identification.startswith("V")}
    return f, {"wand": wand, "decke": decke, "stuetze": stuetze, "balken": balken, "belag": belag}, tasks


def test_farbe():
    print("== Farbe im Bau: je Vorgang die Gewerkfarbe")
    from bauablauf.gewerke import FARBE
    f, e, v = modell_farbe()
    plan = filmplan(f)
    wand = plan.farbe_im_bau((e["wand"].id(), None))
    pruefe(gleich(wand, linear(FARBE["Gründung"])), f"Gründung: ihre Gewerkfarbe, linear (ist {wand})")
    a = plan.farbe_im_bau((e["decke"].id(), v["V2"].id()))
    b = plan.farbe_im_bau((e["decke"].id(), v["V3"].id()))
    pruefe(gleich(a, linear(FARBE["Rohbau Decken"])) and gleich(b, linear(FARBE["Estrich"])) and a != b,
           f"zwei Vorgänge mit verschiedenen Gewerken: zwei Farben; ein geteiltes Stück nimmt die seines Vorgangs (ist {a}, {b})")
    pruefe(plan.farbe_im_bau((e["stuetze"].id(), None)) is None, "ein unbekanntes Gewerk: keine Farbe (Bonsais Grün bleibt)")
    pruefe(plan.farbe_im_bau((e["wand"].id(), v["V4"].id())) is None, "ein Vorgang, der das Bauteil nicht baut: keine Farbe")
    zweiter = plan.farbe_im_bau((e["balken"].id(), None), round(bild("2027-03-22", "07:00:00")))
    erster = plan.farbe_im_bau((e["balken"].id(), None), round(bild("2027-03-01", "07:00:00")))
    ohne = plan.farbe_im_bau((e["balken"].id(), None))
    pruefe(gleich(zweiter, linear(FARBE["Maler"])) and gleich(erster, linear(FARBE["Gründung"])) and gleich(ohne, erster),
           "ein Bauteil zweier Vorgänge: die Farbe des Vorgangs, der in diesem Bild beginnt, sonst die des ersten")
    pruefe(plan.farbe_im_bau((e["balken"].id(), None), 3) is None, "in einem Bild, in dem kein Vorgang des Bauteils beginnt: keine Farbe")
    pruefe(gleich(plan.farbe_im_bau((e["belag"].id(), None)), linear(FARBE["Estrich"])), "„Estrich (Los 3)“: die Farbe von Estrich")
    legende = [(name, farbe) for name, farbe in plan.legende()]
    namen = [n for n, _ in legende]
    pruefe(namen == ["Gründung", "Rohbau Decken", "Estrich", "Maler"],
           f"Legende: nur die Gewerke des Films mit Farbe, in Arbeitsreihenfolge, jedes einmal (ist {namen})")
    pruefe(all(gleich(c, linear(FARBE[n])) for n, c in legende), "Legende: dieselben Farben wie die Bauteile")
    # only the trades the film shows: the wall and the piece of the slab in BA2 hidden (a cutaway, a storey section)
    sichtbar = {(e["decke"].id(), v["V2"].id()), (e["stuetze"].id(), None), (e["balken"].id(), None)}
    namen = [n for n, _ in plan.legende(sichtbar)]
    pruefe(namen == ["Gründung", "Rohbau Decken", "Maler"],
           f"Legende der gezeigten Bauteile: Wand, Stück BA2 und Belag versteckt, also kein Estrich (ist {namen})")
    namen = [n for n, _ in plan.legende({(e["decke"].id(), v["V3"].id())})]
    pruefe(namen == ["Estrich"], f"nur das Stück BA2 gezeigt: nur sein Gewerk, nicht das des anderen Stücks (ist {namen})")
    pruefe(plan.legende(set()) == [], "nichts gezeigt: leere Legende")


def test_farbe_eigen():
    print("== Farbe im Bau: eigene Gewerkfarben aus dem Plan (LVS_Vorgang.Farbe)")
    from bauablauf.gewerke import FARBE
    f, haus = geruest()
    eg = geschoss(f, haus, "EG", 0.0)
    wand, decke, stuetze = (bauteil(f, k, k, 0.0, eg) for k in ("IfcWall", "IfcSlab", "IfcColumn"))
    planen(f, [vorgang("V1", "2027-03-01", "2027-03-05", [wand], gewerk="Gründung"),
               vorgang("V2", "2027-03-08", "2027-03-12", [decke], gewerk="Rohbau Decken"),
               vorgang("V3", "2027-03-15", "2027-03-19", [stuetze], gewerk="Baustelle")],
           farben={"Gründung": "#123456", "Rohbau Decken": FARBE["Rohbau Decken"].upper(), "Baustelle": "#605ca8"})
    v = {t.Identification: t for t in f.by_type("IfcTask")}
    farbe = {i: ifcopenshell.util.element.get_pset(v[i], "LVS_Vorgang", "Farbe") for i in ("V1", "V2", "V3")}
    pruefe(farbe == {"V1": "#123456", "V2": None, "V3": None},
           f"nur eine eigene Farbe eines Gewerks mit Gewerkfarbe wird geschrieben (ist {farbe})")
    plan = filmplan(f)
    pruefe(gleich(plan.farbe_im_bau((wand.id(), None)), linear("#123456")), "die eigene Farbe gewinnt im Film")
    pruefe(gleich(plan.farbe_im_bau((decke.id(), None)), linear(FARBE["Rohbau Decken"])), "ohne eigene Farbe: die Gewerkfarbe")
    pruefe(plan.farbe_im_bau((stuetze.id(), None)) is None, "ein Gewerk ohne Gewerkfarbe bleibt grün, auch mit einer Farbe im Plan")
    legende = dict(plan.legende())
    pruefe(gleich(legende.get("Gründung"), linear("#123456")) and "Baustelle" not in legende, f"die Legende zeigt die eigene Farbe (ist {legende})")
    # a task named after a lot of one work step („Fenster“): the project's own colour of that step, as the film maps it
    f, haus = geruest()
    eg = geschoss(f, haus, "EG", 0.0)
    fenster, wdvs = (bauteil(f, k, k, 0.0, eg) for k in ("IfcWindow", "IfcCovering"))
    planen(f, [vorgang("V1", "2027-03-01", "2027-03-05", [fenster], gewerk="Fenster"),
               vorgang("V2", "2027-03-08", "2027-03-12", [wdvs], gewerk="WDVS")],
           farben={"Fassade und Fenster": "#654321", "Fenster": "#605ca8"})
    v = {t.Identification: t for t in f.by_type("IfcTask")}
    farbe = {i: ifcopenshell.util.element.get_pset(v[i], "LVS_Vorgang", "Farbe") for i in ("V1", "V2")}
    pruefe(farbe == {"V1": "#654321", "V2": None},
           f"Los „Fenster“: die eigene Farbe von Fassade und Fenster wird geschrieben; „WDVS“ ohne eigene Farbe nicht (ist {farbe})")
    plan = filmplan(f)
    pruefe(gleich(plan.farbe_im_bau((fenster.id(), None)), linear("#654321")), "Los „Fenster“: im Film die eigene Farbe der Arbeitsstufe")
    pruefe(gleich(plan.farbe_im_bau((wdvs.id(), None)), linear(FARBE["WDVS / Außenputz"])), "Los „WDVS“: die Gewerkfarbe der Arbeitsstufe")


def test_farbschluessel():
    print("== Farbe im Bau: die Gewerkfarbe steht voll bis zum Ende des Vorgangs, danach die Endfarbe")
    from bauablauf.gewerke import FARBE
    f, e, v = modell_farbe()
    plan = filmplan(f)
    gruen, ende = (0.0, 1.0, 0.0), (0.3, 0.31, 0.33)
    anfang = round(bild("2027-03-01", "07:00:00"))
    # Bonsai: green at the start of the task, a blend to the element's colour at its end
    neu = plan.farbschluessel((e["wand"].id(), None), [(anfang, gruen), (anfang + 25, ende)])
    pruefe(len(neu) == 2 and gleich(neu[0][0], linear(FARBE["Gründung"])) and neu[0][1] == "CONSTANT",
           f"der grüne Schlüssel am Anfang: die Gewerkfarbe, gehalten bis zum nächsten Schlüssel (ist {neu[0] if neu else None})")
    pruefe(len(neu) == 2 and neu[1] == (ende, "CONSTANT"),
           f"der Schlüssel am Ende: die Endfarbe, ebenfalls gehalten (ist {neu[1] if len(neu) > 1 else None})")
    pruefe(plan.farbschluessel((e["stuetze"].id(), None), [(anfang, gruen), (anfang + 25, ende)]) == [None, None],
           "ein Gewerk ohne Gewerkfarbe: nichts ändert sich (Bonsais Grün und seine Überblendung bleiben)")
    pruefe(plan.farbschluessel((e["wand"].id(), None), [(anfang, (0.5, 0.5, 0.5)), (anfang + 25, ende)]) == [None, None],
           "ein Schlüssel, der nicht grün ist: nichts ändert sich")
    zwei = plan.farbschluessel((e["balken"].id(), None), [(anfang, gruen), (anfang + 25, ende),
                                                          (round(bild("2027-03-22", "07:00:00")), gruen), (200, ende)])
    pruefe(gleich(zwei[0][0], linear(FARBE["Gründung"])) and gleich(zwei[2][0], linear(FARBE["Maler"]))
           and zwei[0][1] == zwei[2][1] == "CONSTANT",
           "ein Bauteil zweier Vorgänge: jeder Anfang in der Farbe seines Vorgangs, gehalten bis zu dessen Ende")
    # Blender: a key's interpolation governs the segment up to the next key, so the end key of task 1 must hold too,
    # else the element blends from its own colour into the next trade colour between the two tasks
    pruefe(zwei[1] == (ende, "CONSTANT") and zwei[3] == (ende, "CONSTANT"),
           f"ein Bauteil zweier Vorgänge: jeder Schlüssel am Ende hält die Endfarbe bis zum nächsten Vorgang (ist {zwei[1]}, {zwei[3]})")


def test_farbe_lose():
    print("== Farbe im Bau: Vorgänge mit dem Namen eines Loses")
    from bauablauf.gewerke import FARBE, LOS_STUFE, STUFE
    pruefe(all(s in STUFE for s in LOS_STUFE.values()), f"jedes Los zeigt auf eine Arbeitsstufe (ist {LOS_STUFE})")
    f, haus = geruest()
    eg = geschoss(f, haus, "EG", 0.0)
    lose = ("Fenster", "WDVS", "Abdichtung", "Betonarbeiten", "Heizung", "Putz")
    teile = {n: bauteil(f, "IfcCovering", n, 0.0, eg) for n in lose}
    planen(f, [vorgang(f"V{i}", "2027-03-01", "2027-03-05", [teile[n]], gewerk=n) for i, n in enumerate(lose)])
    plan = filmplan(f)
    farbe = {n: plan.farbe_im_bau((teile[n].id(), None)) for n in lose}
    pruefe(gleich(farbe["Fenster"], linear(FARBE["Fassade und Fenster"])), "Los „Fenster“: die Farbe von Fassade und Fenster")
    pruefe(gleich(farbe["WDVS"], linear(FARBE["WDVS / Außenputz"])), "Los „WDVS“: die Farbe von WDVS / Außenputz")
    pruefe(gleich(farbe["Abdichtung"], linear(FARBE["Abdichtung (Bauwerk)"])), "Los „Abdichtung“: die Farbe von Abdichtung (Bauwerk)")
    pruefe(all(farbe[n] is None for n in ("Betonarbeiten", "Heizung", "Putz")),
           f"Lose mehrerer Arbeitsstufen bleiben grün (ist {[farbe[n] for n in ('Betonarbeiten', 'Heizung', 'Putz')]})")
    namen = [n for n, _ in plan.legende()]
    pruefe(namen == ["Abdichtung (Bauwerk)", "Fassade und Fenster", "WDVS / Außenputz"],
           f"Legende: die Arbeitsstufen, in Arbeitsreihenfolge (ist {namen})")


# --- Schnitt, Geschossschnitt, Geschoss-Daten ----------------------------------------------
def markieren(f, e, **werte):
    ps = ifcopenshell.api.pset.add_pset(f, product=e, name="LVS_Bauteil")
    ifcopenshell.api.pset.edit_pset(f, pset=ps, properties=werte)


def modell_schnitt(mit_marken: bool):
    """EG: a south façade wall, an east façade door, a partition with a door in the south half
    (y 0–1) and one in the north half (y 8–9), a partition marked „sichtbar“ in the south, a
    column marked „ausblenden“ in the north (only with marks)."""
    f, haus = geruest()
    eg = geschoss(f, haus, "EG", 0.0)
    e = {"sued": bauteil(f, "IfcWall", "Fassade Süd", 0.0, eg),
         "ost_tuer": bauteil(f, "IfcDoor", "Tür Ost", 0.0, eg),
         "trenn_sued": bauteil(f, "IfcWall", "Trennwand Süd", 0.0, eg, "PARTITIONING"),
         "tuer_sued": bauteil(f, "IfcDoor", "Tür innen Süd", 0.0, eg),
         "bekleidung_sued": bauteil(f, "IfcCovering", "Anstrich Süd", 0.0, eg, "CLADDING"),
         "trenn_nord": bauteil(f, "IfcWall", "Trennwand Nord", 0.0, eg, "PARTITIONING"),
         "wand_sued": bauteil(f, "IfcWall", "Innenwand tragend Süd", 0.0, eg, "SOLIDWALL"),
         "raum": bauteil(f, "IfcSpace", "Raum", 0.0)}
    markieren(f, e["sued"], Seite="Süd")
    markieren(f, e["ost_tuer"], Seite="Ost")
    if mit_marken:
        e["sichtbar"] = bauteil(f, "IfcWall", "Trennwand Süd sichtbar", 0.0, eg, "PARTITIONING")
        markieren(f, e["sichtbar"], Schnitt="sichtbar", Seite="Süd")
        e["weg"] = bauteil(f, "IfcColumn", "Stütze Nord", 0.0, eg)
        markieren(f, e["weg"], Schnitt="ausblenden")
    m = {(x.id(), None): box(y=8.0 if n in ("trenn_nord", "weg") else 0.0) for n, x in e.items()}
    return f, e, m


def test_schnitt():
    print("== Schnitt: Fassade Süd/Ost, Trennwände der Südhälfte, Marken")
    f, e, m = modell_schnitt(mit_marken=False)
    plan = filmplan(f)
    versteckt = {n for n, x in e.items() if plan.im_schnitt_versteckt((x.id(), None), m, 5.0)}
    pruefe({"sued", "ost_tuer"} <= versteckt, "Fassade mit Seite Süd/Ost versteckt")
    pruefe({"trenn_sued", "tuer_sued", "bekleidung_sued"} <= versteckt,
           "ohne Marken: Trennwand, Innentür und Bekleidung der Südhälfte versteckt")
    pruefe("trenn_nord" not in versteckt and "wand_sued" not in versteckt,
           f"Trennwand der Nordhälfte und tragende Wand bleiben (versteckt: {sorted(versteckt)})")
    f, e, m = modell_schnitt(mit_marken=True)
    plan = filmplan(f)
    versteckt = {n for n, x in e.items() if plan.im_schnitt_versteckt((x.id(), None), m, 5.0)}
    pruefe("trenn_sued" not in versteckt, "mit Marken: die Trennwand der Südhälfte bleibt")
    pruefe("sichtbar" not in versteckt, "Schnitt = sichtbar gewinnt über Seite Süd")
    pruefe("weg" in versteckt, "Schnitt = ausblenden versteckt")
    pruefe("sued" in versteckt, "die Fassade bleibt auch mit Marken versteckt")


def modell_geschosse():
    """EG at 0 m, OG at 3 m (Bonsai shifts z by +0.5 m): in EG a wall, a floor slab at 0, the
    slab over the EG (3 m), a suspended ceiling at 2.6 m; in OG a wall. Tasks: EG 1–12 March,
    OG 15–26 March; the storey DG has none."""
    f, haus = geruest()
    eg = geschoss(f, haus, "EG", 0.0)
    og = geschoss(f, haus, "OG", 3.0)
    dg = geschoss(f, haus, "DG", 6.0)
    e = {"wand_eg": bauteil(f, "IfcWall", "Wand EG", 0.0, eg),
         "boden": bauteil(f, "IfcSlab", "Bodenplatte", 0.0, eg, "BASESLAB"),
         "decke": bauteil(f, "IfcSlab", "Decke über EG", 2.75, eg, "FLOOR"),
         "unterdecke": bauteil(f, "IfcCovering", "Unterdecke", 2.6, eg, "CEILING"),
         "podest": bauteil(f, "IfcSlab", "Podest", 1.8, eg, "LANDING"),
         "wand_og": bauteil(f, "IfcWall", "Wand OG", 3.0, og)}
    planen(f, [vorgang("V1", "2027-03-01", "2027-03-05", [e["wand_eg"], e["boden"]]),
               vorgang("V2", "2027-03-08", "2027-03-12", [e["decke"], e["unterdecke"], e["podest"]]),
               vorgang("V3", "2027-03-15", "2027-03-26", [e["wand_og"]])])
    v = 0.5
    m = {(e["wand_eg"].id(), None): box(z=0.0 + v), (e["boden"].id(), None): box(z=-0.3 + v),
         (e["decke"].id(), None): box(z=2.75 + v), (e["unterdecke"].id(), None): box(z=2.6 + v),
         (e["podest"].id(), None): box(z=1.8 + v),
         (e["wand_og"].id(), None): box(z=3.0 + v)}
    zug = Zugehoerigkeit(f)
    g = {x.name: x for x in zug.geschosse()}
    return f, e, m, g, Filmplan(f, zug, bild_von, v)


def test_geschoss():
    print("== Geschossschnitt und Geschoss-Daten")
    f, e, m, g, plan = modell_geschosse()
    ueber = {n for n, x in e.items() if plan.ueber_geschoss((x.id(), None), m, g["EG"])}
    pruefe("wand_og" in ueber, "ein höheres Geschoss ist im Geschossschnitt versteckt")
    pruefe("decke" in ueber, "die eigene Decke (mehr als 2 m über dem Boden) ist versteckt")
    pruefe("unterdecke" not in ueber, "die Unterdecke (CEILING) bleibt: sie ist durchsichtig")
    pruefe("boden" not in ueber and "wand_eg" not in ueber, f"Boden und Wand des EG bleiben (versteckt: {sorted(ueber)})")
    pruefe("podest" not in ueber, "ein Podest 1,8 m über dem Boden bleibt: die Höhe zählt in Blender-z samt Versatz")
    pruefe(not any(plan.ueber_geschoss((x.id(), None), m, g["OG"]) for x in e.values()),
           "im OG ist nichts darüber")
    unter = {n for n, x in e.items() if plan.unter_geschoss((x.id(), None), m, g["OG"])}
    pruefe(unter == {"wand_eg", "boden", "decke", "unterdecke", "podest"}, f"unter dem OG: alles des EG (ist {sorted(unter)})")
    pruefe(not any(plan.unter_geschoss((x.id(), None), m, g["EG"]) for x in e.values()), "unter dem EG: nichts")
    t0, t1 = datetime(2027, 3, 1, 7), datetime(2027, 3, 12, 16)
    soll = [(t0 + (t1 - t0) * q).date().isoformat() for q in (0.12, 0.40, 0.70, 1.0)]
    ist = plan.geschoss_daten(g["EG"])
    pruefe(ist == soll, f"Geschoss-Daten EG: Anteile 0,12/0,40/0,70/1,0 seiner Vorgänge (ist {ist}, soll {soll})")
    try:
        plan.geschoss_daten(g["DG"])
        meldung = None
    except ValueError as err:
        meldung = str(err)
    pruefe(meldung is not None and "kein Vorgang" in meldung, f"Geschoss ohne Vorgang: klare Meldung (ist {meldung!r})")


# --- Ausschnitt ---------------------------------------------------------------------------
def test_ausschnitt():
    print("== Ausschnitt: Box aller Bauteile, Fokus auf einen Bauabschnitt")
    f, haus = geruest()
    eg = geschoss(f, haus, "EG", 0.0)
    w1 = bauteil(f, "IfcWall", "Wand BA1", 0.0, eg)
    w2 = bauteil(f, "IfcWall", "Wand BA2", 0.0, eg)
    decke = bauteil(f, "IfcSlab", "Decke", 3.0, eg)
    raum = bauteil(f, "IfcSpace", "Raum", 0.0)
    ifcopenshell.api.aggregate.assign_object(f, products=[raum], relating_object=eg)
    planen(f, [vorgang("V1", "2027-03-01", "2027-03-05", [w1], "Haus BA1"),
               vorgang("V2", "2027-03-08", "2027-03-12", [decke], "Haus BA1", {decke.GlobalId: {"bereich": [0, 0, 5, 10]}}),
               vorgang("V3", "2027-03-15", "2027-03-19", [w2], "Haus BA2"),
               vorgang("V4", "2027-03-22", "2027-03-26", [decke], "Haus BA2", {decke.GlobalId: {"bereich": [5, 0, 10, 10]}})])
    v2, v4 = (next(t for t in f.by_type("IfcTask") if t.Identification == i) for i in ("V2", "V4"))
    m = {(w1.id(), None): box(0.0, 0.0, (5.0, 0.3, 3.0)),
         (w2.id(), None): box(20.0, 0.0, (5.0, 0.3, 3.0)),
         (decke.id(), None): box(0.0, 0.0, (40.0, 10.0, 0.25), 3.0),  # the hidden whole: wider than its pieces
         (decke.id(), v2.id()): box(0.0, 0.0, (5.0, 10.0, 0.25), 3.0),
         (decke.id(), v4.id()): box(5.0, 0.0, (5.0, 10.0, 0.25), 3.0),
         (raum.id(), None): box(-50.0, -50.0, (200.0, 200.0, 50.0))}
    plan = filmplan(f)
    a = plan.ausschnitt(m, None)
    pruefe((a.lo, a.hi) == ((0.0, 0.0, 0.0), (40.0, 10.0, 3.25)),
           f"ohne Fokus: Box aller Netze außer Räumen und Öffnungen (ist {a.lo}–{a.hi})")
    pruefe(a.anzahl == 5, f"ohne Fokus: 5 Netze im Bild (ist {a.anzahl})")
    b = plan.ausschnitt(m, "Haus BA2")
    pruefe(b.lo == (0.0, 0.0, 0.0) and b.hi == (40.0, 10.0, 3.25),
           f"Fokus BA2: die Wand BA2 und die Decke, die auch in BA2 gebaut wird, samt Stücken (ist {b.lo}–{b.hi})")
    pruefe(b.anzahl == 4, f"Fokus BA2: Wand BA2, die ganze Decke und ihre zwei Stücke (ist {b.anzahl})")
    m2 = {k: v for k, v in m.items() if k != (decke.id(), None)}
    c = plan.ausschnitt(m2, "Haus BA1")
    pruefe(c.lo == (0.0, 0.0, 0.0) and c.hi == (10.0, 10.0, 3.25) and c.anzahl == 3,
           f"Fokus BA1: die Stücke zählen mit ihrer eigenen Box (ist {c.lo}–{c.hi}, {c.anzahl})")


def main():
    test_beginn()
    test_stuecke()
    test_wachsen()
    test_wachsen_stueck()
    test_farbe()
    test_farbe_eigen()
    test_farbe_lose()
    test_farbschluessel()
    test_schnitt()
    test_geschoss()
    test_ausschnitt()
    print("OK" if not FEHLER else f"{len(FEHLER)} FEHLER")
    sys.exit(1 if FEHLER else 0)


if __name__ == "__main__":
    main()
