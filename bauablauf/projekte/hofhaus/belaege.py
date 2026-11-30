"""Kastanienhof, part E (round 4): floors, wall tiles and ceilings of the fit-out.

Per room of ``spezifikation.raeume``: screed (floating; in the UG on the ground slab), the floor
covering of its ``belag`` (linoleum, carpet, floor tiles, Betonwerkstein, floor coating in the
basement), skirting, wall tiles in the tiled rooms (WCs, cleaning room), the suspended ceiling of
its ``decke`` (mineral fibre, plasterboard) and the acoustic panels of ``S.segel``; the entrance
mat in the hall; the Betonwerkstein covering of the flights and intermediate landings of both
stairs, UG to 2. OG. Not here: walls, plaster, paint, doors, railings (module ``ausbau``),
services (``tga``). The pattern is Ziegelhof's ``belaege``: same keys, texts and assumptions.

Unlike Ziegelhof the clear outline of a room is not read from a list of wall lines: the room's
axis rectangle minus everything that stands in it, as plan rectangles (core walls with their
plaster, drywall walls on the shared edges, the masonry of the basement and of the WC shafts,
the precast columns, the installation wall zones ``S.vorwaende``, the edge strip at the curtain
wall ``S.ESTRICH_RAND``). The rest is traced as a polygon with holes (free columns in the hall).
Each edge knows what stands behind it, so skirting and tiles go only where a wall stands.
Every number comes from ``spezifikation`` or ``rohbau``; sizes neither gives are marked ANNAHME.
"""

from __future__ import annotations

import math
from functools import lru_cache

from ...detail import PSET_MENGEN
from ...modell import matrix
from . import raum, raum_nummer
from . import rohbau as R
from . import spezifikation as S

FARBEN = {
    "Estrich": (0.66, 0.63, 0.58), "Linoleum": (0.36, 0.50, 0.63), "Teppich": (0.55, 0.47, 0.40),
    "Fliesen": (0.80, 0.88, 0.88), "Betonwerkstein": (0.78, 0.77, 0.74), "Sauberlauf": (0.22, 0.22, 0.24),
    "Beschichtung": (0.60, 0.66, 0.62), "Mineralfaser": (0.95, 0.95, 0.93), "Gipskarton": (0.92, 0.92, 0.90),
    "Akustiksegel": (0.70, 0.74, 0.80), "Sockelleiste": (0.30, 0.31, 0.33),
}

# Bauteilschlüssel → (IFC class, predefined type, description, material, DIN 276 cost group), as Ziegelhof.
# Floors in the UG lie on the ground slab: 324 instead of 353 (set per element, see _kg).
BAUTEILE = {
    "EST": ("IfcCovering", "FLOORING", "Estrich schwimmend, Zementestrich CT-C25-F4 auf Trittschall- und "
            "Wärmedämmung, Aufbau 15 cm abzüglich Belag", "Estrich", "353"),
    "BL-LIN": ("IfcCovering", "FLOORING", "Bodenbelag Linoleum 2,5 mm, vollflächig verklebt", "Linoleum", "353"),
    "BL-TEP": ("IfcCovering", "FLOORING", "Bodenbelag Teppich, Bahnenware, vollflächig verklebt", "Teppich", "353"),
    "FL-B": ("IfcCovering", "FLOORING", "Bodenfliesen Feinsteinzeug 30 × 60 cm, R10, im Dünnbett", "Fliesen", "353"),
    "FL-W": ("IfcCovering", "CLADDING", "Wandfliesen Steingut 30 × 60 cm im Dünnbett, bis Unterkante Unterdecke",
             "Fliesen", "345"),
    "BWS": ("IfcCovering", "FLOORING", "Bodenbelag Betonwerkstein-Platten 3 cm im Mörtelbett", "Betonwerkstein",
            "353"),
    "BWS-L": ("IfcCovering", "FLOORING", "Stufenbelag Betonwerkstein: Trittstufen 3 cm, Setzstufen 2 cm "
              "(Bodenbelag Treppe)", "Betonwerkstein", "353"),
    "BWS-P": ("IfcCovering", "FLOORING", "Podestbelag Betonwerkstein-Platten 3 cm im Mörtelbett (Bodenbelag)",
              "Betonwerkstein", "353"),
    "SLM": ("IfcCovering", "FLOORING", "Sauberlaufmatte im Mattenrahmen, bündig im Bodenbelag", "Sauberlauf", "353"),
    "SO-BL": ("IfcCovering", "SKIRTINGBOARD", "Sockelleiste zum Bodenbelag Linoleum / Teppich, h=6 cm",
              "Sockelleiste", "353"),
    "SO-BWS": ("IfcCovering", "SKIRTINGBOARD", "Sockel Betonwerkstein zum Bodenbelag, h=8 cm", "Betonwerkstein",
               "353"),
    "BES": ("IfcCovering", "FLOORING", "Bodenbeschichtung Epoxidharz auf Estrich, zweifacher Anstrich",
            "Beschichtung", "324"),
    "UD-MF": ("IfcCovering", "CEILING", "Akustik-Unterdecke Mineralfaser 600 × 600 mm, abgehängt",
              "Mineralfaser", "354"),
    "UD-GK": ("IfcCovering", "CEILING", "Unterdecke Gipskarton 12,5 mm, abgehängt, gespachtelt (Feuchtraum)",
              "Gipskarton", "354"),
    "AKS": ("IfcCovering", "CEILING", "Akustiksegel 2,40 × 1,20 m, abgehängt unter der Rohdecke", "Akustiksegel",
            "354"),
}

