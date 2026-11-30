"""Specification of the demo building "Bürohaus Kastanienhof" (fictional; module ``hofhaus``).

The one source of numbers for every module of this demo: grid, storeys, rooms, façade
elements, doors, precast structure, built-in furniture, acoustic panels, escape routes and
the element catalogue (Vergabeeinheit after VOB/C, elements, cost groups after DIN 276:2018-12,
unit). Agreed at gate 1 on 2026-11-25, with all assumptions and the corrected escape
routes (taken from ``gebaeude.py`` of the gate 1 folder; the drawing code stayed there).
Change a number here, never in a module.

A square ring of 43,20 × 43,20 m on the axes around a courtyard, a basement under the whole
square, EG, 1. OG and 2. OG; precast concrete skeleton with two cast-in-place cores; a curtain
wall of steel and glass outside and to the courtyard.

Rule for the level of detail: everything that one trade builds in one step is one element,
and every element belongs to one LV position and one cost group.

Coordinates in metres on the axes: x to the east (axis 1 = 0), y to the north (axis A = 0,
south façade), z above the finished floor of the ground floor.
Storeys are addressed by their index in GESCHOSSE (0 = UG, 1 = EG, 2 = 1OG, 3 = 2OG).

Values the plan of 2026-11-25 did not give are the assumptions of wave W1b, marked ANNAHME;
they were accepted at gate 1. Still open: the two switches GRUENDACH_DACH and
SONNENSCHUTZ_HOF.
"""
from __future__ import annotations

import heapq
import math
import re

NAME = "Bürohaus Kastanienhof"                # chosen at gate 1 (working name "Hofhaus")

# ---------------------------------------------------------------- still open (gate 1)
GRUENDACH_DACH = False                        # extensive greening of the main roof (GRUEN_EXTENSIV on DACHAUFBAU)
SONNENSCHUTZ_HOF = False                      # sun protection on the courtyard façades too (only outside if False)

# ---------------------------------------------------------------- numbers (plan 2026-11-25)
FELD, MODUL = 5.40, 2.70                      # structural bay, façade module (= element width)
FLUR = 2.70                                   # corridor width between the axes
ACHSEN = [0.0, 5.40, 8.10, 13.50, 18.90, 24.30, 29.70, 35.10, 37.80, 43.20]
AX = ACHSEN                                   # axes 1..10 in x
AY = dict(zip("ABCDEFGHJK", ACHSEN))          # axes A..K in y (no I)
L = B = ACHSEN[-1]                            # 43,20 × 43,20 m on the axes
FLUEGEL = round(FELD + FLUR + FELD, 2)        # wing depth 13,50 m
HOF = (FLUEGEL, round(L - FLUEGEL, 2))        # courtyard 13,50 .. 29,70 in x and y
# ANNAHME: storey heights (the plan gives none): UG 3,60, EG 4,00, OG 3,60 m
GESCHOSSE = [("UG", "Untergeschoss", -3.60), ("EG", "Erdgeschoss", 0.00),
             ("1OG", "1. Obergeschoss", 4.00), ("2OG", "2. Obergeschoss", 7.60)]
OK_DACH_FERTIG = 11.20                        # level a further storey would have
AUFBAU, DECKE = 0.15, 0.30                    # ANNAHME: floor build-up; precast slab panel with topping
UNTERZUG = (0.40, 0.45)                       # ANNAHME: precast beam width × depth below the slab
DACHAUFBAU, GRUEN_EXTENSIV = 0.30, 0.10       # ANNAHME; the greening only if GRUENDACH_DACH
ATTIKA = 11.85                                # ANNAHME: top of the precast parapet
GELAENDE, UK_FUNDAMENT = -0.05, -4.65
BODENPLATTE, KELLERWAND = 0.30, 0.30          # ANNAHME
HOF_OK, HOF_AUFBAU, HOF_DECKE = -0.05, 0.55, 0.35   # plan: build-up 0,50-0,60 m, so the slab lies lower
BRUESTUNG = 0.90                              # top of the precast band above the finished floor
STUETZE = 0.40                                # ANNAHME: precast columns 40 × 40 cm
WAND_KERN = 0.25                              # ANNAHME: cast-in-place core walls
TREPPE_AUFTRITT = 0.29

# ---------------------------------------------------------------- sizes read from the gate 1 section (schnitt())
# Not stated as numbers in the plan, but drawn so at gate 1; the builder takes them from here.
# Offsets in m outward from the façade axis line (outer façades: away from the building, courtyard: into the yard).
FASSADE_GLAS = (0.15, 0.25)                   # zone of the curtain wall element (frame and glass)
FASSADE_BAND = (0.25, 0.45)                   # precast parapet band in front of slab edge and parapet (FA, FS)
BAND_UNTER_DECKE = 0.25                       # the band reaches this far below the underside of the slab
GLAS_UNTER_DECKE = 0.25                       # the element ends this far below the underside of the slab above
RAFFSTORE = (0.45, 0.62, 0.30)                # Raffstore zone (from, to) and its height below the element's top
ATTIKA_ZONE = (0.05, 0.50)                    # precast parapet, from BAND_UNTER_DECKE below the roof slab's underside up to ATTIKA; outer face with the band (façade 5 cm out, W4)
DACH_RAND = 0.20                              # roof build-up ends this far inside the façade axis
HOF_SCHICHTEN = (0.20, 0.10)                  # on the courtyard slab: sealing + insulation, drainage; the rest substrate
PLATTENSTREIFEN = 1.20                        # paving strip along the courtyard façades (on 0,30 of sealing + insulation)
PLATTENSTREIFEN_UNTERBAU = 0.30
FUNDAMENT_STREIFEN_BREITE = 1.00              # under the basement outer walls, centred on the axis
FUNDAMENT_EINZEL = (1.60, 0.20)               # pad foundation side length; its underside lies this far above UK_FUNDAMENT
PERIMETER = 0.20                              # sealing and perimeter insulation outside the basement wall face
PERIMETER_OK = -0.30                          # top of the perimeter insulation
ESTRICH_RAND = 0.15                           # the floor build-up ends this far inside the wing's edge
UNTERDECKE_FLUR = 2.75                        # underside of the corridor ceiling above the FFB
TREPPE_PODEST = 1.20                          # landings at both ends of a stair room, two flights side by side

BELAG = {"LIN": ("Linoleum", "#e9eef5"), "TEP": ("Teppich", "#f3ead9"),
         "FLI": ("Fliesen", "#dff0ee"), "BWS": ("Betonwerkstein", "#e6e6e6"),
         "BES": ("Estrich beschichtet", "#f1f1f1"), "-": ("ohne", "#ffffff")}
DECKEN = {"ROH": "Decke gestrichen", "AKS": "Decke gestrichen + Akustiksegel", "MF": "Akustik-Unterdecke Mineralfaser",
          "GK": "Unterdecke Gipskarton", "-": "ohne"}
# façade elements, 2,70 m wide, storey high (curtain wall of steel and glass)
ELEMENTE = {"FA": ("Regelelement: Brüstungsband Betonfertigteil, Glas mit Drehkippflügel", "#1f6fd1"),
            "FS": ("Regelelement mit satinierter Verglasung (WC)", "#0f9a8a"),
            "FH": ("Hallenelement: geschosshoch verglast, ohne Brüstung", "#6fb1ff"),
            "FE": ("Eingangselement mit Türflügel (zwei bilden den Haupteingang)", "#0b3d91"),
            "FT": ("Türelement: Ausgang ins Freie oder Tür zum Hof", "#d1322b")}
