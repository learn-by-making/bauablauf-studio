"""Kastanienhof, part D of round 4: the fit-out (Ausbau) without floors, ceilings and services.

Every room of the specification as an IfcSpace (``raum``); drywall from the EG up where rooms meet
and no core wall, masonry, column or curtain wall stands: corridor walls TW150 (every wall of a
circulation room) and room partitions TW100; the glazed partitions between the courtyard offices
with ``glas`` and the corridor, with their Ganzglastür GT; the walls with the two-leaf RS smoke
doors across the corridors (``S.rauchtueren``, also in the UG); installation walls in the zones of
``S.vorwaende``; inner plaster on the core and stair walls; doors of every type of ``S.tueren``
(T1, T2, T3 Tischler; T30, RS, ST Metallbau; GT Glastrennwand), in the drywall or in the openings
the shell cut; railings and wall handrails in both stairs (UG to 2. OG); built-in furniture; paint
per room side and on the slab undersides and the beams in the rooms with a painted ceiling.

Not here: screed, floor coverings, wall tiles, skirting, suspended ceilings and acoustic panels
(module ``belaege``), services (module ``tga``), the façade doors (module ``fassade``).

The pattern is Ziegelhof's ``ausbau.py`` (same Bauteilschlüssel and texts where the thing is the
same). Every number comes from ``spezifikation``; the places of core walls, shafts, stairs and
openings from ``rohbau``, beams and corbels from ``fertigteile``, the curtain wall zone from
``fassade`` (all read only). Sizes the specification does not give are marked ANNAHME.
"""

from __future__ import annotations

import contextlib
import io
import math

from ...detail import PSET_MENGEN
from ...detail import WANDTYPEN as DETAIL_WANDTYPEN
from ...modell import matrix
from . import fassade as F
from . import fertigteile as FT
from . import raum, raum_nummer
from . import rohbau as R
from . import spezifikation as S

FARBEN = {
    "Trockenbau": (0.80, 0.79, 0.75), "Putz": (0.90, 0.89, 0.86), "Tuer Holz": (0.62, 0.45, 0.28),
    "Tuer Stahl": (0.70, 0.22, 0.20), "Glastrennwand": (0.62, 0.80, 0.88), "Gelaender": (0.25, 0.25, 0.28),
    "Moebel": (0.78, 0.66, 0.50), "Farbe": (0.97, 0.96, 0.93),
}

# Bauteilschlüssel → (IFC class, predefined type, description, material, DIN 276 cost group)
BAUTEILE = {
    "TB-TW150": ("IfcWall", "PARTITIONING", "Flurwand Metallständer CW 100, beidseitig 2 × 12,5 mm GK, d=15 cm, EI 30",
                 "Trockenbau", "342"),
    "TB-TW100": ("IfcWall", "PARTITIONING", "Trennwand Metallständer CW 75, beidseitig 12,5 mm GK, d=10 cm",
                 "Trockenbau", "342"),
    # the specification puts the installation walls into KG 345 (S.vorwaende, KG_ELEMENTE); Ziegelhof had 342
    "TB-VW": ("IfcWall", "PARTITIONING", "Installationsvorwand Metallständer, 2 × 12,5 mm GK imprägniert, "
              "Installationszone d=37 cm, h=1,20 m", "Trockenbau", "345"),
    "GTW": ("IfcWall", "PARTITIONING", "Glastrennwand Aluminium-Rahmen, VSG, raumhoch bis Unterzug, d=10 cm",
            "Glastrennwand", "346"),
    "PU-I": ("IfcCovering", "CLADDING", "Innenputz Kalkgips 15 mm auf Innenwand", "Putz", "345"),
    "TI-T1": ("IfcDoor", "DOOR", S.TUEREN["T1"][0], "Tuer Holz", "344"),
    "TI-T2": ("IfcDoor", "DOOR", S.TUEREN["T2"][0], "Tuer Holz", "344"),
    "TI-T3": ("IfcDoor", "DOOR", S.TUEREN["T3"][0], "Tuer Holz", "344"),
    "TG-GT": ("IfcDoor", "DOOR", S.TUEREN["GT"][0], "Glastrennwand", "344"),
    "TS-T30": ("IfcDoor", "DOOR", S.TUEREN["T30"][0], "Tuer Stahl", "344"),
    "TS-RS": ("IfcDoor", "DOOR", S.TUEREN["RS"][0], "Tuer Stahl", "344"),
    "TS-ST": ("IfcDoor", "DOOR", S.TUEREN["ST"][0], "Tuer Stahl", "344"),
    "GEL": ("IfcRailing", "GUARDRAIL", "Treppengeländer Stahl, Füllstab, h=1,00 m", "Gelaender", "359"),
    "HL": ("IfcRailing", "HANDRAIL", "Wandhandlauf Stahl Ø 42 mm auf Wandhaltern, h=0,90 m", "Gelaender", "359"),
    "EB-KUE": ("IfcFurniture", "USERDEFINED", "Küchenzeile mit Unter- und Oberschränken, Arbeitsplatte", "Moebel",
               "381"),
    "EB-TRE": ("IfcFurniture", "USERDEFINED", "Empfangstresen mit erhöhter Front", "Moebel", "381"),
    "EB-GAR": ("IfcFurniture", "USERDEFINED", "Garderobe mit Stange und Hutablage", "Moebel", "381"),
    "MAL-A": ("IfcCovering", "CLADDING", "Dispersionsanstrich Wand, Innenseite Außenwand", "Farbe", "336"),
    "MAL-I": ("IfcCovering", "CLADDING", "Dispersionsanstrich Wand innen", "Farbe", "345"),
    "MAL-D": ("IfcCovering", "CEILING", "Dispersionsanstrich Deckenuntersicht (Rohdecke)", "Farbe", "354"),
    "MAL-U": ("IfcCovering", "CEILING", "Dispersionsanstrich Unterzug, Untersicht und Seiten", "Farbe", "354"),
}