KEYS = [k for k, _, _ in S.GESCHOSSE]
FFB = [z for _, _, z in S.GESCHOSSE]
L, B, AX = S.L, S.B, S.AX

# --- assumptions (ANNAHME): sizes the specification does not give -------------------------------
PUTZ = 0.015                     # ANNAHME (as Ziegelhof): inner plaster on the core walls (part A), 15 mm
BELAG_DICKE = {"LIN": 0.005, "TEP": 0.008, "FLI": 0.015, "BWS": 0.03, "BES": 0.002}   # ANNAHME, incl. bed
BELAG_KEY = {"LIN": "BL-LIN", "TEP": "BL-TEP", "FLI": "FL-B", "BWS": "BWS", "BES": "BES"}
NAME = {"LIN": "Linoleum", "TEP": "Teppich", "FLI": "Bodenfliesen", "BWS": "Betonwerkstein", "BES": "Beschichtung"}
# ANNAHME (as Ziegelhof): skirting on linoleum, carpet and Betonwerkstein; tiled rooms are tiled from the floor,
# the coated basement floors get none. No skirting along the curtain wall and the glazed partitions.
SOCKEL = {"LIN": ("SO-BL", 0.06, 0.015), "TEP": ("SO-BL", 0.06, 0.015), "BWS": ("SO-BWS", 0.08, 0.015)}
DECKE_KEY = {"MF": ("UD-MF", 0.02), "GK": ("UD-GK", 0.0125)}   # ANNAHME: board thickness
# ANNAHME: every suspended ceiling (MF and GK, also hall and WCs) hangs at UNTERDECKE_FLUR, the one height the
# specification gives; the services (part C) lie above it. Where a precast beam reaches below its top (1. and
# 2. OG: beam underside 2,70 m above the FFB) the ceiling is cut round the beam.
UK_UNTERDECKE = S.UNTERDECKE_FLUR
FLIESE_WAND = 0.008              # ANNAHME: wall tile with adhesive
VORWAND_HOEHE = 1.20             # coordinator (W6a): installation walls up to FFB + 1,20
SEGEL = 0.04                     # acoustic panel thickness (detail.segel default), hangers 0,30 m
SEGEL_ABHANG = 0.30
SEGEL_LUFT = 0.05                # ANNAHME: a panel keeps 5 cm from a beam's side
STEIN = 0.03                     # Betonwerkstein on stairs: as the raw stair lies below (detail.treppe)
STUFE = 0.02                     # riser covering in front of the first riser
# ANNAHME: wall thicknesses of part A on the shared room edges (centred on the edge): corridor walls TW150, partitions
# TW100, glazed partitions 10 cm; in the UG the masonry of rohbau (17,5 cm at corridors, else 11,5 cm)
TW150, TW100, GTW = 0.15, 0.10, 0.10
MW_FLUR, MW_TRENN, MW_SCHACHT = 0.175, 0.115, 0.115
KI = R.KI                        # courtyard-edge walls of the UG: 0,10 inside the axis to 0,20 into the courtyard
TUER_HOEHE = R.TUER_HOEHE
KLEIN = 0.02                     # m²: loops smaller than this are dropped (slivers between two bodies)

