"""Ziegelhof, part A: the structure (Rohbau) from the excavation to the roof slab.

Earthworks (excavation pit, backfilling of the working space), foundations and ground
slab with the lift pit, basement outer walls, masonry inner walls of the basement with
their door openings, columns, the concrete walls of stair 1, the lift and stair 2 with
their door openings, floor slabs with the holes for both stairs, the lift and the shaft,
roof slab, concrete parapet, both stairs (flights with real steps and landings, structure
only) and the masonry shaft walls in the WCs.

Every number comes from ``spezifikation``. A size the specification does not give is
marked ANNAHME (assumption) where it is set.
"""

from __future__ import annotations

import math

import ifcopenshell.api.geometry

from ...detail import PSET_MENGEN
from ...modell import matrix
from . import spezifikation as S

FARBEN = {"Beton": (0.62, 0.63, 0.64), "Mauerwerk": (0.86, 0.80, 0.70), "Erde": (0.55, 0.42, 0.30)}

# Bauteilschlüssel → (IFC class, predefined type, description, material, DIN 276 cost group)
BAUTEILE = {
    "AUS": ("IfcBuildingElementProxy", "USERDEFINED", "Baugrube mit geböschten Wänden, Aushub abfahren", "Erde", "311"),
    "VER": ("IfcBuildingElementProxy", "USERDEFINED", "Verfüllung Arbeitsraum, lagenweise verdichtet", "Erde", "311"),
    "FU-S": ("IfcFooting", "STRIP_FOOTING", "Streifenfundament Stahlbeton C25/30, 80 × 50 cm", "Beton", "322"),
    "FU-E": ("IfcFooting", "PAD_FOOTING", "Einzelfundament Stahlbeton C25/30, 160 × 160 × 50 cm", "Beton", "322"),
    "BP": ("IfcSlab", "BASESLAB", "Bodenplatte WU-Beton C30/37, d=25 cm", "Beton", "322"),
    "BP-U": ("IfcSlab", "BASESLAB", "Sohle Aufzugsunterfahrt WU-Beton C30/37, d=30 cm", "Beton", "322"),
    "KW": ("IfcWall", "SOLIDWALL", "Kelleraußenwand WU-Beton C30/37, d=30 cm", "Beton", "331"),
    "KW-U": ("IfcWall", "SOLIDWALL", "Wand Aufzugsunterfahrt WU-Beton C30/37, d=30 cm", "Beton", "331"),
    "MW-K": ("IfcWall", "SOLIDWALL", "Innenwand Untergeschoss Kalksandstein, d=17,5 cm", "Mauerwerk", "341"),
    "MW-S": ("IfcWall", "SOLIDWALL", "Schachtwand WC Kalksandstein, d=11,5 cm", "Mauerwerk", "342"),
    "STZ-F": ("IfcColumn", "COLUMN", "Fassadenstütze Stahlbeton C30/37, 40 × 24 cm", "Beton", "333"),
    "STZ-I": ("IfcColumn", "COLUMN", "Innenstütze Stahlbeton C30/37, 30 × 30 cm", "Beton", "343"),
    "STB-W": ("IfcWall", "SHEAR", "Wand Treppenhaus / Aufzugsschacht Stahlbeton C30/37, d=20 cm", "Beton", "341"),
    "DE": ("IfcSlab", "FLOOR", "Geschossdecke Stahlbeton C30/37, d=28 cm", "Beton", "351"),
    "DA": ("IfcSlab", "ROOF", "Dachdecke Stahlbeton C30/37, d=28 cm", "Beton", "361"),
    "ATT": ("IfcWall", "PARAPET", "Attika Stahlbeton C30/37, d=20 cm", "Beton", "361"),
    "TR": ("IfcStair", "HALF_TURN_STAIR", "Treppe zweiläufig gegenläufig mit Zwischenpodest, Stahlbeton", "Beton", "351"),
    "TR-L": ("IfcStairFlight", "STRAIGHT", "Treppenlauf Stahlbeton, Ortbeton", "Beton", "351"),
    "TR-P": ("IfcSlab", "LANDING", "Zwischenpodest Stahlbeton, d=20 cm", "Beton", "351"),
}