KEYS, FFB = R.KEYS, R.FFB
L = S.L
TW150, TW100 = (round(sum(d for *_, d in DETAIL_WANDTYPEN[t][2]), 4) for t in ("TW150", "TW100"))

# --- assumptions (ANNAHME): sizes the specification does not give ----------------------------------
PUTZ = 0.015              # ANNAHME: inner plaster 15 mm (as Ziegelhof), only on the core and stair walls (KATALOG)
FARBE = 0.002             # paint layer (modelled 2 mm so it is visible)
TUER_H = R.TUER_HOEHE     # ANNAHME of rohbau: door height 2,135 m (DIN 18100); the widths are in S.TUEREN
SEITENTEIL = 0.50         # ANNAHME (as Ziegelhof): T3 glazed side panel 0,50 m, on the side of the room's middle
VW_H = 1.20               # coordinator W6: installation walls up to FFB + 1,20 m, on the raw slab
VORWAND_D = round(S.VORWAND - TW100 / 2, 3)   # from the zone's face to the face of the partition: 0,37 m
GEL_H, HL_H = 1.00, 0.90  # ANNAHME (as Ziegelhof): guard rail 1,00 m above the nosing line, handrail 0,90 m
HL_ABSTAND = 0.07         # ANNAHME: handrail axis 7 cm off the wall face (plaster + bracket)
# ANNAHME: the specification gives only the corridor's suspended ceiling (UNTERDECKE_FLUR); every suspended
# ceiling (MF, GK) is taken at that height: partitions between two such rooms and the wall paint end there.
UK_UNTERDECKE = S.UNTERDECKE_FLUR
GLAS_INNEN = F.GLAS[0]    # inner face of the curtain wall, 0,20 m outside the axis: partitions run up to it
RS_TUER = F.RS_ZWEIFLUEGLIG   # two-leaf smoke doors across the corridors, 2 × 1,135 × 2,135 m (fassade's ANNAHME)
GLAS_TRANSPARENZ = 0.35   # how the glazed partitions and glass doors are drawn
# ANNAHME: the precast columns stay fair-faced (not painted); paint stops at them.
# ANNAHME: the Garderobe of the specification reaches 2,5 cm into the hall's east wall (x1 29,65 against the
# wall face 29,625); it is set against the face, as deep as specified.

BRAND = {"T30": "EI2 30-C5-Sa", "ST": "EI2 30-C5", "RS": "S200-C5"}
TUER_KEY = {"T1": "TI-T1", "T2": "TI-T2", "T3": "TI-T3", "GT": "TG-GT", "T30": "TS-T30", "RS": "TS-RS", "ST": "TS-ST"}

WANDTYPEN = {
    "VW370": ("Installationsvorwand Metallständer mit Tragständern, 2 × 12,5 mm GKBI, Installationszone d=37 cm",
              "PARTITIONING", [("Gipskarton GKBI 2 × 12,5 mm", "gypsum", 0.025),
                               ("Installationsebene / CW 50", "insulation", round(VORWAND_D - 0.025, 3))],
              dict(tragend=False)),
    "GTW100": ("Glastrennwand Aluminium-Rahmen, VSG 2 × 8 mm, d=10 cm", "PARTITIONING",
               [("Glas VSG / Aluminiumrahmen", "glass", 0.10)], dict(tragend=False)),
}

BEFUNDE: list[str] = []


def roh(i: int) -> float:
    return FFB[i] - S.AUFBAU


def uk(i: int, r=None) -> float:
    return S.decke_uk(i, r)


# --- plan of the shell and the structure: footprints (x0, x1, y0, y1, kind) -------------------------
# kinds: AW basement outer wall, KERN core wall (plastered), MW masonry or concrete wall (painted),
# STZ column (left fair-faced), TB drywall, GL glazed partition.
class _Mitschrift:
    """Stands in for the builder when rohbau's functions are asked where its basement walls lie."""

    def __init__(self):
        self.waende = []

    def wand(self, schluessel, name, geschoss, a, e, z, hoehe, typ, seite=0, **kw):
        self.waende.append((a, e, typ, seite))


def _ug_waende() -> list[tuple]:
    """Footprints of the basement's courtyard-edge walls and masonry partitions, as rohbau builds them."""
    c = S.STUETZE / 2
    kw = [(-R.E, L + R.E, -R.E, R.E), (-R.E, L + R.E, L - R.E, L + R.E), (-R.E, R.E, -R.E, L + R.E),
          (L - R.E, L + R.E, -R.E, L + R.E)]
    _, ki = R.hofwaende(_Mitschrift())
    stz = [(x - c, x + c, y - c, y + c) for x, y, _ in S.stuetzen(0)]
    kern = [q for r in R.KERN_KOERPER for q in R.kerne_r(r)]
    m = _Mitschrift()
    with contextlib.redirect_stdout(io.StringIO()):
        R.trennwaende(m, kw + ki + stz + kern)
    dicke = {"MW175": 0.175, "MW115": 0.115}
    mw = []
    for a, e, typ, _ in m.waende:
        t = dicke[typ] / 2
        mw.append((min(a[0], e[0]) - (t if a[0] == e[0] else 0), max(a[0], e[0]) + (t if a[0] == e[0] else 0),
                   min(a[1], e[1]) - (t if a[1] == e[1] else 0), max(a[1], e[1]) + (t if a[1] == e[1] else 0)))
    return [(*q, "AW") for q in kw] + [(*q, "MW") for q in ki + mw]


def _grundriss(i: int) -> list[tuple]:
    c = S.STUETZE / 2
    out = [(*q, "KERN") for r in R.KERN_KOERPER for q in R.kerne_r(r)]
    out += [(x - c, x + c, y - c, y + c, "STZ") for x, y, _ in S.stuetzen(i)]
    if i == 0:
        out += _ug_waende()
    else:
        d = DETAIL_WANDTYPEN["MW115"][2][0][2]
        for x0, x1, y0, y1 in (R.WC_SCHACHT, R.dreh_r(R.WC_SCHACHT)):
            out.append((x0 - d, x1 + d, y0 - d, y1 + d, "MW"))
    return out