# what stands behind an edge → skirting / wall tiles there?
WANDARTEN = {"kern", "mauer", "schacht", "stuetze", "wand", "vorwand"}


def _kg(g: int, kg_og: str | None) -> str | None:
    """Cost group of a floor element: on the ground slab (UG) 324, else the catalogue's."""
    return "324" if g == 0 else kg_og


# --- plan bodies of a storey ------------------------------------------------------------------------
def _um(r, d: float):
    x0, x1, y0, y1 = r
    return (x0 - d, x1 + d, y0 - d, y1 + d)


def _kanten_zwischen(rr):
    """Shared edges of two rooms: (r, q, axis 'x' | 'y', line, from, to); axis 'x' = the line x = const."""
    out = []
    for i, r in enumerate(rr):
        for q in rr[i + 1:]:
            for a, b, sa in ((r["x1"], q["x0"], "O"), (r["x0"], q["x1"], "W")):
                if abs(a - b) < 1e-6:
                    lo, hi = max(r["y0"], q["y0"]), min(r["y1"], q["y1"])
                    if hi - lo > 1e-6:
                        out.append((r, q, sa, "x", a, lo, hi))
            for a, b, sa in ((r["y1"], q["y0"], "N"), (r["y0"], q["y1"], "S")):
                if abs(a - b) < 1e-6:
                    lo, hi = max(r["x0"], q["x0"]), min(r["x1"], q["x1"])
                    if hi - lo > 1e-6:
                        out.append((r, q, sa, "y", a, lo, hi))
    return out


def _offen(r, q, seite: str) -> bool:
    """No wall between r and q (seite: r's side): both are open circulation, or one is open towards the other."""
    if r["name"].startswith(S.OFFEN) and q["name"].startswith(S.OFFEN):
        return True
    return seite in r["offen"] or S.GEGEN[seite] in q["offen"]


@lru_cache(maxsize=None)
def koerper(g: int) -> tuple:
    """What stands on storey g, as plan rectangles (x0, x1, y0, y1, kind)."""
    rr = S.raeume(g)
    out = []
    # the two cores with their plaster
    for k in R.KERN_KOERPER:
        for q in R.kerne_r(k):
            out.append((*_um(q, PUTZ), "kern"))
    # columns
    c = S.STUETZE / 2
    out += [(x - c, x + c, y - c, y + c, "stuetze") for x, y, _ in S.stuetzen(g)]
    # walls on the shared room edges
    for r, q, seite, ax, v, lo, hi in _kanten_zwischen(rr):
        if _offen(r, q, seite):
            continue
        flur = r["name"].startswith("Flur") or q["name"].startswith("Flur")
        if g == 0:
            d, art = (MW_FLUR if flur else MW_TRENN), "mauer"
        elif flur and (r["glas"] or q["glas"]):
            d, art = GTW, "glas"
        else:
            d, art = (TW150 if flur else TW100), "wand"
        h = d / 2
        out.append((v - h, v + h, lo, hi, art) if ax == "x" else (lo, hi, v - h, v + h, art))
    w = 5.0       # reaches far enough outside
    if g == 0:    # basement outer walls on the axes, courtyard-edge walls (rohbau.hofwaende)
        e = S.KELLERWAND / 2
        out += [(-w, L + w, -w, e, "mauer"), (-w, L + w, B - e, B + w, "mauer"),
                (-w, e, -w, B + w, "mauer"), (L - e, L + w, -w, B + w, "mauer")]
        h0, h1 = S.HOF
        d0, d1 = KI
        out += [(h0, h1, h0 - d0, h0 + d1, "mauer"), (h0, h1, h1 - d1, h1 + d0, "mauer"),
                (h0 - d0, h0 + d1, h0, h1, "mauer"), (h1 - d1, h1 + d0, h0, h1, "mauer")]
    else:         # curtain wall: the floor build-up ends ESTRICH_RAND inside the façade axis
        e = S.ESTRICH_RAND
        for _, a, v, lo, hi, sg, hof in S.FASSADEN:
            rand = (v - sg * e, v + sg * w)
            q0, q1 = min(rand), max(rand)
            out.append((lo, hi, q0, q1, "fassade") if a == "y" else (q0, q1, lo, hi, "fassade"))
        # WC shafts (masonry 11,5 cm round the clear shaft) and the installation wall zones
        for s in (R.WC_SCHACHT, R.dreh_r(R.WC_SCHACHT)):
            out.append((*_um(s, MW_SCHACHT), "schacht"))
        out += [(x0, x1, y0, y1, "vorwand") for _, x0, x1, y0, y1 in S.vorwaende(rr)]
    return tuple(out)