TUEREN = {"T1": ("Bürotür Holz 1,01 × 2,135 m", "#222222", 1.01),
          "T2": ("Tür WC / Nebenraum 0,885 × 2,135 m", "#888888", 0.885),
          "T3": ("Besprechungstür Holz mit Glasseitenteil", "#a0621c", 1.01),
          "GT": ("Ganzglastür in der Glastrennwand", "#3aa0c8", 1.01),
          "T30": ("Stahl-Rohrrahmentür T30-RS zum Treppenraum", "#d1322b", 1.135),
          "RS": ("Rauchschutztür RS (im Flur zweiflüglig)", "#e07b00", 1.135),
          "ST": ("Stahltür T30 im Untergeschoss", "#7a1f6a", 1.01)}

GEGEN = {"S": "N", "N": "S", "W": "O", "O": "W"}
UMLAUF = ("Flur", "Eingangshalle", "Ausgang", "Aufzugsvorraum")       # circulation, walkable
OFFEN = ("Flur", "Eingangshalle", "Aufzugsvorraum")                   # joined without a wall
AUFENTHALT = ("Büro", "Konferenz", "Besprechung", "Poststelle")       # rooms for the escape route check
# assumed rule (MBO § 35, from memory; to be checked): at most 35 m walking line to a notwendiger Treppenraum or outside
FLUCHTWEG_GRENZE, FLUCHTWEG_ZIEL = 35.0, 33.0                         # limit; the plan keeps a margin below it


def raum(name, x0, x1, y0, y1, belag="LIN", decke="ROH", tuer="T1", seite="", offen="", glas=False, extra=(), lage="mitte"):
    """A room as a rectangle. Unlike Ziegelhof the y range is explicit: the ring has four wings.
    seite: side of the room with the door (S, N, W, O); extra: further doors (side, type[, lage]).
    lage: where the door sits on the shared edge: 'mitte', 'lo' (low end), 'hi' (high end)."""
    if decke == "ROH" and (name.startswith("Büro") or name == "Poststelle"):
        decke = "AKS"                          # ANNAHME: as Ziegelhof, offices get acoustic panels
    tueren = ([(seite, tuer, lage)] if tuer else []) + [(t[0], t[1], t[2] if len(t) > 2 else "mitte") for t in extra]
    return dict(name=name, x0=round(x0, 2), x1=round(x1, 2), y0=round(y0, 2), y1=round(y1, 2),
                belag=belag, decke=decke, tueren=tueren, offen=offen, glas=glas)


def abbild(r, *ops):
    """Mirror or transpose a room: 'spx' mirrors x, 'spy' mirrors y, 'tr' swaps x and y."""
    karte = {"spx": {"W": "O", "O": "W"}, "spy": {"S": "N", "N": "S"}, "tr": {"S": "W", "W": "S", "N": "O", "O": "N"}}
    r = dict(r)
    for op in ops:
        x0, x1, y0, y1 = r["x0"], r["x1"], r["y0"], r["y1"]
        if op == "spx":
            x0, x1 = L - x1, L - x0
        elif op == "spy":
            y0, y1 = B - y1, B - y0
        else:
            x0, x1, y0, y1 = y0, y1, x0, x1
        m = karte[op]

        def neue_lage(s, la, op=op):             # a mirror turns the door's end round along the mirrored axis
            if (op == "spx" and s in "SN") or (op == "spy" and s in "WO"):
                return {"lo": "hi", "hi": "lo"}.get(la, la)
            return la
        r.update(x0=round(x0, 2), x1=round(x1, 2), y0=round(y0, 2), y1=round(y1, 2),
                 tueren=[(m.get(s, s), t, neue_lage(m.get(s, s), la)) for s, t, la in r["tueren"]],
                 offen="".join(m.get(c, c) for c in r["offen"]))
    return r


def reihe(x0, y0, y1, folge, seite, **k):
    """Rooms side by side along x, from x0; folge = [(name, modules), ...]."""
    out, x = [], x0
    for name, n, *kw in folge:
        kk = dict(k, **(kw[0] if kw else {}))
        out.append(raum(name, x, x + n * MODUL, y0, y1, seite=seite, **kk))
        x += n * MODUL
    return out


def fluegel(rr, wo):
    """Rooms drawn in the frame of the south wing, put into the wing wo (S, N, W, O)."""
    ops = {"S": (), "N": ("spy",), "W": ("tr",), "O": ("tr", "spx")}[wo]
    return [abbild(r, *ops) for r in rr]


AUSSEN = [("Büro 2P", 2), ("Büro 1P", 1), ("Büro 1P", 1), ("Büro 2P", 2), ("Büro 1P", 1), ("Büro 1P", 1), ("Büro 2P", 2)]
# west and east wings: the last office lies next to the north corridor; its door at that end keeps the escape route short
AUSSEN_QUER = AUSSEN[:-1] + [("Büro 2P", 2, dict(lage="hi"))]
INNEN = [("Büro 2P", 2), ("Büro 1P", 1), ("Büro 1P", 1), ("Büro 2P", 2)]
# ANNAHME: the "part of the offices" with glazed partitions to the corridor are the offices to the courtyard
GLAS = dict(glas=True, tuer="GT")


def aussen(folge=AUSSEN, ug=False):
    """Street side of a wing, x 8,10 .. 35,10, door to the corridor (north in the south-wing frame)."""
    return reihe(AX[2], AY["A"], AY["B"], folge, "N", **(dict(belag="BES", tuer="ST") if ug else {}))


def innen(folge=INNEN, ug=False):
    """Courtyard side of a wing, x 13,50 .. 29,70."""
    k = dict(belag="BES", tuer="ST") if ug else GLAS
    return reihe(AX[3], AY["C"], AY["D"], folge, "S", **k)


def ecke_kern(g: int, nr: int):
    """Inner corner zone with a cast-in-place core. nr 1: south-west, stair 1 and the lift.
    nr 2: north-east (the same turned by 180°), stair 2, cleaning room and a shaft."""
    ug, eg = g == 0, g == 1
    k = dict(belag="BES", tuer="ST") if ug else {}
    if ug:
        klein = raum("Hausanschluss" if nr == 1 else "Lager", AX[1], AX[2], 0, AX[1], seite="N", **k)
    elif eg and nr == 1:
        klein = raum("WC barrierefrei", AX[1], AX[2], 0, AX[1], "FLI", "GK", "T2", seite="N")
    else:
        klein = raum("Kopieren" if nr == 1 else "Archiv", AX[1], AX[2], 0, AX[1], tuer="T2", seite="N")
    r = [raum("Lager" if ug else "Büro 3P", 0, AX[1], 0, AX[2], seite="O", **k), klein,
         # gate 1 correction (2026-11-25): the stair takes the half of the core towards the middle of the wing
         # and its door the end of that half, so the far corner offices stay within the escape distance
         raum(f"Treppenhaus {nr}", AX[3] - MODUL, AX[3], AX[2], AX[3], "BWS", "ROH", "T30", seite="S", lage="hi")]
    if nr == 1:
        r += [raum("Aufzugsvorraum", AX[2], AX[2] + MODUL, AX[2], AX[2] + MODUL, "BES" if ug else "BWS" if eg else "LIN",
                   "ROH" if ug else "MF", None, offen="S"),
              raum("Aufzug", AX[2], AX[2] + MODUL, AX[2] + MODUL, AX[3], "-", "-", None)]
    else:
        r += [raum("Putzraum", AX[2], AX[2] + MODUL, AX[2], AX[2] + MODUL, "FLI" if not ug else "BES", "ROH", "T2", seite="S"),
              raum("Schacht", AX[2], AX[2] + MODUL, AX[2] + MODUL, AX[3], "-", "-", None)]
    return r if nr == 1 else [abbild(q, "spx", "spy") for q in r]