# wall types that ``detail.WANDTYPEN`` does not have (masonry of the basement: 17,5 cm)
WANDTYPEN = {
    "MW175": ("Mauerwerk Kalksandstein, d=17,5 cm", "SOLIDWALL",
              [("Kalksandstein KS 12-1,8", "masonry", S.WAND_MAUERWERK_KELLER)], dict(tragend=True, brand="REI 90")),
}

KEYS = [k for k, _, _ in S.GESCHOSSE]
FFB = {k: z for k, _, z in S.GESCHOSSE}
UG = KEYS[0]
L, B = S.L, S.B
AX, AY = S.AX, S.AY
E_UG = S.WAND_KELLER / 2                     # basement wall: centred on the axis
E_OG = S.WAND_MAUERWERK_AUSSEN / 2           # outer wall above ground: 24 cm on the axis (= S.AW_INNEN)
K = S.WAND_KERN / 2                          # core walls: centred on the axis

ROH_DACH = S.OK_DACH_FERTIG - S.DACHAUFBAU   # top of the roof slab: 13.70
BP_OK = FFB[UG] - S.AUFBAU                   # top of the ground slab: -3.25
BP_UK = BP_OK - S.BODENPLATTE                # -3.50 = top of the foundations
assert abs(S.UK_FUNDAMENT + S.FUNDAMENT_STREIFEN[1] - BP_UK) < 1e-9, "foundations do not meet the ground slab"

# --- assumptions (ANNAHME): sizes the specification does not give -------------------------------
ARBEITSRAUM = 1.00                  # ANNAHME: foot of the pit slope 1,00 m from the axis (0,85 m from the wall face)
BOESCHUNG = 1 / math.tan(math.radians(60))   # ANNAHME: slope 60° (stiff cohesive soil, DIN 4124)
PERIMETER = S.ABDICHTUNG_KELLERWAND + S.PERIMETER_DAEMMUNG   # sealing + perimeter insulation (part B): 13 cm
UNTERFAHRT = 1.20                   # ANNAHME: lift pit 1,20 m below the UG floor
WAND_U = 0.30                       # ANNAHME: walls and floor of the lift pit 30 cm WU concrete
AUFZUG_TUER = (1.10, 2.20)          # ANNAHME: shell opening of the lift door (door 0,90 × 2,10 m)
SCHACHT = S.SCHACHT_WC                      # clear size of the WC shaft 0,60 × 1,00 m between the WCs
DACHLUKE = (11.80, 12.80, 8.45, 9.45)       # ANNAHME: roof hatch 1,00 × 1,00 m above the top landing of stair 1 (as part B)
UEBERFAHRT_N = 13.52                        # north edge of the lift hole in the roof slab (lift overrun of part B)
PODEST = S.TREPPE_LAUFBREITE        # ANNAHME: the intermediate landing is as deep as the flight is wide (minimum)


def roh(i: int) -> float:
    """Raw floor (top of the slab or ground slab) of storey i."""
    return FFB[KEYS[i]] - S.AUFBAU


def uk(i: int) -> float:
    """Underside of the slab above storey i."""
    oben = FFB[KEYS[i + 1]] - S.AUFBAU if i + 1 < len(KEYS) else ROH_DACH
    return oben - S.DECKE


def kante(i: int) -> float:
    """Distance of the inner face of the outer wall from the axis in storey i."""
    return E_UG if i == 0 else E_OG