@lru_cache(maxsize=None)
def unterzuege(g: int) -> tuple:
    """Plan rectangles of the precast beams under the slab over storey g (EG to 2. OG), and their underside."""
    if g == 0:
        return (), None
    h = S.UNTERZUG[0] / 2
    out = []
    for x0, y0, x1, y1 in S.unterzuege():
        out.append((x0, x1, y0 - h, y1 + h, "unterzug") if y0 == y1 else (x0 - h, x1 + h, y0, y1, "unterzug"))
    return tuple(out), S.decke_uk(g) - S.UNTERZUG[1]


# --- the clear outline of a room ----------------------------------------------------------------------
def _werte(vs):
    out = []
    for v in sorted(vs):
        if not out or v - out[-1] > 1e-4:
            out.append(round(v, 4))
    return out


def _art_bei(x: float, y: float, rect, koe) -> str:
    """What stands at the point (just behind an edge): the kind of body there, 'offen' outside the room."""
    x0, x1, y0, y1 = rect
    if not (x0 < x < x1 and y0 < y < y1):
        return "offen"
    arten = {k[4] for k in koe if k[0] < x < k[1] and k[2] < y < k[3]}
    for a in ("kern", "mauer", "schacht", "stuetze", "wand", "vorwand", "glas", "unterzug", "treppe", "matte",
              "fassade"):
        if a in arten:
            return a
    return "offen"


def _flaeche_s(poly) -> float:
    return sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(poly, poly[1:] + poly[:1])) / 2


def umriss(rect, koe) -> list:
    """The free part of the rectangle rect = (x0, x1, y0, y1) outside the bodies koe, as loops
    [(points, edges)]: outer loops counter-clockwise, holes clockwise (the free area always to the left).
    edges: [(p0, p1, kind behind)], collinear pieces with the same kind joined."""
    x0, x1, y0, y1 = rect
    koe = [k for k in koe if k[1] > x0 + 1e-6 and k[0] < x1 - 1e-6 and k[3] > y0 + 1e-6 and k[2] < y1 - 1e-6]
    xs = _werte([x0, x1] + [v for k in koe for v in k[:2] if x0 < v < x1])
    ys = _werte([y0, y1] + [v for k in koe for v in k[2:4] if y0 < v < y1])
    frei = [[not any(k[0] < (xs[i] + xs[i + 1]) / 2 < k[1] and k[2] < (ys[j] + ys[j + 1]) / 2 < k[3] for k in koe)
             for j in range(len(ys) - 1)] for i in range(len(xs) - 1)]

    def f(i, j):
        return 0 <= i < len(xs) - 1 and 0 <= j < len(ys) - 1 and frei[i][j]
    nach = {}     # directed unit segments with the free cell on their left
    for i in range(len(xs) - 1):
        for j in range(len(ys) - 1):
            if not frei[i][j]:
                continue
            for ok, a, b in ((f(i, j - 1), (i, j), (i + 1, j)), (f(i + 1, j), (i + 1, j), (i + 1, j + 1)),
                             (f(i, j + 1), (i + 1, j + 1), (i, j + 1)), (f(i - 1, j), (i, j + 1), (i, j))):
                if not ok:
                    nach.setdefault(a, []).append(b)
    schleifen = []
    while nach:
        start = next(iter(nach))
        weg, p, d_alt = [start], start, None
        while True:
            ziele = nach[p]
            if len(ziele) > 1 and d_alt is not None:     # pinch point: turn left first
                def drehung(q, p=p):
                    d = (q[0] - p[0], q[1] - p[1])
                    return -(d_alt[0] * d[1] - d_alt[1] * d[0])
                ziele.sort(key=drehung)
            q = ziele.pop(0)
            if not ziele:
                del nach[p]
            d_alt = (q[0] - p[0], q[1] - p[1])
            p = q
            if p == start:
                break
            weg.append(p)
        schleifen.append(weg)
    out = []
    for weg in schleifen:
        pts = [(xs[i], ys[j]) for i, j in weg]
        if abs(_flaeche_s(pts)) < KLEIN:
            continue
        stuecke = []
        for k, p in enumerate(pts):
            q = pts[(k + 1) % len(pts)]
            d = (q[0] - p[0], q[1] - p[1])
            n = math.hypot(*d)
            m = ((p[0] + q[0]) / 2 + d[1] / n * 1e-3, (p[1] + q[1]) / 2 - d[0] / n * 1e-3)   # just right of it
            art = _art_bei(*m, rect, koe)
            richt = (round(d[0] / n), round(d[1] / n))
            if stuecke and stuecke[-1][3] == richt and stuecke[-1][2] == art:
                stuecke[-1] = (stuecke[-1][0], q, art, richt)
            else:
                stuecke.append((p, q, art, richt))
        if len(stuecke) > 1 and stuecke[-1][3] == stuecke[0][3] and stuecke[-1][2] == stuecke[0][2]:
            stuecke[0] = (stuecke[-1][0], stuecke[0][1], stuecke[0][2], stuecke[0][3])
            stuecke.pop()
        ecken = []
        for k, s in enumerate(stuecke):          # polygon: only the corners
            if stuecke[k - 1][3] != s[3]:
                ecken.append(s[0])
        out.append((ecken, [(p, q, art) for p, q, art, _ in stuecke]))
    return out