def ecke_wc(g: int, nr: int):
    """Inner corner zone with WCs. nr 1: south-east; nr 2: north-west (turned by 180°)."""
    ug = g == 0
    if ug:
        k = dict(belag="BES", tuer="ST")
        r = [raum("Lager", AX[7], AX[8], 0, AX[1], seite="N", **k),
             raum("Lager", AX[8], L, 0, AX[2], seite="W", **k),
             raum("Reinigung" if nr == 1 else "Umkleiden", AX[6], AX[7], AX[2], AX[3], seite="S", **k)]
    else:
        w = dict(belag="FLI", decke="GK", tuer="T2", seite="S")
        xm, yv = AX[6] + MODUL, AX[2] + 2.0
        # gate 1 correction: the corner office lies along the street with its door at the west end; the tea
        # kitchen takes the bay beside the corridor turn; in the EG the north-west one is an exit to the outside
        if g == 1 and nr == 2:
            klein = raum("Ausgang Nordwest", AX[8], L, AX[1], AX[2], "BWS", "MF", "RS", seite="W")
        else:
            klein = raum("Teeküche", AX[8], L, AX[1], AX[2], "LIN", "MF", seite="W")
        r = [klein, raum("Büro 3P", AX[7], L, 0, AX[1], seite="N", lage="lo"),
             raum("Vorraum D", AX[6], xm, AX[2], yv, **w), raum("WC Damen", AX[6], xm, yv, AX[3], **w),
             raum("Vorraum H", xm, AX[7], AX[2], yv, **w), raum("WC Herren", xm, AX[7], yv, AX[3], **w)]
    return r if nr == 1 else [abbild(q, "spx", "spy") for q in r]


def flure(g: int):
    """Ring corridor. Above the EG and in the UG: eight pieces like a pinwheel, each holding one turn;
    smoke doors (RS) between them in the middle of each wing."""
    a1, a2, a7, a8, m = AX[1], AX[2], AX[7], AX[8], L / 2
    pre = "Flur UG" if g == 0 else "Flur"
    k = dict(belag="BES", decke="ROH") if g == 0 else dict(belag="LIN", decke="MF")
    if g != 1:
        return [raum(f"{pre} Süd-West", a1, m, a1, a2, tuer=None, **k), raum(f"{pre} Süd-Ost", m, a8, a1, a2, tuer=None, **k),
                raum(f"{pre} Ost-Süd", a7, a8, a2, m, tuer=None, **k), raum(f"{pre} Ost-Nord", a7, a8, m, a8, tuer=None, **k),
                raum(f"{pre} Nord-Ost", m, a7, a7, a8, tuer=None, **k), raum(f"{pre} Nord-West", a1, m, a7, a8, tuer=None, **k),
                raum(f"{pre} West-Nord", a1, a2, m, a7, tuer=None, **k), raum(f"{pre} West-Süd", a1, a2, a2, m, tuer=None, **k)]
    xs = AX[3] - MODUL                          # the exit of stair 1 takes 10,80 .. 13,50 in the south wing
    return [raum("Flur West-Süd", a1, a2, a1, m, tuer=None, **k), raum("Flur Süd", a2, xs, a1, a2, tuer=None, **k),
            raum("Flur Süd-Ost", AX[6], a8, a1, a2, tuer=None, **k), raum("Flur Ost-Süd", a7, a8, a2, m, tuer=None, **k),
            raum("Flur Ost-Nord", a7, a8, m, a8, tuer=None, **k), raum("Flur Nord-Ost", m, AX[6], a7, a8, tuer=None, **k),
            raum("Flur Nord", round(L - xs, 2), a7, a7, a8, tuer=None, **k),
            raum("Flur Nord-West", a1, m, a7, a8, tuer=None, **k), raum("Flur West-Nord", a1, a2, m, a7, tuer=None, **k)]


def rauchtueren(g: int):
    """Two-leaf smoke doors across the corridor: (axis of the line, value, from, to)."""
    a1, a2, a7, a8, m = AX[1], AX[2], AX[7], AX[8], L / 2
    if g == 1:
        return [("x", AX[6], a1, a2), ("y", m, a7, a8), ("x", m, a7, a8), ("y", m, a1, a2)]
    return [("x", m, a1, a2), ("y", m, a7, a8), ("x", m, a7, a8), ("y", m, a1, a2)]


def raeume(g: int):
    if g == 0:                                  # basement: stores, archives, service rooms (kept simple)
        st = dict(belag="BES", tuer="ST")
        r = ecke_kern(0, 1) + ecke_kern(0, 2) + ecke_wc(0, 1) + ecke_wc(0, 2) + flure(0)
        r += fluegel(aussen([("Archiv UG 1", 4), ("Archiv UG 2", 4), ("Lager", 2)], ug=True), "S")
        r += fluegel([raum("ELT / Server", AX[3], AX[4], AX[2], AX[3], seite="S", **st),
                      raum("Flur UG Technik", AX[4], AX[5], AX[2], AX[3], "BES", "ROH", None),
                      raum("Hausmeister", AX[5], AX[6], AX[2], AX[3], seite="S", **st)], "S")
        # stores split into rooms of 2 to 5 modules, so that no store is more than 35 m from a stair door
        r += fluegel(aussen([("Möbellager", 3), ("Lager", 2), ("Archiv UG 3", 3), ("Lager", 2)], ug=True), "N")
        r += fluegel(innen([("Lager", 3), ("Lager", 3)], ug=True), "N")
        r += fluegel(aussen([("Archiv UG 4", 5), ("Lager", 3), ("Lager", 2)], ug=True), "W")
        r += fluegel(innen([("Lager", 3), ("Lager", 3)], ug=True), "W")
        r += fluegel(aussen([("Lager", 2), ("Lager", 3), ("Archiv UG 5", 5)], ug=True), "O")
        r += fluegel(innen([("Lager", 3), ("Lager", 3)], ug=True), "O")
        r += [raum("Lüftung", AX[3], L / 2, AX[3], AX[6], seite="S", **st),          # under the courtyard
              raum("Heizung / Wasser", L / 2, AX[6], AX[3], AX[6], seite="S", **st)]
        return r
    r = ecke_kern(g, 1) + ecke_kern(g, 2) + ecke_wc(g, 1) + ecke_wc(g, 2) + flure(g)
    if g == 1:
        # each stair leads straight out: a protected passage below it with smoke doors to corridor and hall
        ausgang = dict(belag="BWS", decke="MF", tuer="RS", seite="W", extra=[("O", "RS", "hi")])
        r += [raum("Ausgang Treppenhaus 1", AX[3] - MODUL, AX[3], 0, AX[2], **ausgang),
              raum("Poststelle", AX[2], AX[2] + MODUL, 0, AX[1], seite="N"),
              raum("Eingangshalle", AX[3], AX[6], 0, AX[3], "BWS", "MF", None),
              raum("Büro 2P", AX[6], AX[7], 0, AX[1], seite="N")]
        nord = reihe(AX[2], 0, AX[1], [("Büro 2P", 2), ("Büro 1P", 1), ("Büro 1P", 1), ("Büro 2P", 2), ("Büro 1P", 1),
                                        ("Büro 1P", 1)], "N")
        nord.append(raum("Ausgang Treppenhaus 2", AX[6], AX[6] + MODUL, 0, AX[2], **ausgang))   # below stair 2
        nord.append(raum("Büro 1P", AX[6] + MODUL, AX[7], 0, AX[1], seite="N"))
        r += fluegel(nord, "N")
        r += fluegel(innen([("Besprechung", 2, dict(belag="TEP", decke="MF", tuer="T3", glas=False)),
                            ("Büro 1P", 1), ("Büro 1P", 1), ("Büro 2P", 2)]), "N")
        kon = dict(belag="TEP", decke="MF", tuer="T3", glas=False)
        r += fluegel(aussen(AUSSEN_QUER), "W") + fluegel(innen([("Konferenz 1", 3, kon), ("Konferenz 2", 3, kon)]), "W")
        r += fluegel(aussen(AUSSEN_QUER), "O") + fluegel(innen([("Konferenz 3", 3, kon), ("Büro 1P", 1), ("Büro 2P", 2)]), "O")
        return r
    r += fluegel(aussen(), "S") + fluegel(innen(), "S")
    r += fluegel(aussen(), "N") + fluegel(innen([("Besprechung", 2, dict(belag="TEP", decke="MF", tuer="T3", glas=False)),
                                                 ("Büro 1P", 1), ("Büro 1P", 1), ("Büro 2P", 2)]), "N")
    r += fluegel(aussen(AUSSEN_QUER), "W") + fluegel(innen(), "W")
    r += fluegel(aussen(AUSSEN_QUER), "O") + fluegel(innen(), "O")
    return r


