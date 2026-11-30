"""Specification of the demo building "Bürohaus Ziegelhof" (fictional).

The one source of numbers for every module of this demo: grid, storeys, rooms,
windows, doors, built-in furniture, acoustic panels, and the element catalogue
(Vergabeeinheit after VOB/C, elements, cost groups after DIN 276:2018-12, unit).
Agreed at gate 1 on 2026-11-23. Change a number here, never in a module.

Rule for the level of detail: everything that one trade builds in one step is one
element, and every element belongs to one LV position and one cost group.

Coordinates in metres on the axes: x along the building (axis 1 = 0),
y across (axis A = 0, south), z above the finished floor of the ground floor.
Storeys are addressed by their index in GESCHOSSE (0 = UG, 1 = EG, 2..4 = 1OG..3OG).
"""

from __future__ import annotations

NAME = "Bürohaus Ziegelhof"

FELD = 5.40                                   # structural bay
AX = [round(FELD * i, 2) for i in range(8)]   # axes 1..8
AY = {"A": 0.0, "B": 5.70, "C": 8.10, "D": 13.80}
L, B = AX[-1], AY["D"]
MODUL = 2.70                                  # façade module, one window each
AW_INNEN, AW_AUSSEN = 0.12, 0.28              # outer wall: 24 cm structure on the axis + 16 cm WDVS
GESCHOSSE = [("UG", "Untergeschoss", -3.10), ("EG", "Erdgeschoss", 0.00), ("1OG", "1. Obergeschoss", 3.80),
             ("2OG", "2. Obergeschoss", 7.20), ("3OG", "3. Obergeschoss", 10.60)]
OK_DACH_FERTIG = 14.00                        # level a further storey would have
AUFBAU, DECKE = 0.15, 0.28                    # floor build-up, concrete slab
DACHAUFBAU, ATTIKA = 0.30, 14.75
GELAENDE, UK_FUNDAMENT = -0.05, -4.00
KELLERWAND = 0.15                             # half thickness of the 30 cm basement wall
BRUESTUNG, FENSTER_H = 0.90, 1.60

