"""Kastanienhof, part A: the cast-in-place structure (Rohbau).

Excavation of the whole square and backfilling of the working space; strip foundations under
the basement outer walls, the cores and the load-bearing walls at the courtyard edge, pad
foundations under the basement columns; ground slab with the lift pit; basement outer walls,
the load-bearing inner walls along the courtyard edge, the basement columns; the slab over
the basement in four wings and the lower courtyard slab; the two cores on every storey (walls
with the door openings of the stairs and the lift, the cast-in-place slab fields with their
holes, small corbels for the precast beams at the courtyard corners); both stairs (flights
and intermediate landings, structure only) from the UG to the 2. OG; the masonry partitions
of the basement with their door openings; the masonry walls of the two WC shafts.

Every number comes from ``spezifikation``. A size it does not give is marked ANNAHME where it
is set. The precast skeleton (EG upwards) is part B, the façade and all build-ups part C.
"""

from __future__ import annotations

import math

import ifcopenshell.api.geometry

from ...detail import PSET_MENGEN
from ...modell import matrix
from .. import rahmen
from . import spezifikation as S

FARBEN = {"Beton": (0.62, 0.63, 0.64), "Mauerwerk": (0.86, 0.80, 0.70), "Erde": (0.55, 0.42, 0.30)}

# Bauteilschlüssel → (IFC class, predefined type, description, material, DIN 276 cost group)
BAUTEILE = {
    "AUS": ("IfcBuildingElementProxy", "USERDEFINED",
            "Baugrube des Untergeschosses (ganzes Quadrat, auch unter dem Hof), geböscht, Aushub abfahren", "Erde", "311"),
    "VER": ("IfcBuildingElementProxy", "USERDEFINED", "Verfüllung Arbeitsraum, lagenweise verdichtet", "Erde", "311"),
    "FU-S": ("IfcFooting", "STRIP_FOOTING", "Streifenfundament Stahlbeton C25/30, 100 × 60 cm (Außenwände, Kerne)",
             "Beton", "322"),
    "FU-SI": ("IfcFooting", "STRIP_FOOTING", "Streifenfundament Stahlbeton C25/30, 60 × 60 cm (Innenwände am Hof)",
              "Beton", "322"),
    "FU-E": ("IfcFooting", "PAD_FOOTING", "Einzelfundament Stahlbeton C25/30, 160 × 160 × 40 cm", "Beton", "322"),
    "BP": ("IfcSlab", "BASESLAB", "Bodenplatte WU-Beton C30/37, d=30 cm", "Beton", "322"),
    "BP-U": ("IfcSlab", "BASESLAB", "Sohle Aufzugsunterfahrt WU-Beton C30/37, d=30 cm", "Beton", "322"),
    "KW": ("IfcWall", "SOLIDWALL", "Kelleraußenwand WU-Beton C30/37, d=30 cm", "Beton", "331"),
    "KW-U": ("IfcWall", "SOLIDWALL", "Wand Aufzugsunterfahrt WU-Beton C30/37, d=30 cm", "Beton", "331"),
    "KI": ("IfcWall", "SOLIDWALL", "tragende Innenwand UG am Hofrand Stahlbeton C30/37, d=30 cm", "Beton", "341"),
    "STZ-U": ("IfcColumn", "COLUMN", "Stütze UG Ortbeton C30/37, 40 × 40 cm", "Beton", "343"),
    "DE-U": ("IfcSlab", "FLOOR", "Decke über UG Stahlbeton C30/37, d=30 cm", "Beton", "351"),
    "DE-UH": ("IfcSlab", "FLOOR", "Hofdecke über UG (tiefer liegend) WU-Beton C30/37, d=35 cm", "Beton", "351"),
    "KERN": ("IfcWall", "SHEAR", "Kernwand Stahlbeton C30/37, d=25 cm", "Beton", "341"),
    "KERN-D": ("IfcSlab", "FLOOR", "Deckenfeld im Kern Ortbeton C30/37, d=30 cm", "Beton", "351"),
    "KERN-DA": ("IfcSlab", "ROOF", "Dachdeckenfeld im Kern Ortbeton C30/37, d=30 cm", "Beton", "361"),
    "KERN-K": ("IfcBuildingElementProxy", "USERDEFINED",
               "Auflagerkonsole Ortbeton an der Kernwand für den Fertigteil-Unterzug, 40 × 22,5 × 30 cm", "Beton", "351"),
    "TR": ("IfcStair", "HALF_TURN_STAIR", "Treppe zweiläufig gegenläufig mit Zwischenpodest, Stahlbeton", "Beton", "351"),
    "TR-L": ("IfcStairFlight", "STRAIGHT", "Treppenlauf Stahlbeton", "Beton", "351"),
    "TR-P": ("IfcSlab", "LANDING", "Zwischenpodest Stahlbeton Ortbeton, d=20 cm", "Beton", "351"),
    "MW-F": ("IfcWall", "SOLIDWALL", "Flurwand UG Kalksandstein, d=17,5 cm, nichttragend", "Mauerwerk", "342"),
    "MW-T": ("IfcWall", "SOLIDWALL", "Trennwand UG Kalksandstein, d=11,5 cm, nichttragend", "Mauerwerk", "342"),
    "MW-S": ("IfcWall", "SOLIDWALL", "Schachtwand WC Kalksandstein, d=11,5 cm", "Mauerwerk", "342"),
}