# ---------------------------------------------------------------- façade, doors, structure
FASSADEN = [  # (name, axis of the line, value, from, to, outward sign, courtyard)
    ("S", "y", 0.0, 0.0, L, -1, False), ("N", "y", B, 0.0, L, 1, False),
    ("W", "x", 0.0, 0.0, B, -1, False), ("O", "x", L, 0.0, B, 1, False),
    ("Hof S", "y", HOF[0], HOF[0], HOF[1], 1, True), ("Hof N", "y", HOF[1], HOF[0], HOF[1], -1, True),
    ("Hof W", "x", HOF[0], HOF[0], HOF[1], 1, True), ("Hof O", "x", HOF[1], HOF[0], HOF[1], -1, True)]


def raum_bei(rr, x, y):
    for r in rr:
        if r["x0"] < x < r["x1"] and r["y0"] < y < r["y1"]:
            return r
    return None


def fenster(g: int, rr=None):
    """Façade elements (the curtain wall takes the place of windows): one per 2,70 m module and storey.
    Dicts with seite, a (axis), v (value), s0, s1, typ, raum, hof, sonnenschutz, band (precast band in front)."""
    if g == 0:
        return []                               # basement: below ground, no façade
    rr = raeume(g) if rr is None else rr
    out = []
    for seite, a, v, lo, hi, sg, hof in FASSADEN:
        for i in range(round((hi - lo) / MODUL)):
            s0, s1 = lo + i * MODUL, lo + (i + 1) * MODUL
            sm, d = (s0 + s1) / 2, v - sg * 0.5
            r = raum_bei(rr, sm, d) if a == "y" else raum_bei(rr, d, sm)
            n = r["name"] if r else "?"
            if n == "Eingangshalle":
                if hof:
                    typ = "FT" if abs(sm - (L / 2 + MODUL / 2)) < 0.01 else "FH"     # door to the courtyard
                else:
                    typ = "FE" if abs(sm - L / 2) < MODUL else "FH"                  # main entrance, two modules
            elif n.startswith("Ausgang"):
                typ = "FT"
            elif n.startswith("WC"):
                typ = "FS"
            else:
                typ = "FA"
            # ANNAHME: sun protection only outside (the plan names the outer façades); in the courtyard only if
            # SONNENSCHUTZ_HOF (still open)
            out.append(dict(seite=seite, a=a, v=v, s0=round(s0, 2), s1=round(s1, 2), typ=typ, raum=n, r=r, hof=hof,
                            sonnenschutz=((SONNENSCHUTZ_HOF or not hof) and typ in ("FA", "FH")),
                            band=typ in ("FA", "FS")))
    return out


def _kante(r, s):
    return {"S": ("y", r["y0"], r["x0"], r["x1"]), "N": ("y", r["y1"], r["x0"], r["x1"]),
            "W": ("x", r["x0"], r["y0"], r["y1"]), "O": ("x", r["x1"], r["y0"], r["y1"])}[s]


def nachbarn(r, s, rr):
    a, v, lo, hi = _kante(r, s)
    out = []
    for q in rr:
        if q is r:
            continue
        _, v2, lo2, hi2 = _kante(q, GEGEN[s])
        if abs(v - v2) < 1e-6 and min(hi, hi2) - max(lo, lo2) > 0.5:
            out.append((q, max(lo, lo2), min(hi, hi2)))
    return out


def tueren(g: int, rr=None):
    """Doors of the rooms: dicts with x, y, seite (side of the room), typ, raum, nach (room on the other side).
    The door sits on the longest shared edge with a circulation room; in a module's middle."""
    rr = raeume(g) if rr is None else rr
    out = []
    for r in rr:
        for s, typ, lage in r["tueren"]:
            nb = nachbarn(r, s, rr)
            nb.sort(key=lambda t: (t[0]["name"].startswith(UMLAUF), t[2] - t[1]), reverse=True)
            a, v, lo, hi = _kante(r, s)
            q, o0, o1 = nb[0] if nb else (None, lo, hi)
            if lage == "lo":
                pos = o0 + 0.65
            elif lage == "hi":
                pos = o1 - 0.65
            else:
                pos = (o0 + o1) / 2 if o1 - o0 <= MODUL + 0.1 else o0 + MODUL / 2
            x, y = (pos, v) if a == "y" else (v, pos)
            out.append(dict(x=round(x, 3), y=round(y, 3), seite=s, typ=typ, raum=r, nach=q))
    return out


def stuetzen(g: int):
    """Columns at the axis crossings: precast from the EG up, cast-in-place in the UG.
    (x, y, 'aussen' | 'innen'). No column where a core wall stands."""
    kerne = [(AX[2], AX[3]), (AX[6], AX[7])]
    out = []
    for x in AX:
        for y in AX:
            if any(k0 <= x <= k1 and k0 <= y <= k1 for k0, k1 in kerne):
                continue
            rand = x in (0.0, L) or y in (0.0, B)
            im_hof = HOF[0] < x < HOF[1] and HOF[0] < y < HOF[1]
            hofrand = HOF[0] <= x <= HOF[1] and HOF[0] <= y <= HOF[1] and not im_hof
            if g == 0:
                if not rand:                    # UG: the outer wall carries, columns everywhere inside
                    out.append((x, y, "innen"))
            elif not im_hof:
                out.append((x, y, "aussen" if rand or hofrand else "innen"))
    return out


_K = [(AX[2], AX[2], AX[2], AX[3]), (AX[2], AX[3], AX[3], AX[3]), (AX[3], AX[2], AX[3], AX[3]),   # core 1: W, N, E
      (AX[3] - MODUL, AX[2], AX[3], AX[2]),                                                    # S, at the stair only
      (AX[2] + MODUL, AX[2], AX[2] + MODUL, AX[3]), (AX[2], AX[2] + MODUL, AX[2] + MODUL, AX[2] + MODUL)]  # lift | stair
STB_WAENDE = _K + [tuple(round(L - v, 2) for v in w) for w in _K]                             # core 2 turned by 180°


def unterzuege():
    """Precast beams along the four axis lines of each wing, one per span (5,40 or 2,70 m), per slab level.
    South and north wings run through the corners. (x0, y0, x1, y1)."""
    out = []
    linien = [AX[0], AX[1], AX[2], AX[3]]
    kern = lambda x0, x1, y: (AX[2] <= x0 and x1 <= AX[3] and y in (AX[2], AX[3])) or \
        (AX[6] <= x0 and x1 <= AX[7] and y in (AX[6], AX[7]))
    for y in linien + [L - v for v in linien]:                       # south and north wing, along x
        for i in range(len(AX) - 1):
            if not kern(AX[i], AX[i + 1], round(y, 2)):
                out.append((AX[i], round(y, 2), AX[i + 1], round(y, 2)))
    for x in linien + [L - v for v in linien]:                       # west and east wing, along y
        for j in range(3, 6):
            out.append((round(x, 2), AX[j], round(x, 2), AX[j + 1]))
    return out