# sizes of parts (added after round 2; metres)
STUETZE_FASSADE = (0.40, 0.24)                # along the façade × depth, in the plane of the outer wall
STUETZE_INNEN = (0.30, 0.30)
WAND_GIEBEL, WAND_KERN, WAND_KELLER = 0.24, 0.20, 0.30    # concrete walls: gables, stair and lift cores, basement
WAND_MAUERWERK_AUSSEN, WAND_MAUERWERK_KELLER, WAND_SCHACHT = 0.24, 0.175, 0.115
WAND_TROCKENBAU = {"TW150": 0.15, "TW100": 0.10}          # corridor walls / room partitions
BODENPLATTE, WDVS = 0.25, 0.16
# Basement wall outside (corrections 2026-11-25): sealing + perimeter insulation reach from the 30 cm basement
# wall face (0,15 off the axis) to the WDVS face (0,28): 13 cm in all. The insulation is 12 cm; the build-up
# needs 13, so the sealing (bitumen thick coating with its protection) takes 1 cm (ANNAHME).
PERIMETER_DAEMMUNG, ABDICHTUNG_KELLERWAND = 0.12, 0.01
assert abs(KELLERWAND + ABDICHTUNG_KELLERWAND + PERIMETER_DAEMMUNG - AW_AUSSEN) < 1e-9, "perimeter not flush with WDVS"
# Sealing on the ground slab (KG 325, Abdichtungsarbeiten), on top of the slab under the floor build-up;
# built by part B (module fassade), one element for the whole slab. 5 mm (ANNAHME).
ABDICHTUNG_BODENPLATTE = 0.005
# The slab over the basement (EG floor) ends at the outer face of the EG outer walls (AW_INNEN off the axis),
# not at the 30 cm basement wall: the plinth and the WDVS run flush over the slab edge, nothing sticks out.
# Not decided, not built: a gravel layer under the ground slab.
FUNDAMENT_STREIFEN, FUNDAMENT_EINZEL = (0.80, 0.50), (1.60, 1.60, 0.50)    # width × height; length × width × height
# stairs: two flights per storey with an intermediate landing; risers per storey, the tread is 29 cm
TREPPE_STEIGUNGEN = {"UG": 18, "EG": 22, "1OG": 20, "2OG": 20, "3OG": 0}
TREPPE_AUFTRITT, TREPPE_LAUFBREITE = 0.29, 1.30
# floor landing of the stairs (south, at the corridor door): free depth from the inner face of the stair's
# south wall to the first riser (rohbau: 8,20 to 9,48)
TREPPE_PODEST_FREI = 1.28
# (sill above the finished floor, height) per window type; the width is in FENSTER.
# F3 in a stair: the sill is set from the intermediate landing, BRUESTUNG above it (2026-11-25); see bruestung()
FENSTER_MASSE = {"F1": (0.90, 1.60), "F2": (1.50, 1.00), "F3": (0.90, 1.60), "PR": (0.00, 3.20)}
# installation shaft between the WCs (clear size 0,60 × 1,00 m; x0, x1, y0, y1), walled in WAND_SCHACHT.
# The WC partitions of the fit-out (round 4) start at the shaft: the partition between WC Damen and WC Herren
# (x = 18,90) runs from the north face of the shaft wall (y = 11,265 + 0,115 = 11,38) to the north outer wall.
SCHACHT_WC = (18.60, 19.20, 10.265, 11.265)    # ANNAHME (round 3, rohbau)
# (width, height) per door type; T3 has a fixed glass side panel of 0,50 m in addition
TUER_MASSE = {"T1": (1.01, 2.135), "T2": (0.885, 2.135), "T3": (1.01, 2.135), "T30": (1.135, 2.135),
              "AT": (1.135, 2.135), "ST": (1.01, 2.01)}

BELAG = {"LIN": ("Linoleum", "#e9eef5"), "TEP": ("Teppich", "#f3ead9"),
         "FLI": ("Fliesen", "#dff0ee"), "BWS": ("Betonwerkstein", "#e6e6e6"),
         "BES": ("Estrich beschichtet", "#f1f1f1"), "-": ("ohne", "#ffffff")}
DECKEN = {"ROH": "Decke gestrichen", "AKS": "Decke gestrichen + Akustiksegel", "MF": "Akustik-Unterdecke Mineralfaser",
          "GK": "Unterdecke Gipskarton", "-": "ohne"}
FENSTER = {"F1": ("Bürofenster 2,00 × 1,60 m, zweiflüglig, mit Raffstore", 2.00, "#1f6fd1"),
           "F2": ("WC-Fenster 1,00 × 1,00 m, Brüstung 1,50 m", 1.00, "#0f9a8a"),
           "F3": ("Festverglasung 1,00 × 1,60 m (Treppe, Flurende, Archiv)", 1.00, "#8a4fd1"),
           "PR": ("Pfosten-Riegel-Fassade Eingang 5,00 × 3,20 m mit Tür", 5.00, "#0b3d91")}
# PR: 5,00 m between the faces of the façade columns at axes 3 and 4 (bay 3; 2026-11-25), not 5,40 axis to axis
TUEREN = {"T1": ("Bürotür Holz 1,01 × 2,135 m, Stahlzarge", "#222222"),
          "T2": ("Tür WC / Nebenraum 0,885 × 2,135 m", "#888888"),
          "T3": ("Besprechungstür Holz mit Glasseitenteil", "#a0621c"),
          "T30": ("Stahl-Rohrrahmentür T30-RS zum Treppenraum", "#d1322b"),
          "AT": ("Außentür Stahl", "#1f6fd1"),
          "ST": ("Stahltür T30 im Untergeschoss", "#7a1f6a")}

S, N = (AY["A"], AY["B"]), (AY["C"], AY["D"])