# wall types that ``detail.WANDTYPEN`` does not have
WANDTYPEN = {
    "STB25": ("Kernwand Stahlbeton C30/37, d=25 cm", "SHEAR",
              [("Stahlbeton C30/37", "concrete", S.WAND_KERN)], dict(tragend=True, brand="REI 90")),
    "STB30": ("Stahlbetonwand C30/37, d=30 cm", "SOLIDWALL",
              [("Stahlbeton C30/37", "concrete", 0.30)], dict(tragend=True, brand="REI 90")),
    "MW175": ("Mauerwerk Kalksandstein, d=17,5 cm", "SOLIDWALL",
              [("Kalksandstein KS 12-1,8", "masonry", 0.175)], dict(tragend=False, brand="EI 90")),
}

KEYS = [k for k, _, _ in S.GESCHOSSE]
FFB = [z for _, _, z in S.GESCHOSSE]
UG = KEYS[0]
L = S.L
AX = S.AX
K = S.WAND_KERN / 2                         # core walls: centred on the axes
E = S.KELLERWAND / 2                        # basement outer wall: centred on the axis (as the gate 1 section)
C = S.STUETZE / 2
F = S.FUNDAMENT_STREIFEN_BREITE / 2

BP_OK = FFB[0] - S.AUFBAU                   # top of the ground slab: -3,75
BP_UK = BP_OK - S.BODENPLATTE               # -4,05
DE_U_OK = FFB[1] - S.AUFBAU                 # top of the slab over the UG: -0,15
HOF_ROH = S.HOF_OK - S.HOF_AUFBAU           # top of the courtyard slab: -0,60

# --- assumptions (ANNAHME): sizes the specification does not give ---------------------------------
H_STREIFEN = BP_UK - S.UK_FUNDAMENT         # ANNAHME: strips from UK_FUNDAMENT up to the ground slab: 0,60
H_EINZEL = H_STREIFEN - S.FUNDAMENT_EINZEL[1]   # ANNAHME: pads from 0,20 above UK_FUNDAMENT up: 0,40
F_HOF = 0.30                                # ANNAHME: strip under the courtyard-edge walls 0,60 wide, centred on the axis
KI = (0.10, 0.20)                           # ANNAHME: courtyard-edge walls 30 cm, from 0,10 inside the axis to 0,20
                                            # into the courtyard (flush with the column faces on the courtyard side)
ARBEITSRAUM = 1.00                          # ANNAHME: foot of the pit slope 1,00 m from the axis
BOESCHUNG = 1 / math.tan(math.radians(60))  # ANNAHME: slope 60° (stiff cohesive soil, DIN 4124)
UNTERFAHRT, WAND_U = 1.20, 0.30             # ANNAHME: lift pit 1,20 m below the UG floor, walls and floor 30 cm
AUFZUG_TUER = (1.10, 2.20)                  # ANNAHME: shell opening of the lift door (door 0,90 × 2,10 m)
TUER_HOEHE = 2.135                          # ANNAHME: shell height of all doors (DIN 18100), the widths are in TUEREN
WC_SCHACHT = (32.10, 32.70, 10.10, 11.10)   # ANNAHME: clear WC shaft 0,60 × 1,00 m on the wall between the WCs,
                                            # (as part B cuts it in the precast panels); the other turned by 180°
LAUFBREITE, AUGE = 1.175, 0.10              # ANNAHME: two flights 1,175 m wide, 10 cm apart (2,45 m clear)
# Decided 2026-11-26: the EG (4,00 m) gets 22 risers of 18,2 cm with flights 1,00 m wide and an intermediate
# landing 1,075 m deep (shorter than TREPPE_PODEST, so that 2 × 10 treads fit); the floor landing keeps 1,175 m
LAUFBREITE_G = {"EG": 1.00}
PODEST_G = {"EG": 1.075}
STEIGUNGEN = {"UG": 20, "EG": 22, "1OG": 20}    # ANNAHME: risers per storey, two equal flights; earlier the EG had
                                            # 20 × 20,0 cm (4,00 m does not fit with landings 1,20)
DACHAUSSTIEG = (1.00, 1.00)                 # roof exit over the floor landing of stair 1 (size from part C)
RAUCHABZUG = (1.20, 1.00)                   # smoke vent over the intermediate landing of each stair, x × y (part C)
KONSOLE = (0.40, 0.225, 0.30)               # ANNAHME: corbel width, projection from the wall face, depth


def roh(i: int) -> float:
    """Raw floor of storey i (top of the ground slab or the slab below)."""
    return FFB[i] - S.AUFBAU