def deckenplatten():
    """Precast slab panels 2,70 m wide spanning 5,40 / 2,70 / 5,40 m across the wing, per slab level.
    The two core squares are cast in place. (x0, x1, y0, y1)."""
    out = []
    spannen = [(AX[0], AX[1]), (AX[1], AX[2]), (AX[2], AX[3])]
    kern = lambda x0, y0: (AX[2] <= x0 < AX[3] and AX[2] <= y0 < AX[3]) or (AX[6] <= x0 < AX[7] and AX[6] <= y0 < AX[7])
    for y0, y1 in spannen + [(L - b, L - a) for a, b in spannen]:   # south and north, panels side by side in x
        for i in range(round(L / MODUL)):
            x0 = round(i * MODUL, 2)
            if not kern(x0, y0):
                out.append((x0, round(x0 + MODUL, 2), round(y0, 2), round(y1, 2)))
    for x0, x1 in spannen + [(L - b, L - a) for a, b in spannen]:   # west and east, between the courtyard corners
        for j in range(round((HOF[1] - HOF[0]) / MODUL)):
            y0 = round(HOF[0] + j * MODUL, 2)
            out.append((round(x0, 2), round(x1, 2), y0, round(y0 + MODUL, 2)))
    return out


def einbauten(g: int, rr=None):
    """Built-in furniture (Tischler, KG 381): (name, x0, x1, y0, y1).
    The Sauberlaufmatte is listed for its place only; it is a floor covering (KG 353)."""
    if g == 0:
        return []
    rr = raeume(g) if rr is None else rr
    e = []
    for r in rr:
        if r["name"] == "Teeküche":                                   # along the wall away from the door side
            if r["y1"] - r["y0"] > r["x1"] - r["x0"]:
                e.append(("Küchenzeile", r["x0"] + 0.05, r["x0"] + 0.65, r["y0"] + 1.3, r["y1"] - 1.3))
            else:
                e.append(("Küchenzeile", r["x0"] + 1.3, r["x1"] - 1.3, r["y0"] + 0.05, r["y0"] + 0.65))
    if g == 1:
        e += [("Empfangstresen", 24.9, 27.9, 9.4, 10.2), ("Garderobe", 29.1, 29.65, 9.0, 12.6),
              ("Sauberlaufmatte", 19.6, 25.3, 0.2, 2.2)]
    return e


VORWAND = 0.42                                # ANNAHME (W6): depth of the installation wall zone from the axis, flush with the
                                              # masonry of the WC shaft (rohbau: clear shaft 0,60 wide on the axis + 11,5 cm walls)


def vorwaende(rr):
    """Installation wall zones (Trockenbau, KG 345) in the WCs: (raum, x0, x1, y0, y1), VORWAND deep along the
    side a WC shares with the other WC (the shaft sits in that wall), the full length of the room. The shaft
    takes the zone at one end; the installation wall fills the rest, so its face continues the shaft's face.
    The installation wall stands on the raw slab inside this zone; screed and floor tiles stop at its face
    (lesson of Ziegelhof W2, where they ran under it). ausbau builds in it, belaege leaves it free."""
    wcs = [r for r in rr if r["name"].startswith("WC")]
    out = []
    for r in wcs:
        for o in wcs:
            if o is r or min(r["y1"], o["y1"]) - max(r["y0"], o["y0"]) < 0.5:
                continue
            if abs(r["x1"] - o["x0"]) < 1e-6:
                out.append((r, round(r["x1"] - VORWAND, 3), r["x1"], r["y0"], r["y1"]))
            elif abs(r["x0"] - o["x1"]) < 1e-6:
                out.append((r, r["x0"], round(r["x0"] + VORWAND, 3), r["y0"], r["y1"]))
    return out


def segel(rr):
    """Acoustic panels 2,40 × 1,20 m under the painted slab of the rooms with decke "AKS": two per façade
    module, at 1,00 and 3,50 m from the façade, as in Ziegelhof. (x0, x1, y0, y1).
    ANNAHME: a room with façade on two sides (corner offices) takes its panels along the longer one."""
    out = []
    for r in rr:
        if r["decke"] != "AKS":
            continue
        seiten = []
        for s in "SNWO":
            a, v, lo, hi = _kante(r, s)
            for name, a2, v2, lo2, hi2, sg, hof in FASSADEN:
                aussen = {"S": -1, "W": -1, "N": 1, "O": 1}[s]          # the room's outward direction on side s
                if a2 == a and abs(v2 - v) < 1e-6 and sg == aussen and lo2 - 1e-6 <= lo and hi <= hi2 + 1e-6:
                    seiten.append((hi - lo, -"SNWO".index(s), s))
        if not seiten:
            continue
        _, _, s = max(seiten)
        a, v, lo, hi = _kante(r, s)
        innen = {"S": 1, "W": 1, "N": -1, "O": -1}[s]
        for i in range(round((hi - lo) / MODUL)):
            m = lo + MODUL * (i + 0.5)
            for t in (1.0, 3.5):
                q0, q1 = sorted((v + innen * t, v + innen * (t + 1.2)))
                out.append((m - 1.2, m + 1.2, q0, q1) if a == "y" else (q0, q1, m - 1.2, m + 1.2))
    return [tuple(round(c, 3) for c in p) for p in out]


def unter_hof(r) -> bool:
    """True for a basement room under the courtyard (its slab is the lower courtyard slab)."""
    return HOF[0] - 1e-6 <= r["x0"] and r["x1"] <= HOF[1] + 1e-6 and HOF[0] - 1e-6 <= r["y0"] and r["y1"] <= HOF[1] + 1e-6


def decke_uk(g: int, r=None) -> float:
    """Underside of the slab above storey g (absolute z): the next storey's FFB minus AUFBAU and DECKE; over the
    2. OG the roof slab, whose top lies AUFBAU below OK_DACH_FERTIG (as the gate 1 section draws it);
    over a basement room under the courtyard the courtyard slab (HOF_OK − HOF_AUFBAU − HOF_DECKE)."""
    if g == 0 and r is not None and unter_hof(r):
        return round(HOF_OK - HOF_AUFBAU - HOF_DECKE, 3)
    oben = GESCHOSSE[g + 1][2] if g + 1 < len(GESCHOSSE) else OK_DACH_FERTIG
    return round(oben - AUFBAU - DECKE, 3)


