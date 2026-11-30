"""Kastanienhof, part B: the precast concrete skeleton (Betonfertigteile) from the EG up.

Precast columns per storey at the axis crossings (``S.stuetzen``), with a corbel under every
beam end that sits on them; precast beams along the four axis lines of each wing
(``S.unterzuege``), one per span and slab level, between the column faces or the faces of the
core walls; precast slab panels 2,70 m wide (``S.deckenplatten``) over the EG and the 1. OG,
with the holes of the WC shafts; the same panels as roof panels over the 2. OG; the precast
parapet parts outside and to the courtyard.

The two core squares are cast in place (part A, ``rohbau``): no column, beam or panel there.
Their place comes from the specification (``S.stuetzen``, ``S.unterzuege``, ``S.deckenplatten``,
``S.STB_WAENDE``), not from ``rohbau.py``.

Elements of the slab over storey g (beams, panels) belong to storey g.
Every number comes from ``spezifikation``. A size it does not give is marked ANNAHME.
"""

from __future__ import annotations

from ...modell import matrix
from . import spezifikation as S

FARBEN = {"Beton Fertigteil": (0.74, 0.73, 0.70)}

# Bauteilschlüssel → (IFC class, predefined type, description, material, DIN 276 cost group)
BAUTEILE = {
    "FT-S-A": ("IfcColumn", "COLUMN", "Fertigteilstütze C45/55, 40 × 40 cm, in der Fassadenebene, mit Konsolen",
               "Beton Fertigteil", "333"),
    "FT-S-I": ("IfcColumn", "COLUMN", "Fertigteilstütze C45/55, 40 × 40 cm, innen, mit Konsolen",
               "Beton Fertigteil", "343"),
    "FT-U": ("IfcBeam", "BEAM", "Fertigteil-Unterzug C45/55, 40/45 cm, auf Konsolen", "Beton Fertigteil", "351"),
    "FT-D": ("IfcSlab", "FLOOR", "Fertigteil-Deckenplatte 2,70 m breit, d=30 cm mit Aufbeton", "Beton Fertigteil", "351"),
    "FT-DA": ("IfcSlab", "ROOF", "Fertigteil-Dachplatte 2,70 m breit, d=30 cm mit Aufbeton", "Beton Fertigteil", "361"),
    "FT-AT": ("IfcWall", "PARAPET", "Attika-Fertigteil C45/55, d=40 cm, je Feld 5,40 m", "Beton Fertigteil", "361"),
}

KEYS = [k for k, _, _ in S.GESCHOSSE]
FFB = [z for *_, z in S.GESCHOSSE]
AX, L = S.AX, S.L
OBEN = range(1, len(S.GESCHOSSE))              # storeys with precast structure: EG, 1. OG, 2. OG

# --- assumptions (ANNAHME): sizes the specification does not give -------------------------------
KONSOLE = (0.25, 0.35)              # ANNAHME: corbel 25 cm out, 35 cm deep, as wide as the column
FUGE_PLATTE = 0.01                  # ANNAHME: joint between slab panels 1 cm
# ANNAHME: precast parapet 40 cm thick = the whole zone ATTIKA_ZONE of the gate 1 section (0,05 .. 0,45 m
# outside the façade axis), from the underside of the roof slab up to ATTIKA (the cover lies on top, part C);
# one part per 5,40 m bay, joints 2 cm. South and north parts run round the outer corners, west and east
# parts stop between them; in the courtyard the other way round.
ATTIKA_FELD, FUGE_ATTIKA = S.FELD, 0.02
# ANNAHME: clear WC shaft 0,60 × 1,00 m between WC Damen and WC Herren on their partition line, at the
# corridor-side end of the WCs (as Ziegelhof's S.SCHACHT_WC). The geometry of the shaft walls is part A's
# decision; the coordinator must align the two. The panels over the EG and the 1. OG get the hole; the
# roof panels stay closed (the shaft is vented through the roof by part C if needed).
_xm, _yv = AX[6] + S.MODUL, AX[2] + 2.0      # as S.ecke_wc: partition WC Damen | WC Herren, end of the Vorräume
SCHAECHTE = [(_xm - 0.30, _xm + 0.30, _yv, _yv + 1.00)]
SCHAECHTE.append(tuple(round(L - v, 3) for v in (SCHAECHTE[0][1], SCHAECHTE[0][0], SCHAECHTE[0][3], SCHAECHTE[0][2])))


def roh(g: int) -> float:
    """Top of the slab under storey g (where its columns stand)."""
    return FFB[g] - S.AUFBAU


def uk(g: int) -> float:
    """Underside of the slab over storey g (top of its beams and columns)."""
    return S.decke_uk(g)


def _stuetzenorte(g: int) -> dict:
    return {(x, y): art for x, y, art in S.stuetzen(g)}


def _auf_fassade(x0, y0, x1, y1) -> bool:
    """True for a beam on an outer façade line or on a courtyard façade line."""
    h0, h1 = S.HOF
    if y0 == y1:
        return y0 in (0.0, L) or (y0 in (h0, h1) and h0 - 1e-6 <= x0 and x1 <= h1 + 1e-6)
    return x0 in (0.0, L) or (x0 in (h0, h1) and h0 - 1e-6 <= y0 and y1 <= h1 + 1e-6)