def uk(i: int) -> float:
    """Underside of the slab over storey i (ring; the courtyard slab is lower)."""
    return S.decke_uk(i)


def rechteck(x0, x1, y0, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def dreh(p):
    """Turn a point by 180° about the centre of the square (core 1 → core 2, WC 1 → WC 2)."""
    return (round(L - p[0], 4), round(L - p[1], 4))


def dreh_r(r):
    x0, x1, y0, y1 = r
    return (round(L - x1, 4), round(L - x0, 4), round(L - y1, 4), round(L - y0, 4))


def minus(r, h):
    """Rectangle r minus rectangle h: up to four rectangles (x0, x1, y0, y1)."""
    x0, x1, y0, y1 = r
    a0, a1, b0, b1 = h
    if a0 >= x1 or a1 <= x0 or b0 >= y1 or b1 <= y0:
        return [r]
    out = []
    if b0 > y0:
        out.append((x0, x1, y0, b0))
    if b1 < y1:
        out.append((x0, x1, b1, y1))
    m0, m1 = max(y0, b0), min(y1, b1)
    if a0 > x0:
        out.append((x0, a0, m0, m1))
    if a1 < x1:
        out.append((a1, x1, m0, m1))
    return [q for q in out if q[1] - q[0] > 0.05 and q[3] - q[2] > 0.05]


def abzug(rr, loecher):
    for h in loecher:
        rr = [q for r in rr for q in minus(r, h)]
    return rr


# --- plan of the cores (core 1; core 2 is the same turned by 180°) ---------------------------------
A2, A3 = AX[2], AX[3]
M = A2 + S.MODUL                             # 10,80: wall between the lift / vestibule and the stair
KERN_ZUG = [(M - K, A2), (A3, A2), (A3, A3), (A2, A3), (A2, A2 - K)]   # S (at the stair), E, N, W
KERN_INNEN = [("Treppenhauswand", (M, A2 + K), (M, A3 - K)),          # between stair and lift / vestibule
              ("Aufzugsschacht Süd", (A2 + K, M), (M - K, M))]       # between lift and vestibule (lift door)
KERN_KOERPER = [(M - K, A3 + K, A2 - K, A2 + K), (A3 - K, A3 + K, A2 - K, A3 + K), (A2 - K, A3 + K, A3 - K, A3 + K),
                (A2 - K, A2 + K, A2 - K, A3 + K), (M - K, M + K, A2 + K, A3 - K), (A2 + K, M - K, M - K, M + K)]
LIFT = (A2 + K, M - K, M + K, A3 - K)        # clear lift shaft (core 1) = clear shaft (core 2, turned)
TREPPE = (M + K, A3 - K, A2 + K, A3 - K)     # clear stair room
LAUF = (STEIGUNGEN["UG"] // 2 - 1) * S.TREPPE_AUFTRITT
Y_PODEST = TREPPE[3] - S.TREPPE_PODEST      # south edge of the intermediate landing: 12,175
Y_LAUF = round(Y_PODEST - LAUF, 4)           # first riser from the floor landing: 9,565 (floor landing 1,34 deep)
TREPPENLOCH = (TREPPE[0], TREPPE[1], Y_LAUF, TREPPE[3])
# the EG flights are longer: they start at 9,40, and so must the 1. OG flights, which start from the same slab hole
Y_LAUF_EG = round(TREPPE[3] - PODEST_G["EG"] - (STEIGUNGEN["EG"] // 2 - 1) * S.TREPPE_AUFTRITT, 4)
Y_LAUF_G = {"UG": Y_LAUF, "EG": Y_LAUF_EG, "1OG": Y_LAUF_EG}
TREPPENLOCH_G = {g: (TREPPE[0], TREPPE[1], y, TREPPE[3]) for g, y in Y_LAUF_G.items()}   # hole in the slab under g
_xm, _ym = (TREPPE[0] + TREPPE[1]) / 2, (TREPPE[2] + Y_LAUF) / 2
LUKE = (_xm - DACHAUSSTIEG[0] / 2, _xm + DACHAUSSTIEG[0] / 2, _ym - DACHAUSSTIEG[1] / 2, _ym + DACHAUSSTIEG[1] / 2)
_yp = (Y_PODEST + TREPPE[3]) / 2
RWA = (_xm - RAUCHABZUG[0] / 2, _xm + RAUCHABZUG[0] / 2, _yp - RAUCHABZUG[1] / 2, _yp + RAUCHABZUG[1] / 2)
assert Y_LAUF - TREPPE[2] >= S.TREPPE_PODEST - 1e-9, "floor landing shorter than TREPPE_PODEST"
assert 2 * LAUFBREITE + AUGE <= TREPPE[1] - TREPPE[0] + 1e-9


def kerne_r(r):
    """A plan rectangle of core 1 and its twin in core 2."""
    return [r, dreh_r(r)]


# --- free-form bodies -----------------------------------------------------------------------------
def _volumen(v, faces) -> float:
    s = 0.0
    for f in faces:
        a = v[f[0]]
        for b_, c in zip(f[1:-1], f[2:]):
            b, c = v[b_], v[c]
            s += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0])
                  + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6
    return s


def _koerper(v, faces):
    vol = _volumen(v, faces)
    if vol < 0:
        faces = [tuple(reversed(f)) for f in faces]
    return v, faces, abs(vol)


def _ring(profil, x0, y0, x1, y1):
    """The closed profile [(offset outwards, z)] swept around the rectangle (backfilling)."""
    v = []
    for d, z in profil:
        v += [(x0 - d, y0 - d, z), (x1 + d, y0 - d, z), (x1 + d, y1 + d, z), (x0 - d, y1 + d, z)]
    n = len(profil)
    faces = [(k * 4 + i, k * 4 + (i + 1) % 4, (k + 1) % n * 4 + (i + 1) % 4, (k + 1) % n * 4 + i)
             for k in range(n) for i in range(4)]
    return _koerper(v, faces)


def _stumpf(x0, y0, x1, y1, z0, z1, t):
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
         (x0 - t, y0 - t, z1), (x1 + t, y0 - t, z1), (x1 + t, y1 + t, z1), (x0 - t, y1 + t, z1)]
    faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return _koerper(v, faces)


def _freiform(b, schluessel, name, koerper, **eigenschaften):
    rep = ifcopenshell.api.geometry.add_mesh_representation(
        b.f, context=b.body, vertices=[list(k[0]) for k in koerper], faces=[list(k[1]) for k in koerper])
    el = b.element(schluessel, name, UG, matrix(0, 0, 0), rep, **eigenschaften)
    b.menge(el, "Qto_BuildingElementProxyQuantities", NetVolume=sum(k[2] for k in koerper))
    return el


def _klotz(b, schluessel, name, geschoss, r, z0, h, **eigenschaften):
    x0, x1, y0, y1 = r
    el = b.element(schluessel, name, geschoss, matrix(x0, y0, z0), b.platte(rechteck(0, x1 - x0, 0, y1 - y0), h),
                   **eigenschaften)
    b.menge(el, "Qto_BuildingElementProxyQuantities", NetVolume=(x1 - x0) * (y1 - y0) * h)
    return el


# --- earthworks and foundations -------------------------------------------------------------------
def _grube():
    """Outside of the lift pit (concrete included)."""
    x0, x1, y0, y1 = LIFT
    return (x0 - WAND_U, x1 + WAND_U, y0 - WAND_U, y1 + WAND_U)


SOHLE_UK = FFB[0] - UNTERFAHRT - WAND_U      # underside of the pit floor: -5,10


def erdarbeiten(b) -> None:
    unten, oben = S.UK_FUNDAMENT, S.GELAENDE
    t = (oben - unten) * BOESCHUNG
    a = ARBEITSRAUM
    grube = _stumpf(-a, -a, L + a, L + a, unten, oben, t)
    g0, g1, h0, h1 = _grube()
    vertiefung = _stumpf(g0 - 0.25, h0 - 0.25, g1 + 0.25, h1 + 0.25, SOHLE_UK, unten, 0.0)
    _freiform(b, "AUS", "Baugrube", [grube, vertiefung], Transparenz=0.15)
    profil = [(F, unten), (a, unten), (a + t, oben), (E + S.PERIMETER, oben), (E + S.PERIMETER, BP_UK), (F, BP_UK)]
    _freiform(b, "VER", "Verfüllung Arbeitsraum", [_ring(profil, 0.0, 0.0, L, L)], Transparenz=0.35)


def gruendung(b) -> None:
    z = S.UK_FUNDAMENT
    aussen = [("Süd", (-F, L + F, -F, F)), ("Nord", (-F, L + F, L - F, L + F)),
              ("West", (-F, F, F, L - F)), ("Ost", (L - F, L + F, F, L - F))]
    kern1 = [("West", (A2 - F, A2 + F, A2 - K - F, A3 + F)), ("Ost", (A3 - F, A3 + F, A2 - F, A3 + F)),
             ("Nord", (A2 + F, A3 - F, A3 - F, A3 + F)), ("Süd", (M - F, A3 - F, A2 - F, A2 + F)),
             ("Mitte", (M - F, M + F, A2 + F, A3 - F)), ("Aufzug", (A2 + F, M - F, M - F, M + F))]
    kern = [(f"Kern 1 {n}", r) for n, r in kern1] + [(f"Kern 2 {n}", dreh_r(r)) for n, r in kern1]
    streifen = aussen + [(n, q) for n, r in kern for q in abzug([r], [_grube()])]
    for name, (x0, x1, y0, y1) in streifen:
        el = b.fundament("FU-S", f"Streifenfundament {name}", UG, x0, y0, x1, y1, z, H_STREIFEN)
        b.menge(el, PSET_MENGEN, Length=max(x1 - x0, y1 - y0))
    fl = S.FUNDAMENT_EINZEL[0] / 2
    pads = []
    for x, y, _ in S.stuetzen(0):
        r = (x - fl, x + fl, y - fl, y + fl)
        pads.append(r)
        b.fundament("FU-E", f"Einzelfundament {x:g}/{y:g}", UG, r[0], r[2], r[1], r[3], z + S.FUNDAMENT_EINZEL[1],
                    H_EINZEL)
    h0, h1 = S.HOF
    linien = [("Hof Süd", (h0, h1, h0 - F_HOF, h0 + F_HOF)), ("Hof Nord", (h0, h1, h1 - F_HOF, h1 + F_HOF)),
              ("Hof West", (h0 - F_HOF, h0 + F_HOF, h0, h1)), ("Hof Ost", (h1 - F_HOF, h1 + F_HOF, h0, h1))]
    loecher = pads + [r for _, r in kern]
    for name, r in linien:
        for k, (x0, x1, y0, y1) in enumerate(abzug([r], loecher)):
            el = b.fundament("FU-SI", f"Streifenfundament {name} {k + 1}", UG, x0, y0, x1, y1, z, H_STREIFEN)
            b.menge(el, PSET_MENGEN, Length=max(x1 - x0, y1 - y0))
    # ground slab with the hole of the lift pit; the pit below it
    b.decke("BP", "Bodenplatte", UG, rechteck(-E, L + E, -E, L + E), BP_OK, S.BODENPLATTE,
            aussparungen=[rechteck(*LIFT)], aussen=True, brand=None)
    g0, g1, k0, k1 = _grube()
    b.decke("BP-U", "Sohle Aufzugsunterfahrt", UG, rechteck(g0, g1, k0, k1), SOHLE_UK + WAND_U, WAND_U, aussen=True)
    x0, x1, y0, y1 = LIFT
    _wandzug(b, "KW-U", "Wand Aufzugsunterfahrt", UG, rechteck(x0, x1, y0, y1), SOHLE_UK + WAND_U,
              BP_UK - SOHLE_UK - WAND_U, "KW30", seite=-1, geschlossen=True, aussen=True)


# --- basement: outer walls, courtyard-edge walls, columns, slab ----------------------------------
def kellerwaende(b) -> list:
    """Basement outer walls as one closed ring on the axes (mitred corners). Returns their plan bodies."""
    _wandzug(b, "KW", "Kelleraußenwand", UG, rechteck(0.0, L, 0.0, L), BP_OK, uk(0) - BP_OK, "KW30",
              geschlossen=True, aussen=True)
    return [(-E, L + E, -E, E), (-E, L + E, L - E, L + E), (-E, E, -E, L + E), (L - E, L + E, -E, L + E)]


def _stuetzen_auf(achse: str, c: float):
    """Positions of the UG columns on the line x=c (achse 'x') or y=c (achse 'y')."""
    return sorted(y if achse == "x" else x for x, y, _ in S.stuetzen(0) if (x if achse == "x" else y) == c)


def hofwaende(b) -> tuple[list, list]:
    """Load-bearing walls along the courtyard edge under the ring slab, between the columns; the south and west
    edge are built from core 1, north and east turned by 180°. Returns (walls, plan bodies)."""
    h0, h1 = S.HOF
    d0, d1 = KI
    stuecke = []   # (name, line of the face inside, from, to, achse): achse 'y' = wall along x on y = const.
    for achse, start in (("y", h0 + K), ("x", h0 + d1)):    # along x on y=h0 starts at the core face; along y after it
        cuts = [(p - C, p + C) for p in _stuetzen_auf("y" if achse == "y" else "x", h0) if h0 < p < h1 + 1e-6]
        s, out = start, []
        for c0, c1 in cuts:
            if c0 > s + 0.05:
                out.append((s, c0))
            s = max(s, c1)
        stuecke += [(achse, a, e) for a, e in out]
    waende, koerper = [], []
    for nr, (achse, a, e) in enumerate(stuecke):
        if achse == "y":    # wall along x, face line y = h0 - d0, body to the left (+y, courtyard)
            p, q = (a, h0 - d0), (e, h0 - d0)
            r = (a, e, h0 - d0, h0 + d1)
            seite = "Süd"
        else:               # wall along y, drawn southwards so that left is +x (courtyard)
            p, q = (h0 - d0, e), (h0 - d0, a)
            r = (h0 - d0, h0 + d1, a, e)
            seite = "West"
        for p_, q_, r_, s_ in ((p, q, r, seite), (dreh(p), dreh(q), dreh_r(r), {"Süd": "Nord", "West": "Ost"}[seite])):
            w = b.wand("KI", f"Innenwand UG Hof {s_} {min(r_[0], r_[2]):.2f}", UG, p_, q_, BP_OK, uk(0) - BP_OK,
                       "STB30", seite=1, aussen=False)
            waende.append(w)
            koerper.append(r_)
    return waende, koerper


def im_hof(x, y) -> bool:
    return S.HOF[0] < x < S.HOF[1] and S.HOF[0] < y < S.HOF[1]


def stuetzen_ug(b) -> list:
    out = []
    for x, y, _ in S.stuetzen(0):
        oben = HOF_ROH - S.HOF_DECKE if im_hof(x, y) else uk(0)
        b.stuetze("STZ-U", f"Stütze UG {x:g}/{y:g}", UG, x, y, BP_OK, oben - BP_OK, S.STUETZE, S.STUETZE,
                  aussen=False, brand="R 90")
        out.append((x - C, x + C, y - C, y + C))
    return out


def decke_ug(b) -> None:
    """The slab over the UG in four wings (pour sections) and the lower courtyard slab between the courtyard-edge
    walls. Holes: stairs, lift, shaft of core 2, WC shafts."""
    i0, i1 = S.HOF[0] + KI[1], S.HOF[1] - KI[1]          # courtyard faces of the edge walls: 13,70 / 29,50
    wc = [WC_SCHACHT, dreh_r(WC_SCHACHT)]
    loecher_s = [TREPPENLOCH, LIFT, WC_SCHACHT]
    loecher_n = [dreh_r(TREPPENLOCH), dreh_r(LIFT), wc[1]]
    teile = [("Süd", (-E, L + E, -E, i0), loecher_s), ("Nord", (-E, L + E, i1, L + E), loecher_n),
             ("West", (-E, i0, i0, i1), []), ("Ost", (i1, L + E, i0, i1), [])]
    for name, r, loecher in teile:
        b.decke("DE-U", f"Decke über UG {name}", UG, rechteck(*r), DE_U_OK, S.DECKE,
                aussparungen=[rechteck(*h) for h in loecher], aussen=False, brand="REI 90")
    b.decke("DE-UH", "Hofdecke über UG", UG, rechteck(i0, i1, i0, i1), HOF_ROH, S.HOF_DECKE, aussen=True, brand="REI 90")


# --- cores ----------------------------------------------------------------------------------------
def kerne(b, i: int) -> list:
    """Walls of both cores in storey i with the lift door opening. Returns the walls (for the stair doors)."""
    g = KEYS[i]
    z, h = roh(i), uk(i) - roh(i)
    out = []
    for nr, f in ((1, lambda p: p), (2, dreh)):
        zug = _wandzug(b, "KERN", f"Kern {nr} Außenwand {g}", g, [f(p) for p in KERN_ZUG], z, h, "STB25", aussen=False)
        out += zug
        for name, a, e in KERN_INNEN:
            if nr == 2:
                name = {"Aufzugsschacht Süd": "Schachtwand Nord"}.get(name, name)
            w = b.wand("KERN", f"Kern {nr} {name} {g}", g, f(a), f(e), z, h, "STB25", aussen=False)
            out.append(w)
            if nr == 1 and name == "Aufzugsschacht Süd":
                bb, hh = AUFZUG_TUER
                u = ((LIFT[0] + LIFT[1]) / 2 - bb / 2) - w.a[0]
                b.oeffnung(w, u, z, bb, FFB[i] + hh - z, f"Aufzugstür {g}")
    return out


def kernfelder(b, i: int) -> None:
    """Cast-in-place slab fields of both cores over storey i (1: over EG, 2: over 1. OG, 3: roof)."""
    g = KEYS[i]
    feld = (A2, A3, A2, A3)
    if i < len(KEYS) - 1:
        schl, z, loecher = "KERN-D", FFB[i + 1] - S.AUFBAU, [TREPPENLOCH_G[g], LIFT]
        name = f"über {g}"
    else:
        schl, z, loecher = "KERN-DA", S.OK_DACH_FERTIG - S.AUFBAU, [LUKE, RWA]
        name = "Dach"
    for nr, f in ((1, lambda r: r), (2, dreh_r)):
        hier = loecher if nr == 1 or schl == "KERN-D" else [RWA]      # the roof exit only over stair 1
        b.decke(schl, f"Deckenfeld Kern {nr} {name}", g, rechteck(*f(feld)), z, S.DECKE,
                aussparungen=[rechteck(*f(h)) for h in hier], aussen=schl == "KERN-DA", brand="REI 90")


def konsolen(b, i: int) -> None:
    """Corbels on the courtyard side of the cores where the precast beams along y (axes 3 and 4 of the west wing,
    turned for the east wing) end at the core wall: the beam sits on them (top = beam underside)."""
    g = KEYS[i]
    kb, kt, kh = KONSOLE
    z = uk(i) - S.UNTERZUG[1] - kh
    for x in (A2, A3):
        r = (x - kb / 2, x + kb / 2, A3 + K, A3 + K + kt)
        for nr, r_ in ((1, r), (2, dreh_r(r))):
            _klotz(b, "KERN-K", f"Konsole Kern {nr} {min(r_[0], r_[1]):.2f} {g}", g, r_, z, kh, tragend=True)


def treppen(b, i: int) -> None:
    """Stair from storey i to i+1 in both cores: two flights and the intermediate landing (structure only)."""
    g = KEYS[i]
    n = STEIGUNGEN.get(g)
    if not n:
        return
    hoch = FFB[i + 1] - FFB[i]
    h, gg = hoch / n, S.TREPPE_AUFTRITT
    m = n // 2
    z_p = FFB[i] + m * h
    x0, x1, _, y1 = TREPPE
    breite = LAUFBREITE_G.get(g, LAUFBREITE)
    y_lauf = Y_LAUF_G[g]
    y_podest = round(y_lauf + (m - 1) * gg, 4)     # south edge of the intermediate landing
    for nr, f, dw in ((1, lambda p: p, 0), (2, dreh, 180)):
        p1 = f((x1, y_lauf))                       # flight 1 on the side of the door, up towards the landing
        p2 = f((x0, y_podest))                     # flight 2 back to the floor landing
        b.treppe({"treppe": "TR", "lauf": "TR-L", "podest": "TR-P"}, f"Treppe {nr} {g}", g,
                 laeufe=[(*p1, FFB[i], 90 + dw, breite, m, h, gg), (*p2, z_p, 270 + dw, breite, n - m, h, gg)],
                 podeste=[([f(p) for p in rechteck(x0, x1, y_podest, y1)], z_p)],
                 Steigungen=f"{n} × {h * 100:.1f} / {gg * 100:.0f} cm")


def wc_schaechte(b, i: int) -> list:
    g = KEYS[i]
    z, h = roh(i), uk(i) - roh(i)
    for nr, r in ((1, WC_SCHACHT), (2, dreh_r(WC_SCHACHT))):
        _wandzug(b, "MW-S", f"Schachtwand WC {nr} {g}", g, rechteck(*r), z, h, "MW115", seite=-1, geschlossen=True,
                  aussen=False)


# --- basement partitions --------------------------------------------------------------------------
def _trennwaende_roh():
    """Shared edges of the UG rooms that need a wall: (orientation 'h'/'v', line, from, to, wall type, top)."""
    rr = S.raeume(0)
    roh_ = []
    for i, r in enumerate(rr):
        for s in "NO":            # each edge once: from the room below / left
            for q, o0, o1 in S.nachbarn(r, s, rr):
                if r["name"].startswith(S.OFFEN) and q["name"].startswith(S.OFFEN):
                    continue
                if s in r["offen"] or S.GEGEN[s] in q["offen"]:
                    continue
                flur = r["name"].startswith("Flur") or q["name"].startswith("Flur")
                oben = min(S.decke_uk(0, r), S.decke_uk(0, q))
                a, v, _, _ = S._kante(r, s)
                roh_.append(("h" if a == "y" else "v", v, o0, o1, "MW175" if flur else "MW115", oben))
    roh_.sort()
    laeufe = []
    for o, v, a, e, typ, oben in roh_:
        if laeufe and laeufe[-1][:2] == (o, v) and laeufe[-1][4:] == (typ, oben) and abs(laeufe[-1][3] - a) < 1e-6:
            laeufe[-1] = (o, v, laeufe[-1][2], e, typ, oben)
        else:
            laeufe.append((o, v, a, e, typ, oben))
    return laeufe


def trennwaende(b, hindernisse) -> list:
    """Masonry partitions of the UG between the obstacles (columns, concrete walls), joined at their corners:
    walls along x run through, walls along y stop at them; at an L corner the one along x reaches over."""
    dicke = {"MW175": 0.175, "MW115": 0.115}
    stuecke = []
    for o, v, a, e, typ, oben in _trennwaende_roh():
        t = dicke[typ] / 2
        cuts = []
        for x0, x1, y0, y1 in hindernisse:
            q0, q1, p0, p1 = (y0, y1, x0, x1) if o == "h" else (x0, x1, y0, y1)   # q across, p along
            if q0 < v + t - 1e-3 and q1 > v - t + 1e-3 and p1 > a and p0 < e:
                cuts.append((p0, p1))
        cuts.sort()
        s, frei = a, True
        for c0, c1 in cuts + [(e, e)]:
            if c0 > s + 1e-6:
                stuecke.append(dict(o=o, v=v, lo=s, hi=min(c0, e), typ=typ, oben=oben, t=t, flo=frei,
                                    fhi=c0 >= e - 1e-6))
            if c1 > s:
                s, frei = c1, False
    neu = []
    for p in stuecke:
        lo, hi = p["lo"], p["hi"]
        for ende in ("lo", "hi"):
            if not p["f" + ende]:
                continue
            pos = p[ende]
            for q in stuecke:
                if q["o"] == p["o"] or abs(q["v"] - pos) > 1e-6 or not (q["lo"] - 1e-6 <= p["v"] <= q["hi"] + 1e-6):
                    continue
                durch = q["lo"] + 1e-6 < p["v"] < q["hi"] - 1e-6
                d = q["t"] if (durch or p["o"] == "v") else -q["t"]     # trim (+) or reach over (-)
                if ende == "lo":
                    lo = pos + d
                else:
                    hi = pos - d
        neu.append(dict(p, lo=lo, hi=hi))
    for p in neu:
        for q in neu:
            if p["o"] == "h" and q["o"] == "v" and q["lo"] + 1e-6 < p["v"] < q["hi"] - 1e-6 \
                    and p["lo"] + 1e-6 < q["v"] < p["hi"] - 1e-6:
                print(f"rohbau: Kreuzung von Trennwänden bei {q['v']:g}/{p['v']:g} nicht aufgelöst")
    waende = []
    for p in neu:
        if p["hi"] - p["lo"] < 0.05:
            continue
        a, e = ((p["lo"], p["v"]), (p["hi"], p["v"])) if p["o"] == "h" else ((p["v"], p["lo"]), (p["v"], p["hi"]))
        schl = "MW-F" if p["typ"] == "MW175" else "MW-T"
        art = "Flurwand" if schl == "MW-F" else "Trennwand"
        waende.append(b.wand(schl, f"{art} UG {a[0]:.2f}/{a[1]:.2f}", UG, a, e, BP_OK, p["oben"] - BP_OK, p["typ"],
                             aussen=False))
    return waende


# --- door openings --------------------------------------------------------------------------------
BEFUNDE: list[str] = []


def tueroeffnungen(b, i: int, waende) -> None:
    """Shell openings of the doors of storey i that lie in walls of this module (UG: every door)."""
    g = KEYS[i]
    for t in S.tueren(i):
        p = (t["x"], t["y"])
        breite = S.TUEREN[t["typ"]][2]
        treffer = None
        for w in waende:
            d = w.richtung
            mitte = (w.a[0] + w.normale[0] * (w.versatz + w.dicke / 2), w.a[1] + w.normale[1] * (w.versatz + w.dicke / 2))
            rel = (p[0] - mitte[0], p[1] - mitte[1])
            u = rel[0] * d[0] + rel[1] * d[1]
            quer = abs(rel[0] * w.normale[0] + rel[1] * w.normale[1])
            if quer <= w.dicke / 2 + 0.01 and -0.01 <= u <= w.laenge + 0.01:
                treffer = (w, u)
                break
        if treffer is None:
            if i == 0:
                BEFUNDE.append(f"Tür {t['typ']} {t['raum']['name']} {p} {g}: keine Wand")
            continue
        w, u = treffer
        u0 = u - breite / 2
        if u0 < -1e-3 or u0 + breite > w.laenge + 1e-3:
            BEFUNDE.append(f"Tür {t['typ']} {t['raum']['name']} {g} bei {p[0]:g}/{p[1]:g}: Öffnung reicht "
                           f"{max(-u0, u0 + breite - w.laenge) * 100:.1f} cm über die Wand {w.element.Name}")
        b.oeffnung(w, u0, w.z, breite, FFB[i] + TUER_HOEHE - w.z, f"Tür {t['typ']} {t['raum']['name']} {g}")


# --- build ----------------------------------------------------------------------------------------
ZUG: list = []      # every wall made by ``wandzug`` (their side areas are set at the end)


def _wandzug(b, *args, **kw):
    out = b.wandzug(*args, **kw)
    ZUG.extend(out)
    return out


def _zug_mengen(b, waende) -> None:
    """``wandzug`` walls: ifc5d counts the mitre faces into the side area; set it from the reference line
    instead (length on the axis × height, less the openings)."""
    for w in waende:
        brutto = w.laenge * w.hoehe
        loecher = sum((l.u1 - l.u0) * (min(l.z1, w.z + w.hoehe) - max(l.z0, w.z)) for l in b.loecher if l.wand is w)
        b.menge(w.element, "Qto_WallBaseQuantities", GrossSideArea=brutto, NetSideArea=brutto - loecher)


def bauen(b) -> None:
    BEFUNDE.clear()
    b.wandtypen = {**b.wandtypen, **WANDTYPEN}
    ZUG.clear()
    erdarbeiten(b)
    gruendung(b)
    hindernisse = kellerwaende(b)
    ki, ki_koerper = hofwaende(b)
    hindernisse += ki_koerper + stuetzen_ug(b) + [q for r in KERN_KOERPER for q in kerne_r(r)]
    decke_ug(b)
    for i in range(len(KEYS)):
        kw = kerne(b, i)
        waende = kw
        if i == 0:
            waende = kw + ki + trennwaende(b, hindernisse)
        else:
            kernfelder(b, i)
            konsolen(b, i)
            wc_schaechte(b, i)
        tueroeffnungen(b, i, waende)
        treppen(b, i)
    for g in range(len(KEYS)):            # every room once, so that the plans and the counts have them
        for k in range(len(S.raeume(g))):
            rahmen.raum(b, S, g, k)
    _zug_mengen(b, ZUG)
    for t in BEFUNDE:
        print("rohbau:", t)