def _teile(schleifen) -> list:
    """Outer loops with their holes: [(outer points, [hole points], all edges)]."""
    aussen = [s for s in schleifen if _flaeche_s(s[0]) > 0]
    loecher = [s for s in schleifen if _flaeche_s(s[0]) < 0]
    out = []
    for pts, kanten in aussen:
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        drin = [h for h in loecher if min(xs) < h[0][0][0] < max(xs) and min(ys) < h[0][0][1] < max(ys)]
        out.append((pts, [h[0] for h in drin], kanten + [k for h in drin for k in h[1]]))
    return out


def _rect(r):
    return (r["x0"], r["x1"], r["y0"], r["y1"])


# --- stair rooms -------------------------------------------------------------------------------------
def _treppen_ende(g: int) -> tuple[float, bool]:
    """North end of the floor landing in a stair room (core 1 coordinates) and whether a flight starts there."""
    key = KEYS[g]
    ende = R.Y_LAUF_G.get(key, math.inf)
    if g > 0:
        ende = min(ende, R.TREPPENLOCH_G[KEYS[g - 1]][2])     # the hole in the slab under the storey
    return ende, key in R.Y_LAUF_G


def _treppe_koerper(g: int, r, zurueck: float = 0.0) -> list:
    """The part of a stair room north of its floor landing (flights, hole), as a body."""
    if not r["name"].startswith("Treppenhaus"):
        return []
    ende, _ = _treppen_ende(g)
    q = (R.TREPPE[0] - 1, R.TREPPE[1] + 1, ende - zurueck, R.TREPPE[3] + 1)
    return [(*(q if r["name"].endswith("1") else R.dreh_r(q)), "treppe")]


# --- skirting, wall tiles: openings on an edge ---------------------------------------------------------
def _tuerluecken(b, g: int, rr, p0, p1) -> list[tuple]:
    """Door openings on an edge (u0, u1 along it): the doors of the specification near its line and
    every recorded opening there reaching down to the floor (doors of part A, the lift door)."""
    lang = math.dist(p0, p1)
    d = ((p1[0] - p0[0]) / lang, (p1[1] - p0[1]) / lang)
    waag = abs(d[1]) < 1e-9
    out = []
    for t in S.tueren(g, rr):
        if (t["seite"] in "SN") != waag:
            continue
        c, e = (t["y"], p0[1]) if waag else (t["x"], p0[0])
        if abs(c - e) > 0.25:
            continue
        u = (t["x"] - p0[0]) * d[0] + (t["y"] - p0[1]) * d[1]
        w = S.TUEREN[t["typ"]][2] / 2
        if u + w > 0 and u - w < lang:
            out.append((u - w, u + w))
    for u0, u1, z0, _, _ in b._loecher_an(p0, p1, 0.02, False):
        if z0 <= FFB[g] + 0.01:
            out.append((u0, u1))
    return out