def _ueber(i: int) -> list[tuple]:
    """What hangs below the slab over storey i (EG up): precast beams (UZ) and the corbels under their ends
    (KON, at the columns and at the cores): (x0, x1, y0, y1, z bottom, z top, kind)."""
    if i == 0:
        return []
    o = uk(i)
    u = o - S.UNTERZUG[1]
    b2, c = S.UNTERZUG[0] / 2, S.STUETZE / 2
    kb, kh = FT.KONSOLE
    orte = {(round(x, 3), round(y, 3)) for x, y, _ in S.stuetzen(i)}
    out = []
    for x0, y0, x1, y1 in S.unterzuege():
        quer = y0 == y1
        out.append(((x0, x1, y0 - b2, y0 + b2) if quer else (x0 - b2, x0 + b2, y0, y1)) + (u, o, "UZ"))
        for p, q in (((x0, y0), (x1, y1)), ((x1, y1), (x0, y0))):
            if (round(p[0], 3), round(p[1], 3)) not in orte:
                continue
            k = 0 if quer else 1
            s = 1 if q[k] > p[k] else -1
            a0, a1 = sorted((p[k] + s * c, p[k] + s * (c + kb)))
            rect = (a0, a1, p[1] - c, p[1] + c) if quer else (p[0] - c, p[0] + c, a0, a1)
            out.append(rect + (u - kh, u, "KON"))
    kb_, kt, kh_ = R.KONSOLE
    for x in (R.A2, R.A3):
        r = (x - kb_ / 2, x + kb_ / 2, R.A3 + R.K, R.A3 + R.K + kt)
        for q in (r, R.dreh_r(r)):
            out.append(tuple(q) + (u - kh_, u, "KON"))
    return out


def _auf_fassade(o: str, c: float, p: float):
    """Outward sign if the point (on line o = c, at p) lies on a façade line, else 0."""
    x, y = (p, c) if o == "h" else (c, p)
    for _, a, v, lo, hi, sg, _ in S.FASSADEN:
        if a == "y" and abs(y - v) < 1e-6 and lo - 1e-6 <= x <= hi + 1e-6 and o == "v":
            return sg
        if a == "x" and abs(x - v) < 1e-6 and lo - 1e-6 <= y <= hi + 1e-6 and o == "h":
            return sg
    return 0


# --- drywall and glazed partitions ---------------------------------------------------------------------
def _umlauf(r) -> bool:
    return r["name"].startswith(S.UMLAUF)


def _abgehaengt(r) -> bool:
    return r["decke"] in ("MF", "GK")


def _art(a, q, s: str) -> str:
    """Wall type between room a and its neighbour q on side s of a."""
    for r, o, seite in ((a, q, s), (q, a, S.GEGEN[s])):
        if r["glas"] and _umlauf(o) and any(t[0] == seite and t[1] == "GT" for t in r["tueren"]):
            return "GTW100"
    return "TW150" if _umlauf(a) or _umlauf(q) else "TW100"


def _grenzen(rr) -> list[dict]:
    """Edges where two rooms meet and a wall must stand, contiguous pieces of the same kind merged:
    dict(o 'h' | 'v', c line, lo, hi, typ, bis 'roh' (slab or beam) | 'decke' (suspended ceiling))."""
    roh_ = {}
    for a in rr:
        for s in "NO":
            for q, lo, hi in S.nachbarn(a, s, rr):
                if a["name"].startswith(S.OFFEN) and q["name"].startswith(S.OFFEN):
                    continue
                if s in a["offen"] or S.GEGEN[s] in q["offen"]:
                    continue
                typ = _art(a, q, s)
                bis = "decke" if typ == "TW100" and _abgehaengt(a) and _abgehaengt(q) else "roh"
                ax, v, _, _ = S._kante(a, s)
                roh_.setdefault(("h" if ax == "y" else "v", round(v, 3), typ, bis), []).append((lo, hi))
    out = []
    for (o, c, typ, bis), stuecke in sorted(roh_.items()):
        stuecke.sort()
        lo, hi = stuecke[0]
        for a, e in stuecke[1:] + [(math.inf, math.inf)]:
            if a <= hi + 1e-6:
                hi = max(hi, e)
                continue
            # an end on the curtain wall line runs on to the inner face of the curtain wall
            lo2 = lo - GLAS_INNEN if _auf_fassade(o, c, lo) < 0 else lo
            hi2 = hi + GLAS_INNEN if _auf_fassade(o, c, hi) > 0 else hi
            out.append(dict(o=o, c=c, lo=lo2, hi=hi2, typ=typ, bis=bis))
            lo, hi = a, e
    return out


def _frei(o: str, c: float, lo: float, hi: float, dicke: float, hindernisse) -> list[tuple]:
    """The free pieces of a wall of thickness `dicke` on the axis line, between the obstacles."""
    frei = [(lo, hi)]
    for x0, x1, y0, y1, *_ in hindernisse:
        q0, q1, l0, l1 = (y0, y1, x0, x1) if o == "h" else (x0, x1, y0, y1)
        if q0 < c + dicke / 2 - 1e-6 and q1 > c - dicke / 2 + 1e-6:
            frei = [s for f0, f1 in frei for s in ((f0, min(f1, l0)), (max(f0, l1), f1)) if s[1] - s[0] > 1e-6]
    return [s for s in frei if s[1] - s[0] > 0.05]


def _oben_und_kerben(i: int, o: str, c: float, a: float, e: float, dicke: float, oben: float):
    """Top of a wall piece and the notches where beams and corbels cross it: (top, [(u0, u1, z bottom)])
    with u along the piece from a. A beam over at least 90 % of the piece lowers its top instead."""
    kerben = []
    for x0, x1, y0, y1, zu, zo, art in _ueber(i):
        q0, q1, l0, l1 = (y0, y1, x0, x1) if o == "h" else (x0, x1, y0, y1)
        if not (q0 < c + dicke / 2 - 1e-6 and q1 > c - dicke / 2 + 1e-6):
            continue
        u0, u1 = max(a, l0), min(e, l1)
        if u1 - u0 > 1e-3:
            kerben.append((u0 - a, u1 - a, zu, art))
    for u0, u1, zu, art in kerben:
        if art == "UZ" and u1 - u0 >= 0.9 * (e - a):
            oben = min(oben, zu)
    return oben, [(u0, u1, zu) for u0, u1, zu, _ in kerben if zu < oben - 1e-6]