# ---------------------------------------------------------------- escape routes
def fluchtwege(g: int, rr):
    """Walking distance from the farthest corner of every room to the next stair door (UG, OG) or
    exit to the outside (EG). Straight lines inside a room and inside each corridor rectangle,
    shortest path over the rectangle corners (Dijkstra). Returns {room id: (metres, target)}."""
    geh = [r for r in rr if r["name"].startswith(UMLAUF)]
    gid = {id(r): i for i, r in enumerate(geh)}
    knoten = {i: set() for i in range(len(geh))}
    nullkanten = []

    def drin(r, x, y):
        return r["x0"] - 1e-6 <= x <= r["x1"] + 1e-6 and r["y0"] - 1e-6 <= y <= r["y1"] + 1e-6

    for i, r in enumerate(geh):
        for p in ((r["x0"], r["y0"]), (r["x1"], r["y0"]), (r["x0"], r["y1"]), (r["x1"], r["y1"])):
            knoten[i].add(p)
    for i, a in enumerate(geh):                 # open joints between circulation rooms
        for j, b in enumerate(geh):
            if j <= i or not (a["name"].startswith(OFFEN) and b["name"].startswith(OFFEN)):
                continue
            for s in "SNWO":
                for q, o0, o1 in nachbarn(a, s, [b]):
                    ax, v, _, _ = _kante(a, s)
                    for t in (o0, o1, (o0 + o1) / 2):
                        p = (t, v) if ax == "y" else (v, t)
                        knoten[i].add(p), knoten[j].add(p)
                        nullkanten.append(((i, p), (j, p)))
    ziele, quellen = [], []
    for t in tueren(g, rr):
        p, r, q = (t["x"], t["y"]), t["raum"], t["nach"]
        if q is None or id(q) not in gid:
            continue
        j = gid[id(q)]
        knoten[j].add(p)
        if id(r) in gid:                        # a door between two circulation rooms (exit passage)
            knoten[gid[id(r)]].add(p)
            nullkanten.append(((gid[id(r)], p), (j, p)))
        elif r["name"].startswith("Treppenhaus") and g != 1:
            ziele.append(((j, p), r["name"]))
        else:
            quellen.append((r, (j, p)))
    if g == 1:                                  # EG: doors of the façade that lead outside (not to the courtyard)
        for e in fenster(g, rr):
            if e["typ"] in ("FT", "FE") and not e["hof"]:
                sm = (e["s0"] + e["s1"]) / 2
                p = (sm, e["v"]) if e["a"] == "y" else (e["v"], sm)
                for i, r in enumerate(geh):
                    if drin(r, *p):
                        knoten[i].add(p)
                        ziele.append(((i, p), "Ausgang " + e["seite"]))
    nb = {}
    for i, pts in knoten.items():
        pts = list(pts)
        for p in pts:
            for q in pts:
                if p != q:
                    nb.setdefault((i, p), []).append(((i, q), math.dist(p, q)))
    for u, w in nullkanten:
        nb.setdefault(u, []).append((w, 0.0))
        nb.setdefault(w, []).append((u, 0.0))
    dist, ziel_von, heap = {}, {}, []
    for k, name in ziele:
        dist[k], ziel_von[k] = 0.0, name
        heapq.heappush(heap, (0.0, k))
    while heap:
        d, u = heapq.heappop(heap)
        if d > dist.get(u, 1e9):
            continue
        for w, c in nb.get(u, []):
            if d + c < dist.get(w, 1e9):
                dist[w], ziel_von[w] = d + c, ziel_von[u]
                heapq.heappush(heap, (d + c, w))
    out = {}
    for r, k in quellen:
        p = k[1]
        innen_m = max(math.dist(p, c) for c in ((r["x0"], r["y0"]), (r["x1"], r["y0"]), (r["x0"], r["y1"]), (r["x1"], r["y1"])))
        if k in dist:
            v = innen_m + dist[k]
            if id(r) not in out or v < out[id(r)][0]:
                out[id(r)] = (v, ziel_von[k], r)
    return out


# ---------------------------------------------------------------- catalogue
# (Vergabeeinheit, elements in this building, cost groups after DIN 276:2018-12, units);
# an empty Vergabeeinheit continues the row above. Started from KATALOG of Ziegelhof.
KATALOG = [
    ("Erdarbeiten (DIN 18300)", "Baugrube des Untergeschosses als ein Körper (das ganze Quadrat, auch unter dem Hof); Verfüllen des Arbeitsraums", "311", "m³"),
    ("Betonarbeiten (DIN 18331)", "Streifenfundamente unter den UG-Außenwänden und den Kernen, Einzelfundamente unter den UG-Stützen, Bodenplatte", "322", "m³"),
    ("", "Stützen im UG unter dem Raster (Ortbeton)", "343", "m³"),
    ("", "UG-Außenwände / tragende UG-Innenwände und die Wände der beiden Kerne vom UG bis zum 2. OG", "331 / 341", "m²"),
    ("", "Decke über dem UG mit der tieferliegenden Hofdecke; Deckenfelder in den Kernen; Treppenpodeste", "351", "m³, St"),
    ("Betonarbeiten, Fertigteile (DIN 18331)", "Fertigteilstützen in der Fassadenebene / innen (EG bis 2. OG); Unterzüge in den vier Achslinien jedes Flügels; Deckenplatten 2,70 m breit; Treppenläufe", "333 / 343, 351", "St"),
    ("", "Dachplatten über dem 2. OG; Attika-Fertigteile außen und zum Hof", "361", "St"),
    ("Mauerarbeiten (DIN 18330)", "Schachtwände an den WCs; nichttragende Trennwände zwischen den Räumen im UG (ANNAHME)", "342", "m²"),
    ("Abdichtungsarbeiten (DIN 18336)", "Abdichtung auf der Bodenplatte; Abdichtung und Perimeterdämmung der UG-Außenwände", "325, 335", "m²"),
    ("Dachabdichtungsarbeiten (DIN 18338)", "Wärmedämmung und Abdichtung des Flachdachs und der Hofdecke; Dachausstieg über Treppe 1; Rauchabzug über beiden Treppen", "363, 362", "m², St"),
    ("Landschaftsbauarbeiten, Dachbegrünung (DIN 18320)", "Hof: Wurzelschutz, Dränschicht, Substrat, Bepflanzung, Plattenstreifen entlang der Hoffassaden; Dach: extensive Begrünung nur nach Freigabe", "363", "m²"),
    ("Klempnerarbeiten (DIN 18339)", "Attika-Abdeckung außen und zum Hof", "363", "m"),
    ("Gerüstarbeiten (DIN 18451)", "aus der Fassadenfläche abgeleitet, kein Element", "392", "m²"),
    ("Fassade, Metallbau (DIN 18360, Verglasung DIN 18361)", "Fassadenelemente aus Stahl und Glas, 2,70 m breit, geschosshoch: Regelelemente, Hallenelemente, Eingang, Türelemente (Ausgänge, Hof)", "337", "St, m²"),
    ("Betonfertigteile Fassade (DIN 18331 oder DIN 18351)", "Brüstungsband-Platten vor Deckenrand und Brüstung, eine je Regelelement und Geschoss", "335", "St"),
    ("Sonnenschutz (DIN 18358)", "außenliegender Raffstore je Element der Außenfassade (Regel- und Hallenelemente)", "338", "St"),
    ("Putz- und Stuckarbeiten (DIN 18350)", "Innenputz auf den Ortbetonwänden der Kerne und der Treppenräume (ANNAHME)", "345", "m²"),
    ("Trockenbauarbeiten (DIN 18340)", "Flurwände und Raumtrennwände ab EG (zwei Typen), Installationswände in den WCs, Schachtbekleidungen", "342, 345", "m²"),
    ("", "Akustik-Unterdecken Mineralfaser (Flure, Konferenz, Besprechung, Halle, Teeküchen); Akustiksegel unter der Decke in den Büros; Gipskarton-Unterdecken (WCs)", "354", "m², St"),
    ("Glastrennwände (DIN 18360 / DIN 18361)", "verglaste Flurwände der Büros zum Hof, mit Ganzglastür", "346, 344", "m², St"),
    ("Estricharbeiten (DIN 18353)", "schwimmender Estrich je Raum ab EG; Estrich auf der Bodenplatte im UG", "353, 324 (UG)", "m²"),
    ("Fliesen- und Plattenarbeiten (DIN 18352)", "Boden- und Wandfliesen in den WCs und Putzräumen, Fliesensockel", "353, 345", "m², m"),
    ("Betonwerksteinarbeiten (DIN 18333)", "Stufen- und Podestbeläge beider Treppen; Boden der Eingangshalle und der Ausgänge", "353, 324 (UG)", "St, m²"),
    ("Bodenbelagarbeiten (DIN 18365)", "Linoleum (Büros, Flure), Teppich (Konferenz, Besprechung), Sauberlaufmatte, Sockelleisten", "353", "m², m"),
    ("Tischlerarbeiten (DIN 18355)", "Innentüren T1, T2, T3 mit Zargen", "344", "St"),
    ("", "Teeküchen, Empfangstresen, Garderobe", "381", "St, m"),
    ("Metallbauarbeiten (DIN 18360)", "Treppengeländer und Handläufe; Türen T30-RS zu den Treppenräumen; Rauchschutztüren in den Fluren; Stahltüren im UG", "359, 344", "m, St"),
    ("Maler- und Lackierarbeiten (DIN 18363)", "Wandanstrich je Raumseite; Anstrich von Deckenuntersicht und Unterzügen in Büros und UG; Bodenbeschichtung im UG", "345, 354, 324", "m²"),
    ("Heizung (DIN 18380)", "ein Heizkörper je Regelelement eines Büros (ANNAHME); Hauptleitungen im Flur", "423, 422", "St, m"),
    ("Sanitär (DIN 18381)", "WCs, Waschtische, Urinale", "412", "St"),
    ("Lüftung (DIN 18379)", "Kanäle in der Flurdecke; Auslässe in WCs, Konferenz- und Besprechungsräumen", "431", "m, St"),
    ("Elektro (DIN 18382)", "Kabeltrassen in der Flurdecke; Leuchten je Raum", "444, 445", "m, St"),
    ("Aufzug (DIN 18385)", "ein Aufzug, vier Haltestellen (UG bis 2. OG)", "461", "St"),
]
KATALOG_NEU = {"Betonarbeiten, Fertigteile (DIN 18331)", "Landschaftsbauarbeiten, Dachbegrünung (DIN 18320)",
               "Fassade, Metallbau (DIN 18360, Verglasung DIN 18361)", "Betonfertigteile Fassade (DIN 18331 oder DIN 18351)",
               "Sonnenschutz (DIN 18358)", "Glastrennwände (DIN 18360 / DIN 18361)"}