def sockel(b, g: int, rr, space, kanten, schluessel: str, hoehe: float, dicke: float, name: str, kg):
    """Skirting along every walled edge of a room as ONE element, interrupted at doors."""
    z = FFB[g]
    items, laenge = [], 0.0
    for p0, p1, art in kanten:
        lang = math.dist(p0, p1)
        if art not in WANDARTEN or lang < 0.05:
            continue
        d = ((p1[0] - p0[0]) / lang, (p1[1] - p0[1]) / lang)
        n = (-d[1], d[0])
        luecken = [(u0, u1, 0.0, hoehe) for u0, u1 in _tuerluecken(b, g, rr, p0, p1)]
        for u0, u1, _, _ in b._stuecke(lang, hoehe, luecken):
            if u1 - u0 < 0.03:
                continue
            pts = [(p0[0] + d[0] * u + n[0] * v, p0[1] + d[1] * u + n[1] * v)
                   for u, v in ((u0, 0.0), (u1, 0.0), (u1, dicke), (u0, dicke))]
            items.append(b.sb.extrude(b.sb.polyline([tuple(map(float, p)) for p in pts], closed=True), hoehe,
                                      position=(0.0, 0.0, 0.0)))
            laenge += u1 - u0
    if not items:
        return None
    el = b.element(schluessel, name, KEYS[g], matrix(0, 0, z), b._items(items), raum=space, kg=kg)
    b.menge(el, PSET_MENGEN, Length=laenge)
    return el


def _vorwand_spanne(p0, p1, zonen) -> list[tuple]:
    """Spans (u0, u1) of an edge that lie in an installation wall zone (the wall stands in front of it)."""
    lang = math.dist(p0, p1)
    d = ((p1[0] - p0[0]) / lang, (p1[1] - p0[1]) / lang)
    out = []
    for x0, x1, y0, y1, _ in zonen:
        if abs(d[1]) < 1e-9:
            if not (y0 - 1e-3 <= p0[1] <= y1 + 1e-3):
                continue
            a, e = sorted(((x0 - p0[0]) * d[0], (x1 - p0[0]) * d[0]))
        else:
            if not (x0 - 1e-3 <= p0[0] <= x1 + 1e-3):
                continue
            a, e = sorted(((y0 - p0[1]) * d[1], (y1 - p0[1]) * d[1]))
        a, e = max(a, 0.0), min(e, lang)
        if e - a > 1e-3:
            out.append((a, e))
    return out


def fliesen(b, g: int, rr, r, space, nr: str, oben: float) -> int:
    """Wall tiles of a tiled room, one element per wall edge: on the walls up to `oben` above the FFB
    (behind an installation wall only above it), and on the face of the installation walls up to its top."""
    z = FFB[g]
    koe = koerper(g)
    zonen = [k for k in koe if k[4] == "vorwand" and k[0] >= r["x0"] - 1e-6 and k[1] <= r["x1"] + 1e-6
             and k[2] >= r["y0"] - 1e-6 and k[3] <= r["y1"] + 1e-6]
    n = 0
    ohne = [k for k in koe if k[4] != "vorwand"]
    for teil in _teile(umriss(_rect(r), ohne)):
        for p0, p1, art in teil[2]:
            if art not in WANDARTEN or math.dist(p0, p1) < 0.05:
                continue
            extra = [(u0, u1, z - 0.01, z + VORWAND_HOEHE) for u0, u1 in _vorwand_spanne(p0, p1, zonen)]
            extra += [(u0, u1, z - 0.01, z + TUER_HOEHE) for u0, u1 in _tuerluecken(b, g, rr, p0, p1)]
            n += 1
            b.bekleidung("FL-W", f"Wandfliesen {nr} {n}", KEYS[g], p0, p1, z, oben, FLIESE_WAND, abstand=0.02,
                         loecher=extra, raum=space, Seite_Raum=_seite(p0, p1))
    for teil in _teile(umriss(_rect(r), koe)):
        for p0, p1, art in teil[2]:
            if art != "vorwand" or math.dist(p0, p1) < 0.05:
                continue
            n += 1
            b.bekleidung("FL-W", f"Wandfliesen {nr} {n} Vorwand", KEYS[g], p0, p1, z, VORWAND_HOEHE, FLIESE_WAND,
                         raum=space, Seite_Raum=_seite(p0, p1))
    return n


def _seite(p0, p1) -> str:
    """The room side a wall edge faces (the free area lies to the left of p0 → p1)."""
    dx, dy = p1[0] - p0[0], p1[1] - p0[1]
    if abs(dy) < 1e-9:
        return "S" if dx > 0 else "N"
    return "O" if dy > 0 else "W"