def _wand(b, i: int, key: str, name: str, o: str, c: float, a: float, e: float, typ: str, oben: float,
          umkehren: bool = False, **eig):
    """One wall piece on line o = c from a to e (reversed: from e to a), from the raw floor up to `oben`
    (beams lower it), with notches for the beams and corbels that cross it."""
    g = KEYS[i]
    dicke = TW150 if typ == "TW150" else TW100
    z = roh(i)
    oben, kerben = _oben_und_kerben(i, o, c, a, e, dicke, oben)
    p0, p1 = ((a, c), (e, c)) if o == "h" else ((c, a), (c, e))
    if umkehren:
        p0, p1 = p1, p0
    w = b.wand(key, name, g, p0, p1, z, oben - z, typ, aussen=False, **eig)
    for k, (u0, u1, zu) in enumerate(kerben):
        if umkehren:
            u0, u1 = (e - a) - u1, (e - a) - u0
        b.oeffnung(w, u0, zu, u1 - u0, oben - zu + 0.01, f"{name} Aussparung {k + 1}")
    return w


def _drin(t, o, c, a, e) -> bool:
    p = t["x"] if o == "h" else t["y"]
    q = t["y"] if o == "h" else t["x"]
    return abs(q - c) < 1e-6 and a < p < e


def trockenbau(b, i: int, rr, tueren) -> tuple[list, list]:
    """Drywall and glazed partitions of storey i (EG up): corridor walls TW150 and glazed partitions first,
    then the partitions TW100 along y, then along x, each between the faces of what stands already.
    Returns ([(wall, line o, c, a, e)], footprints)."""
    g = KEYS[i]
    hindernisse = _grundriss(i)
    grenzen = _grenzen(rr)
    stufen = [[x for x in grenzen if x["typ"] != "TW100" and x["o"] == "h"],
              [x for x in grenzen if x["typ"] != "TW100" and x["o"] == "v"],
              [x for x in grenzen if x["typ"] == "TW100" and x["o"] == "v"],
              [x for x in grenzen if x["typ"] == "TW100" and x["o"] == "h"]]
    waende, neu = [], []
    for stufe in stufen:
        for x in stufe:
            o, c, typ = x["o"], x["c"], x["typ"]
            d = TW150 if typ == "TW150" else TW100
            for a, e in _frei(o, c, x["lo"], x["hi"], d, hindernisse):
                if e - a < 0.15:                # a stub between a core corner and the curtain wall: none
                    continue
                if e - a < 0.30:
                    BEFUNDE.append(f"kurzes Wandstück {typ} {g} {o} {c:g} {a:.3f}–{e:.3f}")
                drin = [t for t in tueren if _drin(t, o, c, a, e)]
                # T3: the side panel lies toward the room's middle; the helper puts it after the leaf,
                # so the piece runs the other way when the middle lies before the door
                umkehren = any(t["typ"] == "T3" and t["mitte"] < (t["x"] if o == "h" else t["y"]) for t in drin)
                oben = uk(i) if x["bis"] == "roh" else FFB[i] + UK_UNTERDECKE
                art = {"TW150": "Flurwand", "TW100": "Trennwand", "GTW100": "Glastrennwand"}[typ]
                key = {"TW150": "TB-TW150", "TW100": "TB-TW100", "GTW100": "GTW"}[typ]
                name = f"{art} {g} {'y' if o == 'h' else 'x'} {c:g} {'x' if o == 'h' else 'y'} {a:.2f}–{e:.2f}"
                eig = dict(Transparenz=GLAS_TRANSPARENZ) if typ == "GTW100" else {}
                w = _wand(b, i, key, name, o, c, a, e, typ, oben, umkehren, **eig)
                waende.append((w, o, c, a, e))
                fp = (a, e, c - d / 2, c + d / 2) if o == "h" else (c - d / 2, c + d / 2, a, e)
                kind = "GL" if typ == "GTW100" else "TB"
                neu.append((*fp, kind))
                hindernisse.append((*fp, kind))
    return waende, neu


def rauchschutzwaende(b, i: int, hindernisse) -> tuple[list, list]:
    """Walls across the corridors with the two-leaf RS smoke doors (``S.rauchtueren``), TW150 up to the slab,
    between the faces of the corridor walls (in the UG: the masonry). Returns (walls with their door, footprints)."""
    g = KEYS[i]
    out, neu = [], []
    for k, (achse, v, lo, hi) in enumerate(S.rauchtueren(i)):
        o = "v" if achse == "x" else "h"
        stuecke = _frei(o, v, lo, hi, TW150, hindernisse)
        a, e = max(stuecke, key=lambda s: s[1] - s[0])
        name = f"Rauchschutzwand {g} {k + 1}"
        w = _wand(b, i, "TB-TW150", name, o, v, a, e, "TW150", uk(i))
        out.append((w, a, e, k))
        fp = (a, e, v - TW150 / 2, v + TW150 / 2) if o == "h" else (v - TW150 / 2, v + TW150 / 2, a, e)
        neu.append((*fp, "TB"))
        for p in (a, e):
            x, y = (p, v) if o == "h" else (v, p)
            if not any(x0 - 0.01 <= x <= x1 + 0.01 and y0 - 0.01 <= y <= y1 + 0.01 for x0, x1, y0, y1, *_ in hindernisse):
                BEFUNDE.append(f"Rauchschutzwand {g} {achse}={v:g}: endet bei {x:.2f}/{y:.2f} frei im Raum "
                               f"(der Flur ist dort zum Nachbarraum offen)")
    return out, neu