KATALOG_GEAENDERT = {"Dachabdichtungsarbeiten (DIN 18338)", "Mauerarbeiten (DIN 18330)", "Klempnerarbeiten (DIN 18339)",
                     "Putz- und Stuckarbeiten (DIN 18350)", "Metallbauarbeiten (DIN 18360)", "Betonarbeiten (DIN 18331)"}
KATALOG_ENTFAELLT = [("Fenster (DIN 18360, 18361)", "die Elementfassade ersetzt die Fenster"),
                     ("Rollladenarbeiten (DIN 18358)", "heißt hier Sonnenschutz, gleiche ATV, neue Zeile"),
                     ("Wärmedämm-Verbundsystem (DIN 18345)", "keine verputzte Außenwand"),
                     ("Mauerarbeiten: Ausfachung der Außenwände", "keine gemauerte Außenwand"),
                     ("Klempnerarbeiten: Fensterbänke außen", "gehören zum Fassadenelement")]

# names of the cost groups after DIN 276:2018-12, written from memory (to be checked)
KG_NAMEN = {"311": "Herstellung (Baugrube)", "322": "Flachgründungen und Bodenplatten", "324": "Gründungsbeläge",
            "325": "Abdichtungen und Bekleidungen", "331": "Tragende Außenwände", "333": "Außenstützen",
            "335": "Außenwandbekleidungen, außen", "337": "Elementierte Außenwandkonstruktionen",
            "338": "Lichtschutz zur KG 330", "341": "Tragende Innenwände", "342": "Nichttragende Innenwände",
            "343": "Innenstützen", "344": "Innenwandöffnungen", "345": "Innenwandbekleidungen",
            "346": "Elementierte Innenwandkonstruktionen", "351": "Deckenkonstruktionen", "353": "Deckenbeläge",
            "354": "Deckenbekleidungen", "359": "Sonstiges zur KG 350", "361": "Dachkonstruktionen",
            "362": "Dachöffnungen", "363": "Dachbeläge", "381": "Allgemeine Einbauten", "392": "Gerüste",
            "412": "Wasseranlagen", "422": "Wärmeverteilnetze", "423": "Raumheizflächen", "431": "Lüftungsanlagen",
            "444": "Niederspannungsinstallationsanlagen", "445": "Beleuchtungsanlagen", "461": "Aufzugsanlagen"}

# cost group -> elements -> Vergabeeinheiten (short names: the start of the Vergabeeinheit up to the bracket)
KG_ELEMENTE = [
    ("311", "Baugrube", ["Erdarbeiten"]),
    ("322", "Fundamente, Bodenplatte", ["Betonarbeiten"]),
    ("324", "Estrich, Treppenbelag und Bodenbeschichtung auf der Bodenplatte (UG)", ["Estricharbeiten", "Betonwerksteinarbeiten", "Maler- und Lackierarbeiten"]),
    ("325", "Abdichtung auf der Bodenplatte", ["Abdichtungsarbeiten"]),
    ("331", "UG-Außenwände", ["Betonarbeiten"]),
    ("333", "Fertigteilstützen in der Fassadenebene", ["Betonarbeiten, Fertigteile"]),
    ("335", "Brüstungsband-Platten; Perimeterdämmung der UG-Wände", ["Betonfertigteile Fassade", "Abdichtungsarbeiten"]),
    ("337", "Fassadenelemente (Regel, Halle, Eingang, Türen)", ["Fassade, Metallbau"]),
    ("338", "Raffstores außen", ["Sonnenschutz"]),
    ("341", "tragende UG-Innenwände, Kernwände", ["Betonarbeiten"]),
    ("342", "Flur- und Trennwände, Schachtwände, Trennwände UG", ["Trockenbauarbeiten", "Mauerarbeiten"]),
    ("343", "Stützen UG (Ortbeton), Fertigteilstützen innen", ["Betonarbeiten", "Betonarbeiten, Fertigteile"]),
    ("344", "Innentüren, Türen T30-RS und RS, Stahltüren UG, Ganzglastüren", ["Tischlerarbeiten", "Metallbauarbeiten", "Glastrennwände"]),
    ("345", "Wandanstrich, Wandfliesen, Installationswände, Putz in den Kernen", ["Maler- und Lackierarbeiten", "Fliesen- und Plattenarbeiten", "Trockenbauarbeiten", "Putz- und Stuckarbeiten"]),
    ("346", "Glastrennwände zum Flur", ["Glastrennwände"]),
    ("351", "Decke über UG, Kerndecken, Podeste, Unterzüge, Deckenplatten, Treppenläufe", ["Betonarbeiten", "Betonarbeiten, Fertigteile"]),
    ("353", "Estrich, Linoleum, Teppich, Fliesen, Betonwerkstein", ["Estricharbeiten", "Bodenbelagarbeiten", "Fliesen- und Plattenarbeiten", "Betonwerksteinarbeiten"]),
    ("354", "Unterdecken, Akustiksegel, Deckenanstrich", ["Trockenbauarbeiten", "Maler- und Lackierarbeiten"]),
    ("359", "Treppengeländer, Handläufe", ["Metallbauarbeiten"]),
    ("361", "Dachplatten, Attika-Fertigteile", ["Betonarbeiten, Fertigteile"]),
    ("362", "Dachausstieg, Rauchabzug", ["Dachabdichtungsarbeiten"]),
    ("363", "Dämmung und Abdichtung (Dach, Hofdecke), Hofbegrünung, Attika-Abdeckung", ["Dachabdichtungsarbeiten", "Landschaftsbauarbeiten, Dachbegrünung", "Klempnerarbeiten"]),
    ("381", "Teeküchen, Empfangstresen, Garderobe", ["Tischlerarbeiten"]),
    ("392", "Gerüst", ["Gerüstarbeiten"]),
    ("412", "WCs, Waschtische, Urinale", ["Sanitär"]),
    ("422", "Hauptleitungen Heizung", ["Heizung"]),
    ("423", "Heizkörper", ["Heizung"]),
    ("431", "Lüftungskanäle und Auslässe", ["Lüftung"]),
    ("444", "Kabeltrassen", ["Elektro"]),
    ("445", "Leuchten", ["Elektro"]),
    ("461", "Aufzug", ["Aufzug"]),
]