# --- acoustic panels ------------------------------------------------------------------------------------
BEFUNDE: list[str] = []


def _ueber(a, b, luft=0.0) -> bool:
    return a[0] < b[1] + luft and b[0] < a[1] + luft and a[2] < b[3] + luft and b[2] < a[3] + luft


def segel_lage(g: int, p) -> tuple[tuple, bool]:
    """An acoustic panel of ``S.segel`` moved along its long side until it keeps SEGEL_LUFT from every beam;
    (panel, True) if that is not possible within half a module (then it hangs below the beams)."""
    balken, _ = unterzuege(g)
    x0, x1, y0, y1 = p
    laengs_x = x1 - x0 > y1 - y0
    for _ in range(3):
        treffer = [u for u in balken if _ueber((x0, x1, y0, y1), u, SEGEL_LUFT - 1e-6)]
        if not treffer:
            return (x0, x1, y0, y1), False
        u = treffer[0]
        if laengs_x:
            s = (u[0] - SEGEL_LUFT - x1) if (u[0] + u[1]) / 2 > (x0 + x1) / 2 else (u[1] + SEGEL_LUFT - x0)
            x0, x1 = x0 + s, x1 + s
        else:
            s = (u[2] - SEGEL_LUFT - y1) if (u[2] + u[3]) / 2 > (y0 + y1) / 2 else (u[3] + SEGEL_LUFT - y0)
            y0, y1 = y0 + s, y1 + s
        if abs(s) > S.MODUL / 2:
            break
    return p, True


# --- per room -----------------------------------------------------------------------------------------
def boden(b, g: int, i: int, rr) -> None:
    """Screed, covering, skirting, wall tiles and ceiling of room i on storey g."""
    r = rr[i]
    if r["belag"] == "-":
        return
    key = KEYS[g]
    z = FFB[g]
    space = raum(b, g, i)
    nr = raum_nummer(g, i)
    belag = r["belag"]
    d = BELAG_DICKE[belag]
    koe = list(koerper(g)) + _treppe_koerper(g, r)
    teile = _teile(umriss(_rect(r), koe))
    if len(teile) != 1:
        BEFUNDE.append(f"{nr} {r['name']}: Boden in {len(teile)} Teilen")
    matte = []
    if r["name"] == "Eingangshalle":
        _, mx0, mx1, my0, my1 = next(e for e in S.einbauten(g) if e[0] == "Sauberlaufmatte")
        matte = [(mx0, mx1, my0, my1, "matte")]
        b.schicht("SLM", f"Sauberlaufmatte {nr}", key, [(mx0, my0), (mx1, my0), (mx1, my1), (mx0, my1)], z - d, d,
                  raum=space, kg=_kg(g, "353"))
    belag_teile = _teile(umriss(_rect(r), koe + matte)) if matte else teile
    for k, (pts, loecher, _) in enumerate(teile):
        zusatz = f" Teil {k + 1}" if len(teile) > 1 else ""
        b.schicht("EST", f"Estrich {nr} {r['name']}{zusatz}", key, pts, z - S.AUFBAU, S.AUFBAU - d, loecher=loecher,
                  raum=space, kg=_kg(g, "353"))
    for k, (pts, loecher, _) in enumerate(belag_teile):
        zusatz = f" Teil {k + 1}" if len(belag_teile) > 1 else ""
        b.schicht(BELAG_KEY[belag], f"{NAME[belag]} {nr} {r['name']}{zusatz}", key, pts, z - d, d, loecher=loecher,
                  raum=space, kg=_kg(g, "353" if belag == "BES" else None))
    if belag in SOCKEL:
        s_key, s_h, s_d = SOCKEL[belag]
        kanten = [k for t in teile for k in t[2]]
        ende, lauf = _treppen_ende(g)
        if r["name"].startswith("Treppenhaus") and lauf:   # end at the covering of the first riser
            sk = list(koerper(g)) + _treppe_koerper(g, r, STUFE)
            kanten = [k for t in _teile(umriss(_rect(r), sk)) for k in t[2]]
        sockel(b, g, rr, space, kanten, s_key, s_h, s_d, f"Sockel {nr} {r['name']}", _kg(g, "353"))
    oben_decke = UK_UNTERDECKE if r["decke"] in DECKE_KEY else S.decke_uk(g, r) - z
    if belag == "FLI":
        fliesen(b, g, rr, r, space, nr, oben_decke)
    if r["decke"] in DECKE_KEY:
        u_key, u_d = DECKE_KEY[r["decke"]]
        balken, uk_balken = unterzuege(g)
        dk = [k for k in koerper(g) if k[4] != "vorwand"]
        if uk_balken is not None and uk_balken < z + UK_UNTERDECKE + u_d:
            dk += list(balken)
        dteile = _teile(umriss(_rect(r), dk))
        for k, (pts, loecher, _) in enumerate(dteile):
            zusatz = f" Teil {k + 1}" if len(dteile) > 1 else ""
            b.schicht(u_key, f"Unterdecke {nr} {r['name']}{zusatz}", key, pts, z + UK_UNTERDECKE, u_d,
                      loecher=loecher, raum=space)
    if r["decke"] == "AKS":
        oben = S.decke_uk(g, r)
        for k, p in enumerate(S.segel([r])):
            (x0, x1, y0, y1), tief = segel_lage(g, p)
            z_uk = oben - SEGEL_ABHANG - SEGEL
            if tief:
                z_uk = unterzuege(g)[1] - SEGEL_LUFT - SEGEL
                BEFUNDE.append(f"{nr} {r['name']}: Akustiksegel {k + 1} unter den Unterzug gehängt")
            b.segel("AKS", f"Akustiksegel {nr} {k + 1}", key, x0, x1, y0, y1, z_uk, dicke=SEGEL, raum=space)