def raum(name, x0, x1, zone, belag="LIN", decke="ROH", tuer="T1", offen="", y=None):
    y0, y1 = y if y else zone
    if decke == "ROH" and (name.startswith("Büro") or name == "Poststelle"):
        decke = "AKS"                          # offices: painted slab with acoustic panels (2026-11-23)
    return dict(name=name, x0=x0, x1=x1, y0=y0, y1=y1, belag=belag, decke=decke,
                tuer=tuer, offen=offen, nord=(y1 == B), sued=(y0 == 0.0))


def kern(eg: bool, ug: bool = False):
    """Stair 1, lift and WCs in bays 3 and 4, north side. The same on every storey above ground."""
    b = "BES" if ug else "BWS" if eg else "LIN"
    if ug:
        return [raum("Treppenhaus 1", 10.8, 13.8, N, "BWS", "ROH", "T30"),
                raum("Aufzugsvorraum", 13.8, 16.2, N, b, "ROH", None, "S", y=(8.1, 11.2)),
                raum("Aufzug", 13.8, 16.2, N, "-", "-", None, y=(11.2, 13.8))]
    return [
        raum("Treppenhaus 1", 10.8, 13.8, N, "BWS", "ROH", "T30"),
        raum("Aufzugsvorraum", 13.8, 16.2, N, b, "MF", None, "S", y=(8.1, 11.2)),
        raum("Aufzug", 13.8, 16.2, N, "-", "-", None, y=(11.2, 13.8)),
        raum("Vorraum D", 16.2, 18.9, N, "FLI", "GK", "T2", y=(8.1, 10.1)),
        raum("WC Damen", 16.2, 18.9, N, "FLI", "GK", "T2", y=(10.1, 13.8)),
        raum("Vorraum H", 18.9, 21.6, N, "FLI", "GK", "T2", y=(8.1, 10.1)),
        raum("WC Herren", 18.9, 21.6, N, "FLI", "GK", "T2", y=(10.1, 13.8)),
    ]


def ost_nord():
    return [raum("Büro 2P", 27.0, 32.4, N),
            raum("Archiv", 32.4, 34.8, N, tuer="T2"),
            raum("Treppenhaus 2", 34.8, 37.8, N, "BWS", "ROH", "T30")]