def katalog_zeilen():
    """KATALOG with the Vergabeeinheit filled in on continuation rows and the status (neu, geändert, '')."""
    out, ve = [], ""
    for v, e, kg, einheit in KATALOG:
        ve = v or ve
        st = "neu" if ve in KATALOG_NEU else ("geändert" if ve in KATALOG_GEAENDERT else "")
        out.append((v, ve, e, kg, einheit, st))
    return out


def kurz(ve):
    return ve.split(" (")[0]


def pruefe_katalog():
    """Every pair (KG, Vergabeeinheit) of KG_ELEMENTE must appear in KATALOG, and every KG in KATALOG in KG_ELEMENTE."""
    fehler = []
    paare = set()
    for _, ve, _, kg, _, _ in katalog_zeilen():
        for n in re.findall(r"\d{3}", kg):
            paare.add((n, kurz(ve)))
    genannt = set()
    for kg, _, ves in KG_ELEMENTE:
        if kg not in KG_NAMEN:
            fehler.append(f"KG {kg} hat keinen Namen")
        for v in ves:
            genannt.add((kg, v))
            if (kg, v) not in paare:
                fehler.append(f"KG {kg} / {v} steht nicht im Katalog")
    for p in sorted(paare - genannt):
        fehler.append(f"KG {p[0]} / {p[1]} fehlt in der KG-Tabelle")
    return fehler


# ---------------------------------------------------------------- counts for scripts/pruefen.py
FENSTER_WORT = "Fassadenelemente"            # how scripts/pruefen.py names the façade elements per type


def sollzahlen() -> dict:
    """What the model must hold, for ``scripts/pruefen.py``: rooms, façade elements and doors per type
    (with the smoke doors across the corridors, two-leaf, one each), acoustic panels, columns (cast in
    place in the UG, precast above), precast beams (three slab levels: over EG, 1. OG, 2. OG) and precast
    slab panels (over EG and 1. OG, and the roof panels over the 2. OG)."""
    soll: dict = {}

    def plus(k, n=1):
        soll[k] = soll.get(k, 0) + n
    for g in range(len(GESCHOSSE)):
        rr = raeume(g)
        plus("Räume", len(rr))
        for e in fenster(g, rr):
            plus(f"{FENSTER_WORT} {e['typ']}")
        for t in tueren(g, rr):
            plus(f"Türen {t['typ']}")
        plus("Türen RS", len(rauchtueren(g)))
        plus("Akustiksegel", len(segel(rr)))
        plus("Stützen", len(stuetzen(g)))
    oben = len(GESCHOSSE) - 1
    soll["Unterzüge"] = len(unterzuege()) * oben
    soll["Deckenplatten"] = len(deckenplatten()) * oben
    return soll


# ---------------------------------------------------------------- checks
def de(v, n=2):
    """A number with a decimal comma, for the check texts."""
    return f"{v:,.{n}f}".replace(",", " ").replace(".", ",")


def flaeche(r):
    return (r["x1"] - r["x0"]) * (r["y1"] - r["y0"])


def bgf(g):
    """Gross floor area on the axes: the UG is the whole square, the storeys above the ring."""
    return L * B if g == 0 else L * B - (HOF[1] - HOF[0]) ** 2


def pruefungen():
    """Checks of the proposal and of the rooms. (text, ok)."""
    out = [(f"Flügeltiefe {de(FELD)} + {de(FLUR)} + {de(FELD)} = {de(FLUEGEL)} m", abs(FLUEGEL - 13.50) < 1e-9),
           (f"Hof {de(L)} − 2 × {de(FLUEGEL)} = {de(HOF[1] - HOF[0])} m", abs(HOF[1] - HOF[0] - 16.20) < 1e-9),
           ("Alle Achsen liegen im Fassadenmodul 2,70 m", all(abs(a / MODUL - round(a / MODUL)) < 1e-9 for a in AX))]
    for g in range(len(GESCHOSSE)):
        rr = raeume(g)
        summe = sum(flaeche(r) for r in rr)
        ueber = [(a["name"], b["name"]) for i, a in enumerate(rr) for b in rr[i + 1:]
                 if min(a["x1"], b["x1"]) - max(a["x0"], b["x0"]) > 1e-6 and min(a["y1"], b["y1"]) - max(a["y0"], b["y0"]) > 1e-6]
        out.append((f"{GESCHOSSE[g][0]}: Räume decken die BGF ohne Lücke ({de(summe, 2)} = {de(bgf(g), 2)} m²)", abs(summe - bgf(g)) < 0.01))
        out.append((f"{GESCHOSSE[g][0]}: keine Räume überlappen" + (f" ({ueber[:3]})" if ueber else ""), not ueber))
        ohne = [t["raum"]["name"] for t in tueren(g, rr) if t["nach"] is None]
        out.append((f"{GESCHOSSE[g][0]}: jede Tür führt in einen Nachbarraum" + (f" (nicht: {ohne})" if ohne else ""), not ohne))
        if g:
            ff = fenster(g, rr)
            dunkel = [r["name"] for r in rr if r["name"].startswith(AUFENTHALT) and not any(e["r"] is r for e in ff)]
            out.append((f"{GESCHOSSE[g][0]}: jeder Aufenthaltsraum hat Fassade" + (f" (nicht: {dunkel})" if dunkel else ""), not dunkel))
            na = sum(1 for e in ff if not e["hof"])
            nh = sum(1 for e in ff if e["hof"])
            out.append((f"{GESCHOSSE[g][0]}: {na} Elemente außen (Plan: 64), {nh} zum Hof (Plan: 24)", na == 64 and nh == 24))
    for g in range(len(GESCHOSSE)):
        rr = raeume(g)
        fw = fluchtwege(g, rr)
        werte = [t for t in fw.values() if g == 0 or t[2]["name"].startswith(AUFENTHALT)]
        v, ziel, r = max(werte, key=lambda t: t[0])
        wer = "alle Räume" if g == 0 else "Aufenthaltsräume"
        out.append((f"{GESCHOSSE[g][0]}: Fluchtweg {wer} höchstens {de(v, 1)} m ({r['name']} → {ziel}); "
                    f"Grenze {de(FLUCHTWEG_GRENZE, 0)} m, Ziel {de(FLUCHTWEG_ZIEL, 0)} m", v <= FLUCHTWEG_GRENZE))
        fehlt = [t["raum"]["name"] for t in tueren(g, rr) if t["raum"]["name"].startswith(AUFENTHALT)
                 and id(t["raum"]) not in fw]
        treppen = sorted(r["name"] for r in rr if r["name"].startswith("Treppenhaus"))
        out.append((f"{GESCHOSSE[g][0]}: beide Treppenräume da, jeder Aufenthaltsraum hat einen Fluchtweg"
                    + (f" (nicht: {fehlt})" if fehlt else ""), treppen == ["Treppenhaus 1", "Treppenhaus 2"] and not fehlt))
    out.append(("Katalog und KG-Tabelle passen zusammen" + (": " + "; ".join(pruefe_katalog()) if pruefe_katalog() else ""),
                not pruefe_katalog()))
    return out