def unterzuege_und_stuetzen(b, g: int) -> None:
    """Beams under the slab over storey g, then the columns of storey g with a corbel under each beam end."""
    orte = _stuetzenorte(g)
    konsolen: dict = {p: [] for p in orte}
    seat = uk(g) - S.UNTERZUG[1]
    uz = S.unterzuege()
    # core corners where a beam along x ends: a beam along y ending there stops at that beam's face
    x_enden = {p for x0, y0, x1, y1 in uz if y0 == y1 for p in ((x0, y0), (x1, y1)) if p not in orte}
    for x0, y0, x1, y1 in uz:
        enden = []
        for p, seite in (((x0, y0), "O" if y0 == y1 else "N"), ((x1, y1), "W" if y0 == y1 else "S")):
            if p in orte:                       # on a column: stops at its face, sits on a corbel
                enden.append(S.STUETZE / 2)
                konsolen[p].append((seite, seat, *KONSOLE))
            elif x0 == x1 and p in x_enden:     # ANNAHME: at a core corner beside a beam along x, it stops at
                enden.append(S.UNTERZUG[0] / 2)  # that beam's side (bearing on the core corner: part A)
            else:                               # at a core corner: sits on the cast-in-place core wall
                enden.append(S.WAND_KERN / 2)
        b.unterzug("FT-U", f"Unterzug {x0:g}/{y0:g}–{x1:g}/{y1:g} {KEYS[g]}", KEYS[g], (x0, y0), (x1, y1), uk(g),
                   *S.UNTERZUG, ende=tuple(enden), aussen=_auf_fassade(x0, y0, x1, y1), brand="R 90")
    for (x, y), art in orte.items():
        b.fertigteilstuetze("FT-S-A" if art == "aussen" else "FT-S-I", f"Stütze {x:g}/{y:g} {KEYS[g]}", KEYS[g], x, y,
                            roh(g), uk(g) - roh(g), S.STUETZE, S.STUETZE, konsolen=konsolen[(x, y)],
                            aussen=art == "aussen", brand="R 90")


def _schnitt(platte, loch):
    """The part of the rectangle `loch` inside the panel rectangle, as a polygon, or None."""
    x0, x1 = max(platte[0], loch[0]), min(platte[1], loch[1])
    y0, y1 = max(platte[2], loch[2]), min(platte[3], loch[3])
    if x1 - x0 < 1e-6 or y1 - y0 < 1e-6:
        return None
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def platten(b, g: int) -> None:
    """Slab panels over storey g: floor panels over EG and 1. OG (with the shaft holes), roof panels over the 2. OG."""
    dach = g == len(S.GESCHOSSE) - 1
    z_ok = uk(g) + S.DECKE
    for x0, x1, y0, y1 in S.deckenplatten():
        loecher = [] if dach else [p for p in (_schnitt((x0, x1, y0, y1), s) for s in SCHAECHTE) if p]
        art = "Dachplatte" if dach else "Deckenplatte"
        b.deckenplatte("FT-DA" if dach else "FT-D", f"{art} {x0:g}/{y0:g} {KEYS[g]}", KEYS[g], x0, x1, y0, y1, z_ok,
                       S.DECKE, fuge=FUGE_PLATTE, aussparungen=loecher, brand="REI 90",
                       aussen=dach)


def attika(b) -> None:
    """Precast parapet parts on the roof slab's edge, outside and to the courtyard."""
    g = len(S.GESCHOSSE) - 1
    z = uk(g) - S.BAND_UNTER_DECKE              # down to the top of the 2. OG façade elements, like the bands
    hoehe = S.ATTIKA - z
    o0, o1 = S.ATTIKA_ZONE
    d = o1 - o0
    h = FUGE_ATTIKA / 2
    for seite, a, v, lo, hi, sg, hof in S.FASSADEN:
        durch = (a == "y") != hof               # this line's parts run round the corners
        e = (o1 if durch else o0) * (-1 if hof else 1)    # how far the parts reach past the axis ends
        lo_, hi_ = lo - e, hi + e
        n = round((hi - lo) / ATTIKA_FELD)
        grenzen = [lo_] + [lo + k * ATTIKA_FELD for k in range(1, n)] + [hi_]
        q0 = v + sg * o0                        # face towards the roof
        for k in range(n):
            s0, s1 = grenzen[k] + h, grenzen[k + 1] - h
            innen = min(q0, q0 + sg * d)            # low edge of the zone across the line
            # the box lies on local +Y; turned by 90° local +Y points to −x
            ort = matrix(s0, innen, z) if a == "y" else matrix(innen + d, s0, z, 90.0)
            b.element("FT-AT", f"Attika {seite} {k + 1}", KEYS[g], ort, b.box(s1 - s0, hoehe, d), aussen=True, tragend=False,
                      Herstellung="Fertigteil", Seite=seite)


def bauen(b) -> None:
    for g in OBEN:
        unterzuege_und_stuetzen(b, g)
        platten(b, g)
    attika(b)