def raeume(g: int):
    flur = (AY["B"], AY["C"])
    if g == 0:                                  # basement (2026-11-23): stores and service rooms
        k = dict(belag="BES", decke="ROH", tuer="ST")
        return ([raum("Lager 1", 0, 10.8, S, **k), raum("Archiv UG", 10.8, 21.6, S, **k),
                 raum("Lüftung", 21.6, 32.4, S, **k), raum("Heizung", 32.4, 37.8, S, **k),
                 raum("Flur UG", 0, 37.8, S, "BES", "ROH", None, y=flur),
                 raum("Hausanschluss", 0, 5.4, N, **k), raum("ELT / Server", 5.4, 10.8, N, **k)]
                + kern(False, True)
                + [raum("Hausmeister", 16.2, 21.6, N, **k), raum("Lager 2", 21.6, 27.0, N, **k),
                   raum("Lager 3", 27.0, 32.4, N, **k), raum("Putzmittel", 32.4, 34.8, N, **k),
                   raum("Treppenhaus 2", 34.8, 37.8, N, "BWS", "ROH", "T30")])
    if g == 1:
        r = [raum("Konferenz", 0, 10.8, S, "TEP", "MF", "T3"),
             raum("Eingangshalle", 10.8, 21.6, S, "BWS", "MF", None, y=(0.0, 8.1)),
             raum("Besprechung", 21.6, 27.0, S, "TEP", "MF", "T3"),
             raum("Büro 2P", 27.0, 32.4, S), raum("Büro 2P", 32.4, 37.8, S),
             raum("Flur West", 0, 10.8, S, "LIN", "MF", None, "O", y=flur),
             raum("Flur Ost", 21.6, 37.8, S, "LIN", "MF", None, "W", y=flur),
             raum("Büro 2P", 0, 5.4, N), raum("Poststelle", 5.4, 8.1, N),
             raum("Lager", 8.1, 10.8, N, tuer="T2")]
        r += kern(True)
        r += [raum("WC barrierefrei", 21.6, 24.3, N, "FLI", "GK", "T2", y=(8.1, 10.9)),
              raum("Müllraum", 21.6, 24.3, N, "BES", "ROH", "AT", y=(10.9, 13.8)),
              raum("Teeküche", 24.3, 27.0, N, "LIN", "MF")]
        return r + ost_nord()
    if g == 4:
        sued = [raum("Gruppenbüro", 0, 16.2, S, "TEP", "MF", "T3")]
    else:
        sued = [raum("Büro 2P", 0, 5.4, S), raum("Büro 1P", 5.4, 8.1, S),
                raum("Büro 1P", 8.1, 10.8, S), raum("Büro 2P", 10.8, 16.2, S)]
    r = sued + [raum("Besprechung", 16.2, 21.6, S, "TEP", "MF", "T3"),
                raum("Büro 1P", 21.6, 24.3, S), raum("Büro 1P", 24.3, 27.0, S),
                raum("Büro 2P", 27.0, 32.4, S), raum("Büro 2P", 32.4, 37.8, S),
                raum("Flur", 0, 37.8, S, "LIN", "MF", None, y=flur),
                raum("Büro 2P", 0, 5.4, N), raum("Büro 1P", 5.4, 8.1, N),
                raum("Büro 1P", 8.1, 10.8, N)]
    r += kern(False)
    r += [raum("Teeküche", 21.6, 24.3, N, "LIN", "MF"),
          raum("Kopieren", 24.3, 27.0, N, tuer="T2")]
    return r + ost_nord()


def fenster(g: int, rr):
    """One window per façade module, from the room behind it. (x centre, side, type)."""
    out = []
    if g == 0:
        return out                              # basement: no windows
    for r in rr:
        for seite in ("S", "N"):
            if not (r["sued"] if seite == "S" else r["nord"]):
                continue
            n, w = r["name"], r["x1"] - r["x0"]
            if n in ("Aufzug", "Müllraum"):
                continue
            if n.startswith("WC"):
                out.append(((r["x0"] + r["x1"]) / 2, seite, "F2"))
            elif n.startswith("Treppenhaus") or n == "Archiv":
                # ANNAHME: stair 2 has an F3 in the EG too, now that its exit is in the east gable (2026-11-25)
                out.append(((r["x0"] + r["x1"]) / 2, seite, "F3"))
            elif n == "Eingangshalle":
                out += [(r["x0"] + MODUL, "S", "PR"),          # bay 3, between the columns at axes 3 and 4
                        (r["x1"] - 1.5 * MODUL, "S", "F1"), (r["x1"] - MODUL / 2, "S", "F1")]
            else:
                k = round(w / MODUL)
                out += [(r["x0"] + MODUL * (i + 0.5), seite, "F1") for i in range(k)]
    out += [(6.9, "W", "F3"), (6.9, "O", "F3")]                 # corridor ends in the gables
    return out