# --- stairs ---------------------------------------------------------------------------------------------
def treppenbelag(b, g: int) -> None:
    """Betonwerkstein on both flights and the intermediate landing of the stairs from storey g up, on the raw
    stair of ``rohbau.treppen`` (which lies STEIN below the finished surfaces); clear of the core plaster."""
    key = KEYS[g]
    n = R.STEIGUNGEN.get(key)
    if not n:
        return
    rr = S.raeume(g)
    h, gg = (FFB[g + 1] - FFB[g]) / n, S.TREPPE_AUFTRITT
    m = n // 2
    breite = R.LAUFBREITE_G.get(key, R.LAUFBREITE) - PUTZ
    z_podest = FFB[g] + m * h
    x0, x1, _, y1 = R.TREPPE
    y_lauf = R.Y_LAUF_G[key]
    y_podest = round(y_lauf + (m - 1) * gg, 4)
    for nr, f, dw in ((1, lambda p: p, 0), (2, R.dreh, 180)):
        name = f"Treppe {nr}"
        i = next(k for k, r in enumerate(rr) if r["name"] == f"Treppenhaus {nr}")
        space = raum(b, g, i)
        for k, (p, z, winkel, stufen) in enumerate((((x1 - PUTZ, y_lauf), FFB[g], 90, m),
                                                    ((x0 + PUTZ, y_podest), z_podest, 270, n - m))):
            items = []
            for s in range(stufen):
                items.append(b.quader(s * gg - STUFE, 0.0, s * h, STUFE, breite, h - STEIN))     # riser
                if s < stufen - 1:
                    items.append(b.quader(s * gg, 0.0, (s + 1) * h - STEIN, gg, breite, STEIN))  # tread
            x, y = f(p)
            el = b.element("BWS-L", f"Stufenbelag {name} {key} Lauf {k + 1}", key, matrix(x, y, z, winkel + dw),
                           b._items(items), raum=space, Stufen=stufen - 1, Setzstufen=stufen)
            b.menge(el, "Qto_CoveringBaseQuantities", NetArea=breite * ((stufen - 1) * gg + stufen * (h - STEIN)))
            b.menge(el, PSET_MENGEN, Length=breite * (stufen - 1))
        podest = [f(q) for q in R.rechteck(x0 + PUTZ, x1 - PUTZ, y_podest, y1 - PUTZ)]
        b.schicht("BWS-P", f"Podestbelag {name} {key}", key, podest, z_podest - STEIN, STEIN, raum=space)


def bauen(b) -> None:
    BEFUNDE.clear()
    for g in range(len(KEYS)):
        rr = S.raeume(g)
        for i in range(len(rr)):
            raum(b, g, i)
            boden(b, g, i, rr)
        treppenbelag(b, g)
    for t in BEFUNDE:
        print("belaege:", t)