def rauchtueren(b, i: int, rr, rs_waende) -> None:
    g = KEYS[i]
    breite, hoehe = RS_TUER
    for w, a, e, k in rs_waende:
        u = (w.laenge - breite) / 2
        n = w.normale
        mitte = (w.a[0] + w.richtung[0] * w.laenge / 2 + n[0] * 0.3, w.a[1] + w.richtung[1] * w.laenge / 2 + n[1] * 0.3)
        r = S.raum_bei(rr, *mitte)
        sp = raum(b, i, rr.index(r)) if r else None
        door = b.tuer("TS-RS", w, u, FFB[i], breite, hoehe, f"Rauchschutztür {g} {k + 1}", aufschlag=1, typ="RS",
                      raum=sp, brand=BRAND["RS"], Fluegel=2)
        door.OperationType = "DOUBLE_DOOR_DOUBLE_SWING"


def vorwaende(b, i: int, rr) -> None:
    """Installation walls in the zones of ``S.vorwaende``: on the raw slab up to FFB + 1,20 m, from the face of the
    WC shaft (which takes the zone at one end) to the partition at the other end; face flush with the zone."""
    g = KEYS[i]
    z = roh(i)
    schaechte = [(*q, "MW") for q in (R.WC_SCHACHT, R.dreh_r(R.WC_SCHACHT))]
    d = DETAIL_WANDTYPEN["MW115"][2][0][2]
    schaechte = [(x0 - d, x1 + d, y0 - d, y1 + d) for x0, x1, y0, y1, _ in schaechte]
    for r, x0, x1, y0, y1 in S.vorwaende(rr):
        k = rr.index(r)
        # the zone runs along y at the partition between the two WCs (x0 or x1 on the partition's axis)
        an_x1 = abs(x1 - r["x1"]) < 1e-6
        x_wand = (x1 - TW100 / 2) if an_x1 else (x0 + TW100 / 2)          # face of the partition
        lo, hi = y0 + TW100 / 2, y1 - TW100 / 2
        for s0, s1, t0, t1 in schaechte:
            if s0 < x_wand < s1 or s0 < (x0 + x1) / 2 < s1:
                if t0 <= lo + 1e-6 < t1:
                    lo = t1
                if t0 < hi - 1e-6 <= t1:
                    hi = t0
        # the body lies on the side of the room: left of the line when the room is on the left
        p0, p1 = ((x_wand, lo), (x_wand, hi)) if an_x1 else ((x_wand, hi), (x_wand, lo))
        b.wand("TB-VW", f"Installationsvorwand {raum_nummer(i, k)}", g, p0, p1, z, FFB[i] + VW_H - z, "VW370",
               seite=1, aussen=False, raum=raum(b, i, k))


# --- doors -----------------------------------------------------------------------------------------------
def tuerliste(i: int, rr) -> list[dict]:
    out = []
    for t in S.tueren(i, rr):
        r = t["raum"]
        k = next(k for k, q in enumerate(rr) if q is r)
        mitte = (r["x0"] + r["x1"]) / 2 if t["seite"] in "SN" else (r["y0"] + r["y1"]) / 2
        out.append(dict(t, k=k, mitte=mitte))
    return out


def _vorhandenes_loch(b, g: str, x: float, y: float):
    """The shell's opening (rohbau) whose middle lies at the door point, if there is one."""
    for lo in b.loecher:
        w = lo.wand
        if w.geschoss != g or abs(lo.z0 - w.z) > 1e-3:
            continue
        rx, ry = x - w.a[0], y - w.a[1]
        u = rx * w.richtung[0] + ry * w.richtung[1]
        quer = rx * w.normale[0] + ry * w.normale[1] - (w.versatz + w.dicke / 2)
        if abs(u - (lo.u0 + lo.u1) / 2) < 0.02 and abs(quer) <= w.dicke / 2 + 0.01 and lo.fuellung is None:
            return lo
    return None


def _seite_von(w, x: float, y: float, r) -> int:
    """+1 when the room r lies left of the wall's reference line, else -1 (the leaf opens into the room)."""
    mx, my = (r["x0"] + r["x1"]) / 2, (r["y0"] + r["y1"]) / 2
    return 1 if (mx - x) * w.normale[0] + (my - y) * w.normale[1] > 0 else -1


def tueren(b, i: int, rr, waende) -> None:
    g = KEYS[i]
    liste = tuerliste(i, rr)
    for t in liste:
        k, typ, r = t["k"], t["typ"], t["raum"]
        mehrere = sum(1 for q in liste if q["k"] == k) > 1
        nr = raum_nummer(i, k)
        name = f"Tür {typ} {nr}" + (f" {t['seite']}" if mehrere else "")
        eig = dict(typ=typ, raum=raum(b, i, k), brand=BRAND.get(typ))
        if typ == "GT":
            eig["Transparenz"] = GLAS_TRANSPARENZ
        loch = _vorhandenes_loch(b, g, t["x"], t["y"])
        if loch is not None:                       # into the shell's opening (core wall, basement masonry)
            if typ == "T30":
                BEFUNDE.append(f"Tür T30 {nr}: in die Öffnung des Rohbaus gesetzt (reicht 4 cm in die Kernwandecke, W4)")
            b.tuer_einsetzen(TUER_KEY[typ], loch, FFB[i], name, aufschlag=_seite_von(loch.wand, t["x"], t["y"], r),
                             **eig)
            continue
        breite = S.TUEREN[typ][2]
        seitenteil = SEITENTEIL if typ == "T3" else 0.0
        treffer = [(w, o, c, a, e) for w, o, c, a, e in waende if _drin(t, o, c, a, e)]
        if not treffer:
            BEFUNDE.append(f"Tür {typ} {nr} {r['name']} bei {t['x']:g}/{t['y']:g}: keine Wand")
            continue
        w = treffer[0][0]
        p = (t["x"] - w.a[0]) * w.richtung[0] + (t["y"] - w.a[1]) * w.richtung[1]
        u = p - breite / 2
        u_neu = min(max(u, 0.0), w.laenge - breite - seitenteil)
        if abs(u_neu - u) > 1e-3:
            BEFUNDE.append(f"Tür {typ} {nr} {r['name']} {g}: um {abs(u_neu - u) * 100:.1f} cm verschoben, "
                           f"sonst reicht sie über das Wandstück {w.element.Name}")
        b.tuer(TUER_KEY[typ], w, u_neu, FFB[i], breite, TUER_H, name, aufschlag=_seite_von(w, t["x"], t["y"], r),
               seitenteil=seitenteil, **eig)