def zwischenpodest(g: int) -> float | None:
    """Finished level of the intermediate landing of the stair from storey g up, above the FFB of
    storey g (half the risers up); None where no stair goes up."""
    key, _, z = GESCHOSSE[g]
    n = TREPPE_STEIGUNGEN[key]
    if not n or g + 1 >= len(GESCHOSSE):
        return None
    return (n // 2) * (GESCHOSSE[g + 1][2] - z) / n


def bruestung(g: int, rr, x: float, seite: str, typ: str) -> float:
    """Sill of a window above the FFB of storey g. F3 in a stair room: BRUESTUNG above the intermediate
    landing (2026-11-25; the window then reaches into the storey above). Else FENSTER_MASSE."""
    if typ == "F3" and seite in ("S", "N") and zwischenpodest(g) is not None and any(
            r["name"].startswith("Treppenhaus") and r["x0"] < x < r["x1"] and (r["nord"] if seite == "N" else r["sued"])
            for r in rr):
        return zwischenpodest(g) + BRUESTUNG
    return FENSTER_MASSE[typ][0]


def tueren(g: int, rr):
    """(x, y, direction the leaf opens: +1 north / -1 south, type). A door in a gable (x = 0 or L):
    +1 east / -1 west."""
    out = []
    for r in rr:
        t, n = r["tuer"], r["name"]
        if not t:
            continue
        if n == "Müllraum":
            out.append((r["x0"] + 1.35, B, -1, t))
            continue
        if n.startswith("WC") and n != "WC barrierefrei":
            out.append(((r["x0"] + r["x1"]) / 2, r["y0"], 1, t))
            continue
        y, d = (AY["B"], -1) if r["y0"] == 0.0 else (r["y0"], 1)
        out.append((r["x0"] + 0.85, y, d, t))
        if n in ("Konferenz", "Gruppenbüro"):
            out.append((r["x1"] - 0.85, y, d, t))
        if g == 1 and n == "Treppenhaus 2":
            # exit in the east gable beside the floor landing, opening outward (2026-11-25): north,
            # the EG of this stair is the stair hole
            out.append((L, AY["C"] + WAND_KERN / 2 + TREPPE_PODEST_FREI / 2, 1, "AT"))
    return out


def segel(rr):
    """Acoustic panels 2,40 × 1,20 m under the painted slab: two per façade module of an office."""
    out = []
    for r in rr:
        if r["decke"] == "AKS":
            for i in range(round((r["x1"] - r["x0"]) / MODUL)):
                xc = r["x0"] + MODUL * (i + 0.5)
                out += [(xc - 1.2, xc + 1.2, r["y0"] + ya, r["y0"] + ya + 1.2) for ya in (1.0, 3.5)]
    return out


def einbauten(g: int):
    """Built-in furniture (Tischler, KG 381): (name, x0, x1, y0, y1).
    The Sauberlaufmatte is listed here for its place only; it is a floor covering (Bodenbelagarbeiten, KG 353)."""
    if g == 0:
        return []
    e = [("Wandschrank", 13.85, 14.30, 8.5, 11.0)]
    kx = 24.3 if g == 1 else 21.6
    e.append(("Küchenzeile", kx + 0.05, kx + 0.65, 9.0, 12.6))
    if g == 1:
        e += [("Empfangstresen", 17.6, 20.6, 3.3, 4.1), ("Garderobe", 21.0, 21.55, 0.6, 3.6),
              ("Sauberlaufmatte", 12.15, 14.85, 0.2, 2.0)]
    return e


STUETZEN = ([(x, y) for x in AX[1:7] for y in (AY["A"], AY["D"])]            # façade, KG 333
            + [(x, AY["B"]) for x in AX[1:7]]                                # inner, KG 343
            + [(x, AY["C"]) for x in (AX[1], AX[3], AX[4], AX[5], AX[6])])
STB_WAENDE = [(0, 0, 0, B), (L, 0, L, B),                                    # gables, KG 331
              (10.8, 8.1, 10.8, B), (13.8, 8.1, 13.8, B), (10.8, 8.1, 13.8, 8.1),   # stair 1
              (16.2, 11.2, 16.2, B), (13.8, 11.2, 16.2, 11.2),                      # lift
              (34.8, 8.1, 34.8, B), (34.8, 8.1, L, 8.1)]                            # stair 2

# (Vergabeeinheit, elements in this building, cost groups, units); an empty Vergabeeinheit continues the row above
KATALOG = [
    ("Erdarbeiten (DIN 18300)", "excavation pit of the basement as one body; backfilling of the working space", "311", "m³"),
    ("Betonarbeiten (DIN 18331)", "strip foundations under the basement walls and cores, pad foundations under 11 inner columns, ground slab", "322", "m³"),
    ("", "12 façade columns per storey from the EG up / 11 inner columns per storey from the UG up", "333 / 343", "m³"),
    ("", "basement outer walls and gable walls / walls of stair 1, lift and stair 2", "331 / 341", "m²"),
    ("", "4 floor slabs; 2 stairs from the UG to the 3. OG with flights and landings", "351", "m³, St"),
    ("", "roof slab, parapet (Attika)", "361", "m³, m"),
    ("Mauerarbeiten (DIN 18330)", "infill of the long outer walls between the columns; inner walls of the basement; shaft walls in the WCs", "332 / 341, 342", "m²"),
    ("Abdichtungsarbeiten (DIN 18336)", "sealing on the ground slab; sealing and perimeter insulation of the basement walls", "325, 335", "m²"),
    ("Dachabdichtungsarbeiten (DIN 18338)", "insulation and sealing of the flat roof; roof exit above stair 1", "363, 362", "m², St"),
    ("Klempnerarbeiten (DIN 18339)", "parapet cover, outer window sills", "363, 334", "m"),
    ("Gerüstarbeiten (DIN 18451)", "derived from the façade area, no element", "392", "m²"),
    ("Fenster (DIN 18360, 18361)", "windows F1, F2, F3 with frame, glass, inner sill; entrance as post-and-rail glazing", "334, 337", "St, m²"),
    ("Rollladenarbeiten (DIN 18358)", "Raffstore with box and guide rails at every F1", "338", "St"),
    ("Wärmedämm-Verbundsystem (DIN 18345)", "insulation and render per façade field, reveals, plinth", "335", "m², m"),
    ("Putz- und Stuckarbeiten (DIN 18350)", "inner plaster on masonry and concrete", "336, 345", "m²"),
    ("Trockenbauarbeiten (DIN 18340)", "corridor walls and room partitions (two types) from the EG up, installation walls in the WCs, shaft linings", "342, 345", "m²"),
    ("", "suspended acoustic ceilings of mineral fibre (corridors, meeting rooms, Gruppenbüro, hall, tea kitchens); acoustic panels under the slab in the offices; plasterboard ceilings (WCs)", "354", "m², St"),
    ("Estricharbeiten (DIN 18353)", "floating screed per room", "324 (UG), 353", "m²"),
    ("Fliesen- und Plattenarbeiten (DIN 18352)", "floor and wall tiles in the WCs, tiled skirting", "353, 345", "m², m"),
    ("Betonwerksteinarbeiten (DIN 18333)", "stair and landing covering in both stairs; floor of the entrance hall", "353, 324 (UG)", "St, m²"),
    ("Bodenbelagarbeiten (DIN 18365)", "linoleum (offices, corridors), carpet (meeting rooms, Gruppenbüro), entrance mat, skirting", "353", "m², m"),
    ("Tischlerarbeiten (DIN 18355)", "inner doors T1, T2, T3 with frames", "344", "St"),
    ("", "tea kitchens, wall cupboards at the lift, reception desk, wardrobe", "381", "St, m"),
    ("Metallbauarbeiten (DIN 18360)", "stair railings and handrails; fire doors T30-RS; steel doors in the basement; outer steel doors", "359, 344, 334", "m, St"),
    ("Maler- und Lackierarbeiten (DIN 18363)", "paint on walls per room side; paint on the open slabs in the offices and the basement; floor coating in the basement", "345, 336, 354, 324", "m²"),
    ("Heizung (DIN 18380)", "one radiator under every F1; main pipes in the corridor", "423, 422", "St, m"),
    ("Sanitär (DIN 18381)", "WCs, washbasins, urinals", "412", "St"),
    ("Lüftung (DIN 18379)", "ducts in the corridor ceiling; outlets in WCs and meeting rooms", "431", "m, St"),
    ("Elektro (DIN 18382)", "cable trays in the corridor ceiling; lights per room", "444, 445", "m, St"),
    ("Aufzug (DIN 18385)", "one lift, five stops", "461", "St"),
]