# --- stairs: plan ------------------------------------------------------------------------------
# Stair rooms between the concrete walls; the floor landing is at the south (door from the corridor),
# the intermediate landing at the north. All flights start or end on one line so that one rectangular
# hole per slab serves every storey: it is set by the longest flight (EG, 22 risers).
TREPPEN = {  # name → (x of the west wall face, x of the east wall face or the gable face in the UG)
    "Treppe 1": (AX[2] + K, 13.8 - K),
    "Treppe 2": (34.8 + K, L - E_UG),
}
Y_SUED = AY["C"] + K                                                  # inner face of the south wall: 8.20
LAUF_MAX = max((n // 2 - 1) * S.TREPPE_AUFTRITT for n in S.TREPPE_STEIGUNGEN.values() if n)
Y_LAUF = round(B - E_OG - PODEST - LAUF_MAX, 3)                        # 9.48: first / last riser
LIFT = (13.8 + K, 16.2 - K, 11.2 + K)                                  # clear shaft: x0, x1, y0


def treppenloch(name: str, i: int):
    x0, x1 = TREPPEN[name]
    if name == "Treppe 2" and i > 1:
        x1 = L - E_OG
    return [(x0, Y_LAUF), (x1, Y_LAUF), (x1, B - kante(i - 1 if i == 1 else i)), (x0, B - kante(i - 1 if i == 1 else i))]


def rechteck(x0, x1, y0, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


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
    """Closed mesh with outward faces; returns (vertices, faces, volume)."""
    vol = _volumen(v, faces)
    if vol < 0:
        faces = [tuple(reversed(f)) for f in faces]
    return v, faces, abs(vol)


def _ring(profil, x0, y0, x1, y1):
    """A body around the rectangle x0..x1 × y0..y1: the closed profile [(offset outwards, z)]
    swept around it (backfilling of the working space)."""
    v = []
    for d, z in profil:
        v += [(x0 - d, y0 - d, z), (x1 + d, y0 - d, z), (x1 + d, y1 + d, z), (x0 - d, y1 + d, z)]
    n = len(profil)
    faces = [(k * 4 + i, k * 4 + (i + 1) % 4, (k + 1) % n * 4 + (i + 1) % 4, (k + 1) % n * 4 + i)
             for k in range(n) for i in range(4)]
    return _koerper(v, faces)


def _stumpf(x0, y0, x1, y1, z0, z1, t):
    """Frustum: rectangle at z0, widened by t on every side at z1."""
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


# --- the parts ------------------------------------------------------------------------------------
def erdarbeiten(b) -> None:
    unten, oben = S.UK_FUNDAMENT, S.GELAENDE
    t = (oben - unten) * BOESCHUNG
    a = ARBEITSRAUM
    grube = _stumpf(-a, -a, L + a, B + a, unten, oben, t)
    # the lift pit reaches below the pit floor: a local deepening, 25 cm around its concrete
    u0, u1, v0, v1 = _unterfahrt_aussen()
    vertiefung = _stumpf(u0 - 0.25, v0 - 0.25, u1 + 0.25, v1 + 0.25, _unterfahrt_uk(), unten, 0.0)
    _freiform(b, "AUS", "Baugrube", [grube, vertiefung], Transparenz=0.15)
    # backfilling: from the pit floor beside the strip foundation, then against the perimeter insulation
    f = S.FUNDAMENT_STREIFEN[0] / 2
    profil = [(f, unten), (a, unten), (a + t, oben), (E_UG + PERIMETER, oben), (E_UG + PERIMETER, BP_UK), (f, BP_UK)]
    _freiform(b, "VER", "Verfüllung Arbeitsraum", [_ring(profil, 0.0, 0.0, L, B)], Transparenz=0.35)


def _unterfahrt_aussen():
    x0, x1, y0 = LIFT
    return x0 - WAND_U, x1 + WAND_U, y0 - WAND_U, B + E_UG


def _unterfahrt_uk() -> float:
    return FFB[UG] - UNTERFAHRT - WAND_U


def gruendung(b) -> None:
    f, h = S.FUNDAMENT_STREIFEN[0] / 2, S.FUNDAMENT_STREIFEN[1]
    z = S.UK_FUNDAMENT
    u0, u1, v0, v1 = _unterfahrt_aussen()
    streifen = [  # (name, x0, y0, x1, y1): corners belong to the long sides; the lift pit replaces the strip
        ("Süd", -f, -f, L + f, f), ("Nord West", -f, B - f, u0, B + f), ("Nord Ost", u1, B - f, L + f, B + f),
        ("West", -f, f, f, B - f), ("Ost", L - f, f, L + f, B - f),
        ("Treppe 1 West", AX[2] - f, AY["C"] - f, AX[2] + f, B - f),
        ("Treppe 1 Süd", AX[2] + f, AY["C"] - f, 13.8 - f, AY["C"] + f),
        ("Treppe 1 Ost", 13.8 - f, AY["C"] - f, 13.8 + f, v0),
        ("Treppe 2 West", 34.8 - f, AY["C"] - f, 34.8 + f, B - f),
        ("Treppe 2 Süd", 34.8 + f, AY["C"] - f, L - f, AY["C"] + f),
    ]
    for name, x0, y0, x1, y1 in streifen:
        el = b.fundament("FU-S", f"Streifenfundament {name}", UG, x0, y0, x1, y1, z, h)
        b.menge(el, PSET_MENGEN, Length=max(x1 - x0, y1 - y0))
    fl, fb, fh = S.FUNDAMENT_EINZEL
    for x, y in S.STUETZEN:
        if y in (AY["A"], AY["D"]):
            continue
        b.fundament("FU-E", f"Einzelfundament {x:g}/{y:g}", UG, x - fl / 2, y - fb / 2, x + fl / 2, y + fb / 2, z, fh)
    x0, x1, y0 = LIFT
    grube = rechteck(x0, x1, y0, B - E_UG)
    b.decke("BP", "Bodenplatte", UG, rechteck(-E_UG, L + E_UG, -E_UG, B + E_UG), BP_OK, S.BODENPLATTE,
            aussparungen=[grube], aussen=True, brand=None)
    # lift pit: floor and four walls below the ground slab
    sohle = _unterfahrt_uk()
    b.decke("BP-U", "Sohle Aufzugsunterfahrt", UG, rechteck(u0, u1, v0, v1), sohle + WAND_U, WAND_U, aussen=True)
    zw, hw = sohle + WAND_U, BP_UK - sohle - WAND_U
    for name, a, e in (("West", (x0, v1), (x0, v0)), ("Ost", (x1, v0), (x1, v1)),
                       ("Süd", (x0, y0), (x1, y0)), ("Nord", (x1, B - E_UG), (x0, B - E_UG))):
        b.wand("KW-U", f"Wand Aufzugsunterfahrt {name}", UG, a, e, zw, hw, "KW30", seite=-1, aussen=True)


def kellerwaende(b) -> None:
    """Basement outer walls (30 cm on the axes; the long sides run through the corners)."""
    z, h = roh(0), uk(0) - roh(0)
    for name, a, e, seite in (("Süd", (-E_UG, 0.0), (L + E_UG, 0.0), "Süd"), ("Nord", (L + E_UG, B), (-E_UG, B), "Nord"),
                              ("West", (0.0, B - E_UG), (0.0, E_UG), "West"), ("Ost", (L, E_UG), (L, B - E_UG), "Ost")):
        b.wand("KW", f"Kelleraußenwand {name}", UG, a, e, z, h, "KW30", aussen=True, Seite=seite)


def tuer_loch(b, wand, x: float, typ: str, i: int, name: str, breite: float | None = None, hoehe: float | None = None):
    """Shell opening for a door of `typ` centred on x (along the wall), from the raw floor to
    FFB + door height. The door itself is fitted by another trade."""
    bb, hh = S.TUER_MASSE[typ] if typ else (breite, hoehe)
    u = abs(x - wand.a[0]) - bb / 2 if wand.a[1] == wand.b[1] else abs(x - wand.a[1]) - bb / 2
    loch = b.oeffnung(wand, u, wand.z, bb, FFB[KEYS[i]] + hh - wand.z, name)
    return loch


def mauerwerk_ug(b) -> None:
    """Masonry inner walls of the basement with the door openings of the rooms (ST)."""
    z, h = roh(0), uk(0) - roh(0)
    c = S.STUETZE_INNEN[0] / 2
    yb, yc = AY["B"], AY["C"]
    # corridor walls on the axes B and C, ending at the columns and walls
    flur_s = [(E_UG, AX[1] - c)] + [(AX[k] + c, AX[k + 1] - c) for k in range(1, 6)] + [(AX[6] + c, L - E_UG)]
    flur_n = [(E_UG, AX[1] - c), (AX[1] + c, AX[2] - K), (AX[3] + c, AX[4] - c), (AX[4] + c, AX[5] - c),
              (AX[5] + c, AX[6] - c), (AX[6] + c, 34.8 - K)]
    waende = [(f"Flurwand Süd {x0:.2f}", (x0, yb), (x1, yb)) for x0, x1 in flur_s]
    waende += [(f"Flurwand Nord {x0:.2f}", (x0, yc), (x1, yc)) for x0, x1 in flur_n]
    waende += [(f"Trennwand Süd {x:g}", (x, E_UG), (x, yb - c)) for x in (AX[2], AX[4], AX[6])]
    waende += [(f"Trennwand Nord {x:g}", (x, yc + c), (x, B - E_UG)) for x in (AX[1], AX[4], AX[5], AX[6])]
    waende += [("Trennwand Nord 16.2", (AX[3], yc + c), (AX[3], LIFT[2] - 2 * K))]
    gebaut = [b.wand("MW-K", f"{n} UG", UG, a, e, z, h, "MW175", aussen=False) for n, a, e in waende]
    for x, y, _, typ in S.tueren(0, S.raeume(0)):
        if typ == "T30":
            continue  # stair doors: in the concrete walls
        wand = next(w for w in gebaut if w.a[1] == w.b[1] == y and min(w.a[0], w.b[0]) < x < max(w.a[0], w.b[0]))
        tuer_loch(b, wand, x, typ, 0, f"Tür {typ} {x:g}/{y:g} UG")


def kerne(b, i: int) -> None:
    """Concrete walls of stair 1, the lift and stair 2 in storey i, with their door openings."""
    g = KEYS[i]
    z, h = roh(i), uk(i) - roh(i)
    n = B - kante(i)
    w = dict(aussen=False)
    t1_sued = b.wand("STB-W", f"Treppenhaus 1 Süd {g}", g, (AX[2] + K, AY["C"]), (13.8 - K, AY["C"]), z, h, "STB20", **w)
    b.wand("STB-W", f"Treppenhaus 1 West {g}", g, (AX[2], AY["C"] - K), (AX[2], n), z, h, "STB20", **w)
    b.wand("STB-W", f"Treppenhaus 1 Ost {g}", g, (13.8, AY["C"] - K), (13.8, n), z, h, "STB20", **w)
    lift_sued = b.wand("STB-W", f"Aufzugsschacht Süd {g}", g, (13.8 + K, 11.2), (16.2 - K, 11.2), z, h, "STB20", **w)
    b.wand("STB-W", f"Aufzugsschacht Ost {g}", g, (AX[3], 11.2 - K), (AX[3], n), z, h, "STB20", **w)
    t2_sued = b.wand("STB-W", f"Treppenhaus 2 Süd {g}", g, (34.8 + K, AY["C"]), (L - kante(i), AY["C"]), z, h, "STB20",
                     **w)
    b.wand("STB-W", f"Treppenhaus 2 West {g}", g, (34.8, AY["C"] - K), (34.8, n), z, h, "STB20", **w)
    tueren = {(x, y): t for x, y, _, t in S.tueren(i, S.raeume(i)) if t == "T30"}
    for wand, nr in ((t1_sued, 1), (t2_sued, 2)):
        x = next(x for (x, y) in tueren if y == AY["C"] and wand.a[0] < x < wand.b[0])
        tuer_loch(b, wand, x, "T30", i, f"Tür T30 Treppenhaus {nr} {g}")
    tuer_loch(b, lift_sued, (LIFT[0] + LIFT[1]) / 2, None, i, f"Aufzugstür {g}", *AUFZUG_TUER)


def stuetzen(b, i: int) -> None:
    g = KEYS[i]
    z, h = roh(i), uk(i) - roh(i)
    for x, y in S.STUETZEN:
        fassade = y in (AY["A"], AY["D"])
        if fassade and i == 0:
            continue  # basement: the outer wall carries
        if fassade:
            bb, tt = S.STUETZE_FASSADE
            b.stuetze("STZ-F", f"Fassadenstütze {x:g}/{y:g} {g}", g, x, y, z, h, bb, tt, aussen=True, brand="R 90",
                      Seite="Süd" if y == AY["A"] else "Nord")
        else:
            bb, tt = S.STUETZE_INNEN
            b.stuetze("STZ-I", f"Innenstütze {x:g}/{y:g} {g}", g, x, y, z, h, bb, tt, aussen=False, brand="R 90")


def fensterschlitze(i: int) -> list:
    """Holes in the edge of the slab of storey i for the windows of the storey below that reach
    through it (F3 in the stairs, sill from the intermediate landing): window width, across the wall."""
    out = []
    unten = i - 1
    rr = S.raeume(unten)
    for x, seite, typ in S.fenster(unten, rr):
        if seite not in ("S", "N"):
            continue
        oben = FFB[KEYS[unten]] + S.bruestung(unten, rr, x, seite, typ) + S.FENSTER_MASSE[typ][1]
        if oben <= uk(unten):
            continue
        w = S.FENSTER[typ][1] / 2
        y = 0.0 if seite == "S" else B
        out.append(rechteck(x - w, x + w, y - E_OG - 0.05, y + E_OG + 0.05))
    return out


def decke(b, i: int) -> None:
    """The floor slab of storey i (1..4) with the holes for the stairs, the lift, the shaft and the
    stair windows that reach through its edge."""
    g = KEYS[i]
    e = E_OG                              # every slab ends at the outer face of the EG.. outer walls (also over the UG)
    nord = B - kante(i - 1 if i == 1 else i)
    loecher = [treppenloch("Treppe 1", i), treppenloch("Treppe 2", i),
               rechteck(LIFT[0], LIFT[1], LIFT[2], nord), rechteck(*SCHACHT)] + fensterschlitze(i)
    b.decke("DE", f"Decke über {KEYS[i - 1]}", g, rechteck(-e, L + e, -e, B + e), roh(i), S.DECKE,
            aussparungen=loecher, aussen=False, brand="REI 90")


def dach(b) -> None:
    g = KEYS[-1]
    e = E_OG
    b.decke("DA", "Dachdecke", g, rechteck(-e, L + e, -e, B + e), ROH_DACH, S.DECKE, aussparungen=[rechteck(*DACHLUKE), rechteck(LIFT[0], LIFT[1], LIFT[2], UEBERFAHRT_N)],
            aussen=True, brand="REI 90")
    d = 0.20  # ATT20
    h = S.ATTIKA - 0.03 - ROH_DACH          # concrete up to the cover (3 cm, part B)
    for name, a, e_, seite in (("Süd", (-e, -e), (L + e, -e), "Süd"), ("Nord", (L + e, B + e), (-e, B + e), "Nord"),
                               ("West", (-e, B + e - d), (-e, -e + d), "West"),
                               ("Ost", (L + e, -e + d), (L + e, B + e - d), "Ost")):
        w = b.attika("ATT", f"Attika {name}", g, a, e_, ROH_DACH, h, seite=1, Seite=seite)
        b.menge(w.element, PSET_MENGEN, Length=w.laenge)


def treppen(b, i: int) -> None:
    """Stair from storey i to i+1 in both stair rooms: two flights and the intermediate landing."""
    g = KEYS[i]
    n = S.TREPPE_STEIGUNGEN[g]
    if not n:
        return
    hoch = FFB[KEYS[i + 1]] - FFB[g]
    h, gg, breite = hoch / n, S.TREPPE_AUFTRITT, S.TREPPE_LAUFBREITE
    m = n // 2
    lauf = (m - 1) * gg
    z_podest = FFB[g] + m * h
    for name, (x0, x1) in TREPPEN.items():
        nord = B - kante(i)
        if name == "Treppe 2":
            x_ost = x1                     # same line in every storey (UG: face of the 30 cm wall)
            x1 = L - kante(i)
        else:
            x_ost = x1
        b.treppe({"treppe": "TR", "lauf": "TR-L", "podest": "TR-P"}, f"{name} {g}", g,
                 laeufe=[(x_ost, Y_LAUF, FFB[g], 90, breite, m, h, gg),
                         (x0, Y_LAUF + lauf, z_podest, 270, breite, n - m, h, gg)],
                 podeste=[(rechteck(x0, x1, Y_LAUF + lauf, nord), z_podest)],
                 Steigungen=f"{n} × {h * 100:.1f} / {gg * 100:.0f} cm")


def schacht(b, i: int) -> None:
    """Masonry walls around the installation shaft between the WCs (EG..3OG)."""
    g = KEYS[i]
    z, h = roh(i), uk(i) - roh(i)
    x0, x1, y0, y1 = SCHACHT
    d = S.WAND_SCHACHT
    for name, a, e in (("Süd", (x0 - d, y0), (x1 + d, y0)), ("Nord", (x1 + d, y1), (x0 - d, y1)),
                       ("West", (x0, y1), (x0, y0)), ("Ost", (x1, y0), (x1, y1))):
        b.wand("MW-S", f"Schachtwand {name} {g}", g, a, e, z, h, "MW115", seite=-1, aussen=False)


def bauen(b) -> None:
    b.wandtypen = {**b.wandtypen, **WANDTYPEN}
    erdarbeiten(b)
    gruendung(b)
    kellerwaende(b)
    mauerwerk_ug(b)
    for i in range(len(KEYS)):
        stuetzen(b, i)
        kerne(b, i)
        if i > 0:
            decke(b, i)
            schacht(b, i)
        treppen(b, i)
    dach(b)