# --- plaster and paint per room side ---------------------------------------------------------------------
PRIO = {"STZ": 5, "AW": 4, "KERN": 3, "MW": 2, "TB": 1, "GL": 1}
STREICHEN = ("AW", "KERN", "MW", "TB")


def _seite(r: dict, s: str, grundriss, inset=None) -> list[list]:
    """What stands on side s of room r (on its axis line): [[a, b, kind, face]] along the line
    (x for S/N, y for W/O), kind "-" where nothing stands; face = distance of the wall face from the axis.
    `inset` {side: distance from the axis}: the range runs between the neighbouring sides' coverings
    (beyond the axis at a curtain wall), else between the axes."""
    e = inset or dict.fromkeys("SONW", 0.0)
    if s in "SN":
        c, lo, hi = (r["y0"] if s == "S" else r["y1"]), r["x0"] + e["W"], r["x1"] - e["O"]
        auf = [(x0, x1, (y1 - c) if s == "S" else (c - y0), k) for x0, x1, y0, y1, k in grundriss if y0 < c < y1]
    else:
        c, lo, hi = (r["x0"] if s == "W" else r["x1"]), r["y0"] + e["S"], r["y1"] - e["N"]
        auf = [(y0, y1, (x1 - c) if s == "W" else (c - x0), k) for x0, x1, y0, y1, k in grundriss if x0 < c < x1]
    punkte = sorted({lo, hi, *(min(max(p, lo), hi) for a0, a1, *_ in auf for p in (a0, a1))})
    out = []
    for a, e in zip(punkte, punkte[1:]):
        if e - a < 1e-6:
            continue
        m = (a + e) / 2
        da = [(PRIO[k], f, k) for a0, a1, f, k in auf if a0 <= m <= a1]
        kind, face = (max(da)[2], max(da)[1]) if da else ("-", 0.0)
        if out and out[-1][2] == kind and abs(out[-1][3] - face) < 1e-6:
            out[-1][1] = e
        else:
            out.append([a, e, kind, face])
    return out


def _auswerten(seg) -> tuple:
    """(dominant paintable kind, its face) of a side, and the segments with short wall pieces taken into the
    dominant kind; dominant None when less than 0,35 m of paintable wall stands there."""
    laenge = {}
    for a, e, k, f in seg:
        if k in STREICHEN:
            laenge[k] = laenge.get(k, 0.0) + e - a
    if sum(laenge.values()) < 0.35:
        return None, 0.0, seg
    dom = max(laenge, key=lambda k: (laenge[k], PRIO[k]))
    face = max((e - a, f) for a, e, k, f in seg if k == dom)[1]
    out = []
    for a, e, k, f in seg:
        if (k in STREICHEN and e - a < 0.35) or (k == "-" and e - a < 0.05):
            k = dom
        if out and out[-1][2] == k:
            out[-1][1] = e
        else:
            out.append([a, e, k, f])
    return dom, face, out


def _fassadenseite(r, s) -> bool:
    a, v, lo, hi = S._kante(r, s)
    aussen = {"S": -1, "W": -1, "N": 1, "O": 1}[s]
    return any(a2 == a and abs(v2 - v) < 1e-6 and sg == aussen and lo2 - 1e-6 <= lo and hi <= hi2 + 1e-6
               for _, a2, v2, lo2, hi2, sg, _ in S.FASSADEN)


def _unterzug_an(i: int, r, s) -> float | None:
    """Underside of a beam that runs along side s of room r (over at least half of it), else None."""
    a, v, lo, hi = S._kante(r, s)
    for x0, x1, y0, y1, zu, _, art in _ueber(i):
        if art != "UZ":
            continue
        q0, q1, l0, l1 = (y0, y1, x0, x1) if a == "y" else (x0, x1, y0, y1)
        if q0 < v < q1 and min(hi, l1) - max(lo, l0) >= 0.5 * (hi - lo):
            return zu
    return None


def oberflaechen(b, i: int, rr, grundriss) -> None:
    """Plaster (on the core walls) and paint per room side; paint on the slab and the beams of painted ceilings."""
    g = KEYS[i]
    for k, r in enumerate(rr):
        if r["belag"] == "-":                  # lift shaft and service shaft
            continue
        sp = raum(b, i, k)
        decke = uk(i, r)
        info = {s: _auswerten(_seite(r, s, grundriss)) for s in "SONW"}
        putz = {s: info[s][0] == "KERN" for s in "SONW"}
        face = {}
        for s in "SONW":
            if info[s][0]:
                face[s] = info[s][1]
            else:
                face[s] = -GLAS_INNEN if _fassadenseite(r, s) else 0.0
        ein = {s: face[s] + (PUTZ if putz[s] else 0.0) for s in "SONW"}
        streichen = r["belag"] != "FLI"        # WCs and cleaning rooms: tiled by belaege (coordinator, W2/W6)
        oben_raum = FFB[i] + UK_UNTERDECKE if _abgehaengt(r) else decke
        for s in "SONW":
            dom = info[s][0]
            if dom is None:
                continue
            if putz[s]:
                inset = {q: face[q] + (PUTZ if putz[q] and s in "SN" else 0.0) for q in "SONW"}
                seg = _auswerten(_seite(r, s, grundriss, inset))[2]
                _belag(b, "PU-I", f"Innenputz {sp.Name} {s}", r, s, face[s], inset, seg,
                       lambda kind: kind != "KERN", roh(i), decke - roh(i), PUTZ, 0.0, sp)
            if streichen:
                oben = oben_raum
                zu = _unterzug_an(i, r, s)
                if zu is not None:
                    oben = min(oben, zu)
                seg = _auswerten(_seite(r, s, grundriss, ein))[2]
                _belag(b, "MAL-A" if dom == "AW" else "MAL-I", f"Anstrich {sp.Name} {s}", r, s, ein[s], ein, seg,
                       lambda kind: kind not in STREICHEN, FFB[i], oben - FFB[i], FARBE,
                       PUTZ if putz[s] else 0.0, sp)
        if r["decke"] in ("ROH", "AKS"):
            _deckenanstrich(b, i, r, sp, ein, decke)


def _belag(b, key, name, r, s, abstand_achse, inset, seg, loch, z, hoehe, dicke, abstand, sp) -> None:
    """One covering on side s of room r: the line `abstand_achse` off the axis into the room, between the
    neighbouring sides (inset from their axes); segments where loch(kind) is true are cut out."""
    x0, x1, y0, y1 = r["x0"] + inset["W"], r["x1"] - inset["O"], r["y0"] + inset["S"], r["y1"] - inset["N"]
    p0, p1 = {"S": ((x0, r["y0"] + abstand_achse), (x1, r["y0"] + abstand_achse)),
              "O": ((r["x1"] - abstand_achse, y0), (r["x1"] - abstand_achse, y1)),
              "N": ((x1, r["y1"] - abstand_achse), (x0, r["y1"] - abstand_achse)),
              "W": ((r["x0"] + abstand_achse, y1), (r["x0"] + abstand_achse, y0))}[s]
    vorwaerts = s in "SO"
    start = p0[0] if s in "SN" else p0[1]
    loecher = []
    for a, e, kind, _ in seg:
        if loch(kind):
            u0, u1 = (a - start, e - start) if vorwaerts else (start - e, start - a)
            loecher.append((u0, u1, z - 1.0, z + hoehe + 1.0))
    b.bekleidung(key, name, b._raeume[sp.id()].geschoss, p0, p1, z, hoehe, dicke, abstand=abstand + 0.005,
                 loecher=loecher, raum=sp, Seite_Raum=s)


def _minus_1d(lo: float, hi: float, sperren) -> list[tuple]:
    frei = [(lo, hi)]
    for a, e in sperren:
        frei = [s for f0, f1 in frei for s in ((f0, min(f1, a)), (max(f0, e), f1)) if s[1] - s[0] > 1e-6]
    return [s for s in frei if s[1] - s[0] > 0.02]


def _deckenanstrich(b, i: int, r, sp, ein, decke: float) -> None:
    """Paint on the slab's underside between the walls (beams, columns and the stair hole left free), and on the
    beams that lie in the room: their underside and the side faces inside the room."""
    g = KEYS[i]
    rect = (r["x0"] + ein["W"], r["x1"] - ein["O"], r["y0"] + ein["S"], r["y1"] - ein["N"])
    c = S.STUETZE / 2
    stuetzen = [(x - c, x + c, y - c, y + c) for x, y, _ in S.stuetzen(i)]
    balken = [q[:4] for q in _ueber(i) if q[6] == "UZ"]
    loecher = []
    if r["name"].startswith("Treppenhaus"):
        dreh = (lambda q: q) if r["x0"] < L / 2 else R.dreh_r
        if i + 1 < len(KEYS):
            loecher = [dreh(R.TREPPENLOCH_G[g])]
        else:
            loecher = [dreh(R.RWA)] + ([R.LUKE] if r["x0"] < L / 2 else [])
    flaechen = R.abzug([rect], stuetzen + balken + loecher)
    if flaechen:
        z = decke - FARBE
        items = [b.quader(x0, y0, 0.0, x1 - x0, y1 - y0, FARBE) for x0, x1, y0, y1 in flaechen]
        el = b.element("MAL-D", f"Deckenanstrich {sp.Name}", g, matrix(0, 0, z), b._items(items), raum=sp)
        netto = sum((x1 - x0) * (y1 - y0) for x0, x1, y0, y1 in flaechen)
        b.menge(el, "Qto_CoveringBaseQuantities", NetArea=netto, GrossArea=(rect[1] - rect[0]) * (rect[3] - rect[2]))
    if i == 0:
        return
    # beams: underside (columns left free) and the side faces that lie inside the room
    hu = S.UNTERZUG[1]
    zu = decke - hu
    items, flaeche = [], 0.0
    # only within the room's axes: at the courtyard corners two rooms reach past them to the curtain wall
    rect = (max(rect[0], r["x0"]), min(rect[1], r["x1"]), max(rect[2], r["y0"]), min(rect[3], r["y1"]))
    for x0, x1, y0, y1 in balken:
        a0, a1, b0, b1 = max(x0, rect[0]), min(x1, rect[1]), max(y0, rect[2]), min(y1, rect[3])
        if a1 - a0 < 0.02 or b1 - b0 < 0.02:
            continue
        for q0, q1, p0, p1 in R.abzug([(a0, a1, b0, b1)], stuetzen):
            items.append(b.quader(q0, p0, zu - FARBE, q1 - q0, p1 - p0, FARBE))
            flaeche += (q1 - q0) * (p1 - p0)
        quer = (x1 - x0) > (y1 - y0)            # beam along x
        for f in ((y0, y1) if quer else (x0, x1)):
            lo_, hi_ = (rect[2], rect[3]) if quer else (rect[0], rect[1])
            if not lo_ + 1e-3 < f < hi_ - 1e-3:
                continue
            sperren = [(s[0], s[1]) if quer else (s[2], s[3]) for s in stuetzen
                       if ((s[2] < f < s[3]) if quer else (s[0] < f < s[1]))]
            aussen = -1 if f == (y0 if quer else x0) else 1
            for u0, u1 in _minus_1d(a0 if quer else b0, a1 if quer else b1, sperren):
                if quer:
                    items.append(b.quader(u0, f if aussen > 0 else f - FARBE, zu, u1 - u0, FARBE, hu))
                else:
                    items.append(b.quader(f if aussen > 0 else f - FARBE, u0, zu, FARBE, u1 - u0, hu))
                flaeche += (u1 - u0) * hu
    if items:
        el = b.element("MAL-U", f"Anstrich Unterzüge {sp.Name}", g, matrix(0, 0, 0), b._items(items), raum=sp)
        b.menge(el, "Qto_CoveringBaseQuantities", NetArea=flaeche, GrossArea=flaeche)


# --- stairs: railings and handrails -------------------------------------------------------------------
def gelaender(b) -> None:
    """Guard rail on the eye side of both flights and across the intermediate landing, wall handrails on the
    outer side of each flight, in both stairs from the UG to the 1. OG; in the 2. OG a guard along the edge of
    the slab hole. Stair 2 is stair 1 turned by 180° (as rohbau builds it)."""
    gg = S.TREPPE_AUFTRITT
    x0, x1 = R.TREPPE[0], R.TREPPE[1]
    for i, g in enumerate(KEYS):
        rr = S.raeume(i)
        n = R.STEIGUNGEN.get(g)
        breite = R.LAUFBREITE_G.get(g, R.LAUFBREITE)
        for nr, f in ((1, lambda p: p), (2, R.dreh)):
            k = next(k for k, r in enumerate(rr) if r["name"] == f"Treppenhaus {nr}")
            sp = raum(b, i, k)

            def pt(x, y, z, f=f):
                return (*f((x, y)), z)
            if not n:   # top storey: guard along the hole edge over the eye and flight 1 of the storey below
                unten = KEYS[i - 1]
                y = R.Y_LAUF_G[unten] - 0.03
                xe2 = x0 + R.LAUFBREITE_G.get(unten, R.LAUFBREITE) - 0.04
                b.gelaender("GEL", f"Geländer Treppe {nr} {g} Treppenauge", g,
                            [pt(xe2, y, FFB[i]), pt(x1 - 0.03, y, FFB[i])], hoehe=GEL_H, raum=sp)
                continue
            hoch = FFB[i + 1] - FFB[i]
            h, m = hoch / n, n // 2
            z_pod = FFB[i] + m * h
            y_lauf = R.Y_LAUF_G[g]
            y_top = y_lauf + (m - 1) * gg
            y_end = y_top - (n - m - 1) * gg
            xe1, xe2 = x1 - breite + 0.04, x0 + breite - 0.04      # posts 4 cm inside the eye edges
            b.gelaender("GEL", f"Geländer Treppe {nr} {g}", g,
                        [pt(xe1, y_lauf, FFB[i] + h), pt(xe1, y_top, z_pod), pt(xe2, y_top, z_pod + h),
                         pt(xe2, y_end, FFB[i] + hoch)], hoehe=GEL_H, raum=sp)
            xh1, xh2 = x1 - HL_ABSTAND, x0 + HL_ABSTAND
            b.gelaender("HL", f"Handlauf Treppe {nr} {g} Lauf 1", g,
                        [pt(xh1, y_lauf, FFB[i] + h), pt(xh1, y_top, z_pod)], hoehe=HL_H, art="HANDRAIL", raum=sp)
            b.gelaender("HL", f"Handlauf Treppe {nr} {g} Lauf 2", g,
                        [pt(xh2, y_top, z_pod + h), pt(xh2, y_end, FFB[i] + hoch)], hoehe=HL_H, art="HANDRAIL",
                        raum=sp)


# --- built-in furniture ----------------------------------------------------------------------------------
EINBAU = {"Küchenzeile": ("EB-KUE", "kueche"), "Empfangstresen": ("EB-TRE", "tresen"),
          "Garderobe": ("EB-GAR", "garderobe")}


def einbauten(b, i: int, rr) -> None:
    g = KEYS[i]
    for name, x0, x1, y0, y1 in S.einbauten(i, rr):
        if name not in EINBAU:
            continue                            # the Sauberlaufmatte: belaege
        key, art = EINBAU[name]
        xm, ym = (x0 + x1) / 2, (y0 + y1) / 2
        k = next(k for k, r in enumerate(rr) if r["x0"] < xm < r["x1"] and r["y0"] < ym < r["y1"])
        r = rr[k]
        if name == "Küchenzeile":               # along the wall away from the door side (specification)
            wand = "W" if abs(x0 - (r["x0"] + 0.05)) < 1e-6 else "S"
        elif name == "Empfangstresen":
            wand = "N"                          # the raised front faces the entrance (south)
        else:
            wand = "O"
            tiefe = x1 - x0                     # ANNAHME (see top): against the face of the hall's east wall
            x1 = r["x1"] - TW150 / 2
            x0 = x1 - tiefe
        el = b.moebel(key, f"{name} {raum_nummer(i, k)}", g, x0, x1, y0, y1, art, wand=wand, raum=raum(b, i, k))
        b.menge(el, PSET_MENGEN, Length=max(x1 - x0, y1 - y0))


# --- the module ----------------------------------------------------------------------------------------
def bauen(b) -> None:
    BEFUNDE.clear()
    b.wandtypen = {**b.wandtypen, **WANDTYPEN}
    for i in range(len(KEYS)):
        for k in range(len(S.raeume(i))):
            raum(b, i, k)
    for i in range(len(KEYS)):
        rr = S.raeume(i)
        grundriss = _grundriss(i)
        waende = []
        if i > 0:
            waende, neu = trockenbau(b, i, rr, tuerliste(i, rr))
            grundriss += neu
            vorwaende(b, i, rr)
        rs, neu = rauchschutzwaende(b, i, grundriss)
        grundriss += neu
        tueren(b, i, rr, waende)
        rauchtueren(b, i, rr, rs)
        oberflaechen(b, i, rr, grundriss)
        einbauten(b, i, rr)
    gelaender(b)
    for t in BEFUNDE:
        print("ausbau:", t)
