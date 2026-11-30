"""Part C of the Kastanienhof demo (round 4, W6a): building services (TGA) as simple bodies.

Heating (a radiator in front of every Regelelement FA, main pipes in the corridor ceilings, risers in the
two WC shafts), sanitary (WCs, washbasins, urinals per WC room as in Ziegelhof), ventilation (ducts in the
corridor ceilings of the EG and the UG, outlets in the WCs, the Konferenz and the Besprechung rooms),
electrical (cable trays in the corridor ceilings, lights per room) and the lift in core 1 (four stops).
Every element is one trade's work in one step and belongs to one LV position and cost group. Numbers come
from ``spezifikation`` and, for the shell, from ``rohbau``; sizes neither gives are marked ANNAHME.

Rules of this wave (coordinator, W6a):
- services lie only above a suspended ceiling (``decke`` MF or GK): the corridor runs are clipped to the
  corridor rooms, so in the EG they end at the edge of the entrance hall and of the two stair exits;
  connections to the shafts cross WC rooms (GK) only;
- the precast beams (``S.UNTERZUG``) hang under the slab along the axis lines. A corridor run lies between
  the two beam lines of its corridor. Where a run crosses a beam (the west and east corridors at y 8,10,
  13,50, 29,70 and 35,10) it passes below it in the EG (beam underside 3,10, ceiling 2,75). In the 1. and
  2. OG the beam underside (FFB + 2,70) is lower than the corridor ceiling (FFB + 2,75): there is no room
  below it, so heating pipes and cable trays pass through openings in the precast beams (ANNAHME, a
  finding to be checked); the OG has no corridor ducts, because no duct could pass;
- the UG has no suspended ceilings: its runs hang exposed under the slab of the corridors and the plant
  rooms (ANNAHME: the rule is for the storeys from the EG up; a basement is built so).

Layout of a corridor (offsets from the corridor's outer axis line, the side towards the street): cable tray
0,60, heating flow 1,10 and return 1,25, main duct 2,00 (towards the courtyard, where the shafts are).
With equal offsets the runs of the eight corridor pieces form concentric squares that never cross.
"""

from __future__ import annotations

import math

from ...modell import matrix
from . import raum
from . import rohbau as R
from . import spezifikation as S

FARBEN = {"Heizung": (0.80, 0.25, 0.22), "Sanitaer": (0.96, 0.96, 0.98), "Lueftung": (0.55, 0.70, 0.55),
          "Elektro": (0.95, 0.75, 0.20), "Aufzug": (0.50, 0.52, 0.60)}

BAUTEILE = {
    "HK": ("IfcSpaceHeater", "RADIATOR", "Flachheizkörper Typ 22, 1,60 × 0,60 m, vor Regelelement FA", "Heizung", "423"),
    "HZ-V": ("IfcPipeSegment", "RIGIDSEGMENT", "Heizungsverteilleitung Stahl DN 20, gedämmt, im Flur", "Heizung", "422"),
    "HZ-S": ("IfcPipeSegment", "RIGIDSEGMENT", "Heizungssteigleitung Stahl DN 20, gedämmt, im WC-Schacht", "Heizung",
             "422"),
    "SAN-WC": ("IfcSanitaryTerminal", "TOILETPAN", "WC wandhängend mit Vorwandelement", "Sanitaer", "412"),
    "SAN-WT": ("IfcSanitaryTerminal", "WASHHANDBASIN", "Waschtisch 600 mm", "Sanitaer", "412"),
    "SAN-UR": ("IfcSanitaryTerminal", "URINAL", "Urinal mit Spülautomatik", "Sanitaer", "412"),
    "LU-K": ("IfcDuctSegment", "RIGIDSEGMENT", "Lüftungskanal verzinkt 400 × 200 mm, im Flur", "Lueftung", "431"),
    "LU-S": ("IfcDuctSegment", "RIGIDSEGMENT", "Lüftungskanal 240 × 200 mm, Anbindung an den Schacht und Steigstrang",
             "Lueftung", "431"),
    "LU-R": ("IfcDuctSegment", "RIGIDSEGMENT", "Lüftungsrohr Wickelfalz DN 160 zum Auslass", "Lueftung", "431"),
    "LU-A": ("IfcAirTerminal", "DIFFUSER", "Deckenluftauslass 600 × 600 mm", "Lueftung", "431"),
    "KT": ("IfcCableCarrierSegment", "CABLETRAYSEGMENT", "Kabelrinne Stahl verzinkt 300 × 60 mm", "Elektro", "444"),
    "LE": ("IfcLightFixture", "DIRECTIONSOURCE", "LED-Leuchte 625 × 625 mm", "Elektro", "445"),
    "AZ": ("IfcTransportElement", "ELEVATOR", "Personenaufzug 1000 kg, 4 Haltestellen, mit Schachttüren", "Aufzug",
           "461"),
}

KEYS = [k for k, _, _ in S.GESCHOSSE]
FFB = [z for *_, z in S.GESCHOSSE]
L = S.L

# --- assumptions (ANNAHME) -----------------------------------------------------------------------
UD = S.UNTERDECKE_FLUR  # ANNAHME: every suspended ceiling (MF, GK, also in rooms) at FFB + 2,75 (part B's corridor value)
UD_DICKE = 0.02         # ANNAHME: ceiling board; the services keep above it
FLIESE = 0.025          # ANNAHME: tiles with adhesive on the WC walls (part B); sanitary objects stand on them
TW100 = 0.10            # ANNAHME: thickness of the drywall partitions between the WC anterooms and beside the WC (part A)
RAHMEN = 0.12           # the WC body of ``detail.geraet`` has a 12 cm frame behind the bowl (Vorwandelement)
HK_UNTEN = 0.12         # ANNAHME: radiator 12 cm above the FFB (the parapet panel reaches 0,90)
HK_ABSTAND = 0.05       # ANNAHME: back of the radiator 5 cm inside the façade axis (glass from 0,20 outside it)
ROHR_D = 0.05           # ANNAHME: heating pipe DN 20 with insulation, 5 cm outside
LEUCHTE_JE_M2 = 10.0    # ANNAHME: one 625 × 625 light per 10 m² begun (as Ziegelhof)
ABHANG_LE = 0.55        # ANNAHME: pendant lights under a painted slab hang 55 cm below it, clear of the beams
LK, LS, LR = (0.40, 0.20), (0.24, 0.20), 0.16    # main duct, duct to and in the shaft, round duct to an outlet

# corridor layout: offset of each run from the corridor's outer axis line (see the module docstring)
D_KT, D_VL, D_RL, D_LK = 0.60, 1.10, 1.25, 2.00   # the tray clear of the corbels (0,425 m from the axis)

# WC shaft 1 (south-east, rohbau.WC_SCHACHT, clear 32,10 … 32,70 × 10,10 … 11,10); shaft 2 is it turned by 180°.
# The connections leave it to the east, across the WC Herren, to the east corridor: between the beams at
# y 8,10 and 13,50, so they cross none. Risers: heating flow and return, the duct.
X_HZ, Y_VL, Y_RL = 32.55, 10.28, 10.40   # heating risers (x) and the y of the flow and return connections
X_LS, Y_LS = 32.50, 10.85                # duct riser (centre), y of its connection
# UG: from the plant rooms under the courtyard south through the Flur UG Technik to the south corridor
X_LINK_HZ = {"VL": 23.00, "RL": 23.15}   # heating, out of Heizung / Wasser (21,60 … 29,70)
X_LINK_LU = 20.20                        # duct, out of Lüftung (13,50 … 21,60)
Y_LINK = 14.00                           # where the links start in the plant rooms (clear of their lights)


def dreh(p):
    """Turn a plan point by 180° about the centre of the square (shaft 1 → shaft 2, WC 1 → WC 2)."""
    return (round(L - p[0], 4), round(L - p[1], 4))


def uk(g: int, r=None) -> float:
    """Underside of the slab over storey g (over room r: under the courtyard the lower courtyard slab)."""
    return S.decke_uk(g, r)


def ud(g: int) -> float:
    """Underside of the suspended ceilings in storey g, absolute."""
    return FFB[g] + UD


def unter_unterzug(g: int) -> bool:
    """True where the runs fit below the beams: the EG (void under the beams 0,33 m); not the OG (none)."""
    return g > 0 and uk(g) - S.UNTERZUG[1] - (ud(g) + UD_DICKE) >= 0.25


def hoehen(g: int) -> dict:
    """Centre heights of the corridor runs in storey g: cable tray, flow, return, main duct."""
    if g == 0:   # exposed; under the courtyard slab (-0,95) in the plant rooms too
        oben = S.HOF_OK - S.HOF_AUFBAU - S.HOF_DECKE - 0.05
        return {"KT": oben - 0.03, "VL": oben - 0.28, "RL": oben - 0.36, "LK": oben - LK[1] / 2}
    if not unter_unterzug(g):   # 1. and 2. OG: the runs pass through openings in the beams (gate 3), so
        mitte = uk(g) - S.UNTERZUG[1] / 2   # they lie at the beam's mid-height, clear of its top and bottom
        return {"KT": mitte, "VL": mitte, "RL": mitte, "LK": mitte}
    oben = uk(g) - S.UNTERZUG[1] - 0.02
    return {"KT": oben - 0.05, "VL": oben - 0.05, "RL": oben - 0.105, "LK": oben - LK[1] / 2}


# --- the ring of corridors ----------------------------------------------------------------------------
def _ring(d: float):
    """The square run at offset d from the corridors' outer axis lines: corners (counter-clockwise from
    south-west) and side length."""
    a, b = S.AX[1] + d, S.AX[8] - d
    return [(a, a), (b, a), (b, b), (a, b)], b - a


def ring_s(d: float, x: float, y: float) -> float:
    """Position along the ring (from the south-west corner, counter-clockwise) of a point on it."""
    (a, _), _, (b, _), _ = _ring(d)[0]
    lg = b - a
    if abs(y - a) < 1e-6:
        return x - a
    if abs(x - b) < 1e-6:
        return lg + y - a
    if abs(y - b) < 1e-6:
        return 2 * lg + b - x
    if abs(x - a) < 1e-6:
        return 3 * lg + b - y
    raise ValueError(f"{x}/{y} liegt nicht auf dem Ring {d}")


def ring_strecken(d: float, s0: float, s1: float):
    """Straight pieces of the ring between positions s0 < s1, split at the corners: [(p0, p1)]."""
    ecken, lg = _ring(d)
    out = []
    for k in range(4):
        t0, t1 = max(s0, k * lg), min(s1, (k + 1) * lg)
        if t1 - t0 < 1e-6:
            continue
        a, e = ecken[k], ecken[(k + 1) % 4]
        punkt = lambda t: tuple(round(a[j] + (e[j] - a[j]) * (t - k * lg) / lg, 4) for j in (0, 1))  # noqa: E731
        out.append((punkt(t0), punkt(t1)))
    return out


def _stuecke(g: int, p0, p1, nur_flur: bool):
    """An axis-parallel plan segment cut into the rooms it crosses: [(room index, q0, q1)]. With nur_flur
    only the corridor rooms count (the rest of the segment is left out)."""
    out = []
    for i, r in enumerate(S.raeume(g)):
        if r["name"] in ("Aufzug", "Schacht") or (nur_flur and not r["name"].startswith("Flur")):
            continue
        if abs(p0[1] - p1[1]) < 1e-9:      # along x
            y = p0[1]
            if not r["y0"] < y < r["y1"]:
                continue
            lo, hi = max(min(p0[0], p1[0]), r["x0"]), min(max(p0[0], p1[0]), r["x1"])
            if hi - lo > 0.05:
                q = sorted([(lo, y), (hi, y)], key=lambda p: abs(p[0] - p0[0]))
                out.append((i, *q))
        else:                              # along y
            x = p0[0]
            if not r["x0"] < x < r["x1"]:
                continue
            lo, hi = max(min(p0[1], p1[1]), r["y0"]), min(max(p0[1], p1[1]), r["y1"])
            if hi - lo > 0.05:
                q = sorted([(x, lo), (x, hi)], key=lambda p: abs(p[1] - p0[1]))
                out.append((i, *q))
    return sorted(out, key=lambda t: math.dist(p0, t[1]))


def _lauf(b, key, name, g, p0, p1, z, profil, system, nur_flur=False):
    """A horizontal run from plan point p0 to p1 at centre height z, one element per room it crosses
    (ifc5d measures its length: Qto_<Class>BaseQuantities.Length)."""
    for i, q0, q1 in _stuecke(g, p0, p1, nur_flur):
        sp = raum(b, g, i)
        b.leitung(key, f"{name} {sp.Name}", KEYS[g], (*q0, z), (*q1, z), profil, system=system, raum=sp)
        if g and not unter_unterzug(g):
            _DURCH.append((g, q0, q1, z, profil, name))


# --- openings in the precast beams -------------------------------------------------------------------
# Decided 2026-11-26 (gate 3 Kastanienhof): where a run cannot pass below a beam (1. and 2. OG), it passes
# through an opening in the precast beam. _lauf records those runs; durchbrueche() cuts the openings.
DURCH_LUFT = 0.05        # ANNAHME: clearance round the run on each side
_DURCH: list = []


def _querschnitt(profil) -> tuple[float, float]:
    return (profil[1], profil[1]) if profil[0] == "rund" else (profil[1], profil[2])


def durchbrueche(b) -> None:
    """Cut one IfcOpeningElement into each precast beam (FT-U) a recorded run crosses: through the beam's width,
    the run's cross-section plus DURCH_LUFT round it. Each crossing once, however the run is split into rooms."""
    from ifcopenshell.api import feature, geometry, root
    balken = {e.Name: e for e in b.f.by_type("IfcBeam")}
    erledigt = set()
    for g, q0, q1, z, profil, name in _DURCH:
        breite, hoehe = (c + 2 * DURCH_LUFT for c in _querschnitt(profil))
        for x0, y0, x1, y1 in S.unterzuege():
            if y0 == y1 and abs(q0[0] - q1[0]) < 1e-9:          # beam along x, run along y
                x, y = q0[0], y0
                quer = min(x0, x1) < x < max(x0, x1) and min(q0[1], q1[1]) - 1e-6 <= y <= max(q0[1], q1[1]) + 1e-6
                m = matrix(x - breite / 2, y - S.UNTERZUG[0] / 2 - 0.05, z - hoehe / 2)
            elif x0 == x1 and abs(q0[1] - q1[1]) < 1e-9:        # beam along y, run along x
                x, y = x0, q0[1]
                quer = min(y0, y1) < y < max(y0, y1) and min(q0[0], q1[0]) - 1e-6 <= x <= max(q0[0], q1[0]) + 1e-6
                m = matrix(x + S.UNTERZUG[0] / 2 + 0.05, y - breite / 2, z - hoehe / 2, 90)
            else:
                continue
            schluessel = (g, x0, y0, x1, y1, round(x, 3), round(y, 3), round(z, 3))
            if not quer or schluessel in erledigt:
                continue
            erledigt.add(schluessel)
            beam = balken.get(f"Unterzug {x0:g}/{y0:g}–{x1:g}/{y1:g} {KEYS[g]}")
            if beam is None:
                raise ValueError(f"kein Unterzug {x0:g}/{y0:g}–{x1:g}/{y1:g} {KEYS[g]} für {name}")
            o = root.create_entity(b.f, ifc_class="IfcOpeningElement", name=f"Durchbruch {name} {KEYS[g]}")
            geometry.edit_object_placement(b.f, product=o, matrix=m)
            geometry.assign_representation(b.f, product=o, representation=b.box(breite, hoehe, S.UNTERZUG[0] + 0.1))
            feature.add_feature(b.f, feature=o, element=beam)
    print(f"tga: {len(erledigt)} Durchbrüche in Fertigteil-Unterzügen")


def _ringlauf(b, key, name, g, d, z, profil, system, intervalle):
    for s0, s1 in intervalle:
        for p0, p1 in ring_strecken(d, s0, s1):
            _lauf(b, key, name, g, p0, p1, z, profil, system, nur_flur=True)


def _ug_intervalle(d: float, x_link: float, y_ost: float):
    """UG: the ring from the link out of the plant rooms (south side, x_link) east to shaft 1 (east side,
    y_ost) and west round the south-west corner to shaft 2 (west side, turned)."""
    _, lg = _ring(d)
    a = S.AX[1] + d
    s_l, s_o, s_w = ring_s(d, x_link, a), ring_s(d, S.AX[8] - d, y_ost), ring_s(d, a, L - y_ost)
    return [(s_l, s_o), (s_w, 4 * lg), (0.0, s_l)]


# --- heating ----------------------------------------------------------------------------------------
def _fassade(seite: str):
    return next(f for f in S.FASSADEN if f[0] == seite)


def heizkoerper(b) -> None:
    """One radiator in front of every Regelelement FA, centred on it (between the columns), standing
    HK_UNTEN above the FFB. ANNAHME: every FA, also of the Konferenz, Besprechung, Teeküche, Poststelle and
    Kopieren / Archiv rooms (the catalogue says „eines Büros“; an unheated meeting room would be wrong)."""
    for g in range(1, len(KEYS)):
        rr = S.raeume(g)
        for e in S.fenster(g, rr):
            if e["typ"] != "FA":
                continue
            i = next(k for k, q in enumerate(rr) if q is e["r"])
            sg = _fassade(e["seite"])[5]
            n = (0, -sg) if e["a"] == "y" else (-sg, 0)              # into the room
            ax = (n[1], -n[0])                                       # local X along the façade
            winkel = {(0, 1): 0, (0, -1): 180, (1, 0): 270, (-1, 0): 90}[n]
            m = (e["s0"] + e["s1"]) / 2
            p = (m, e["v"]) if e["a"] == "y" else (e["v"], m)
            dx = 1.60
            x, y = (p[j] + n[j] * HK_ABSTAND - ax[j] * dx / 2 for j in (0, 1))
            sp = raum(b, g, i)
            b.geraet("HK", f"Heizkörper {sp.Name} {e['seite']} {m:g}", KEYS[g], x, y, FFB[g] + HK_UNTEN, "heizkoerper",
                     winkel=winkel, system="Heizung", raum=sp)


def heizung(b) -> None:
    heizkoerper(b)
    for art, d, y_zw, text in (("VL", D_VL, Y_VL, "Vorlauf"), ("RL", D_RL, Y_RL, "Rücklauf")):
        system = f"Heizung {text}"
        for g in range(len(KEYS)):
            z = hoehen(g)[art]
            _, lg = _ring(d)
            if g == 0:
                x_l = X_LINK_HZ[art]
                _lauf(b, "HZ-V", f"Heizung {text} aus der Zentrale", g, (x_l, Y_LINK), (x_l, S.AX[1] + d), z,
                      ("rund", ROHR_D), system)
                intervalle = _ug_intervalle(d, x_l, y_zw)
            else:
                intervalle = [(0.0, 4 * lg)]
            _ringlauf(b, "HZ-V", f"Heizung {text}", g, d, z, ("rund", ROHR_D), system, intervalle)
            # connections from the ring to the risers, and the risers from the storey below
            for nr, f in ((1, lambda p: p), (2, dreh)):
                ziel = f((X_HZ, y_zw))
                _lauf(b, "HZ-V", f"Heizung {text} Anbindung Schacht {nr}", g, f((S.AX[8] - d, y_zw)), ziel, z,
                      ("rund", ROHR_D), system)
                if g:
                    b.leitung("HZ-S", f"Heizung {text} Steigleitung Schacht {nr} {KEYS[g]}", KEYS[g],
                              (*ziel, hoehen(g - 1)[art]), (*ziel, z), ("rund", ROHR_D), system=system)


# --- sanitary ---------------------------------------------------------------------------------------
# ANNAHME (office layout per storey, as Ziegelhof): WC Damen 2 WCs, WC Herren 2 urinals + 1 WC, on the
# installation walls of part A (S.vorwaende: faces at 32,40 ∓ VORWAND, from the end of the shaft at 11,215 to
# the north wall), one washbasin in each anteroom on the partition between them; the WC barrierefrei (EG)
# 1 WC with its frame in front of the wall and 1 washbasin. Heights: WC on the floor, urinal 35 cm, basin
# top 85 cm. Positions in WC group 1 (south-east); group 2 (north-west) is the same turned by 180°.
VW_D, VW_H = round(S.AX[6] + S.MODUL - S.VORWAND, 3), round(S.AX[6] + S.MODUL + S.VORWAND, 3)   # 31,98 / 32,82
XM = S.AX[6] + S.MODUL                                                                         # 32,40
SANITAER = {  # room name → [(key, form, x, y, winkel, height above FFB)]; (x, y) = left back corner
    "WC Damen": [("SAN-WC", "wc", VW_D - FLIESE + RAHMEN, 11.85 - 0.19, 90, 0.0),
                 ("SAN-WC", "wc", VW_D - FLIESE + RAHMEN, 12.90 - 0.19, 90, 0.0)],
    "WC Herren": [("SAN-UR", "urinal", VW_H + FLIESE, 11.65 + 0.18, 270, 0.35),
                  ("SAN-UR", "urinal", VW_H + FLIESE, 12.25 + 0.18, 270, 0.35),
                  ("SAN-WC", "wc", VW_H + FLIESE - RAHMEN, 12.95 + 0.19, 270, 0.0)],
    "Vorraum D": [("SAN-WT", "waschtisch", XM - TW100 / 2 - FLIESE, 9.25 - 0.30, 90, 0.69)],
    "Vorraum H": [("SAN-WT", "waschtisch", XM + TW100 / 2 + FLIESE, 9.25 + 0.30, 270, 0.69)],
}
WC_BF = [("SAN-WC", "wc", S.AX[1] + TW100 / 2 + FLIESE, 2.20 + 0.19, 270, 0.0),      # west wall
         ("SAN-WT", "waschtisch", S.AX[2] - TW100 / 2 - FLIESE, 3.60 - 0.30, 90, 0.69)]   # east wall
NAMEN = {"SAN-WC": "WC", "SAN-UR": "Urinal", "SAN-WT": "Waschtisch"}


def sanitaer(b) -> None:
    for g in range(1, len(KEYS)):
        for i, r in enumerate(S.raeume(g)):
            if r["name"] == "WC barrierefrei":
                teile = WC_BF
            elif r["x0"] > L / 2:
                teile = SANITAER.get(r["name"], ())
            else:      # group 2: turned by 180°
                teile = [(k, f, *dreh((x, y)), (w + 180) % 360, z) for k, f, x, y, w, z in SANITAER.get(r["name"], ())]
            for k, (key, form, x, y, w, z) in enumerate(teile):
                sp = raum(b, g, i)
                b.geraet(key, f"{NAMEN[key]} {sp.Name} {k + 1}", KEYS[g], x, y, FFB[g] + z, form, winkel=w,
                         system="Trinkwasser" if key == "SAN-WT" else "Abwasser", raum=sp)


# --- ventilation ------------------------------------------------------------------------------------
def _frei(r, rr):
    """The room's plan rectangle without its installation wall zone (S.vorwaende)."""
    x0, x1, y0, y1 = r["x0"], r["x1"], r["y0"], r["y1"]
    for q, a0, a1, _, _ in S.vorwaende(rr):
        if q is r:
            x0, x1 = (a1, x1) if abs(a0 - x0) < 1e-6 else (x0, a0)
    return x0, x1, y0, y1


def _auslaesse(g: int):
    """Outlets (room index, x centre, y centre). WCs: one, 0,70 m from the wall opposite the door, in the
    middle of the free width (the WC barrierefrei under the duct that serves it); Konferenz and Besprechung:
    one per façade module on the room's middle line across the modules (between the rows of lights)."""
    rr = S.raeume(g)
    out = []
    for i, r in enumerate(rr):
        n = r["name"]
        if n == "WC barrierefrei":
            out.append((i, S.AX[1] + D_LK, r["y0"] + 0.75))
        elif n.startswith("WC"):
            x0, x1, y0, y1 = _frei(r, rr)
            tuer = r["tueren"][0][0]
            y = y1 - 0.70 if tuer == "S" else y0 + 0.70
            out.append((i, (x0 + x1) / 2, y))
        elif n.startswith(("Besprechung", "Konferenz")):
            k = round(max(r["x1"] - r["x0"], r["y1"] - r["y0"]) / S.MODUL)
            if n == "Besprechung":                           # courtyard façade along x (north wing)
                out += [(i, r["x0"] + S.MODUL * (j + 0.5), Y_BESPR) for j in range(k)]
            else:
                out += [(i, (r["x0"] + r["x1"]) / 2, r["y0"] + S.MODUL * (j + 0.5)) for j in range(k)]
    return out


Y_BESPR = L - Y_LS    # the Besprechung outlets lie on the line of its duct from shaft 2 (32,35)


def lueftung(b) -> None:
    d = D_LK
    _, lg = _ring(d)
    a, bb = S.AX[1] + d, S.AX[8] - d
    for g in range(len(KEYS)):
        z = hoehen(g)["LK"]
        rr = S.raeume(g)
        aus = _auslaesse(g)
        if g == 0:
            _lauf(b, "LU-K", "Lüftungskanal aus der Zentrale", g, (X_LINK_LU, Y_LINK), (X_LINK_LU, a), z,
                  ("rechteck", *LK), "Lüftung")
            intervalle = _ug_intervalle(d, X_LINK_LU, Y_LS)
        elif g == 1:
            # EG: east corridor from shaft 1 north to the last Konferenz 3 outlet; west corridor from shaft 2
            # south to the south-west corner (Konferenz 1, 2 and the WC barrierefrei)
            y_ende = max(y for i, x, y in aus if rr[i]["name"].startswith("Konferenz") and x > L / 2)
            intervalle = [(ring_s(d, bb, Y_LS), ring_s(d, bb, y_ende)), (ring_s(d, a, L - Y_LS), 4 * lg)]
        else:
            intervalle = []
        _ringlauf(b, "LU-K", "Lüftungskanal", g, d, z, ("rechteck", *LK), "Lüftung", intervalle)
        for nr, f in ((1, lambda p: p), (2, dreh)):
            ziel = f((X_LS, Y_LS))
            if intervalle:
                _lauf(b, "LU-S", f"Lüftungskanal Anbindung Schacht {nr}", g, f((bb - LK[0] / 2, Y_LS)), ziel, z,
                      ("rechteck", *LS), "Lüftung")
            if g:
                b.leitung("LU-S", f"Lüftungskanal Steigstrang Schacht {nr} {KEYS[g]}", KEYS[g],
                          (*ziel, hoehen(g - 1)["LK"]), (*ziel, z), ("rechteck", *LS), system="Lüftung")
        # the Besprechung (north wing, beside WC group 2): straight from shaft 2 east above the WC Damen
        x_b = [x for i, x, y in aus if rr[i]["name"] == "Besprechung"]
        if x_b:
            _lauf(b, "LU-S", "Lüftungskanal Anbindung Besprechung", g, dreh((X_LS, Y_LS)), (max(x_b), Y_BESPR), z,
                  ("rechteck", *LS), "Lüftung")
        for k, (i, x, y) in enumerate(aus):
            sp = raum(b, g, i)
            n = rr[i]["name"]
            b.geraet("LU-A", f"Luftauslass {sp.Name} {k + 1}", KEYS[g], x - 0.30, y - 0.30, ud(g), "luftauslass",
                     system="Lüftung", raum=sp)
            if n.startswith("WC") and n != "WC barrierefrei":
                continue          # WCs beside the shaft: exhaust straight into it (connection not drawn)
            z_r = z
            if n == "WC barrierefrei":       # from the south-west corner of the west duct, south over the corridor,
                z_r = ud(g) + UD_DICKE + LR / 2 + 0.005     # below the heating pipes and the tray it crosses there
                _lauf(b, "LU-R", f"Lüftungsrohr {sp.Name}", g, (x, a), (x, y), z_r, ("rund", LR), "Lüftung")
            elif n.startswith("Konferenz"):  # from the main duct across the corridor wall into the room
                kante = a + LK[0] / 2 if x < L / 2 else bb - LK[0] / 2
                _lauf(b, "LU-R", f"Lüftungsrohr {sp.Name} {k + 1}", g, (kante, y), (x, y), z, ("rund", LR), "Lüftung")
            b.leitung("LU-R", f"Lüftungsrohr {sp.Name} {k + 1} Abgang", KEYS[g], (x, y, ud(g) + 0.05), (x, y, z_r),
                      ("rund", LR), system="Lüftung", raum=sp)


# --- electrical -------------------------------------------------------------------------------------
def _balken():
    """Plan bands of the precast beams (x0, x1, y0, y1), in the storeys that have them (EG to 2. OG)."""
    h = S.UNTERZUG[0] / 2
    return [(x0, x1, y0 - h, y1 + h) if y0 == y1 else (x0 - h, x0 + h, y0, y1) for x0, y0, x1, y1 in S.unterzuege()]


BALKEN = _balken()


def _unter_balken(x: float, y: float) -> bool:
    return any(x0 - 0.31 < x < x1 + 0.31 and y0 - 0.31 < y < y1 + 0.31 for x0, x1, y0, y1 in BALKEN)


def _leuchten(g: int, r: dict):
    """(x centre, y centre, z bottom) of the lights of a room. Offices with acoustic panels: two per façade
    module in the gaps of ``S.segel`` (2,85 and 4,90 m from the façade), pendants ABHANG_LE under the slab
    (below the beams); stairs: one on the floor landing beside the roof exit; lift and shaft: none; other
    rooms: one per LEUCHTE_JE_M2 begun, on a grid, in the suspended ceiling or on the slab (pendant where a
    beam is in the way)."""
    n, d = r["name"], r["decke"]
    if d == "-":
        return []
    oben = uk(g, r)
    if n.startswith("Treppenhaus"):
        p = (R.TREPPE[0] + 0.40, R.TREPPE[2] + 0.55)
        return [(*(p if r["x0"] < L / 2 else dreh(p)), oben - 0.08)]
    if d == "AKS":
        segel = S.segel([r])
        out = []
        for s1, s2 in zip(segel[0::2], segel[1::2]):        # per module: the panel at 1,00 and the one at 3,50 m
            c1 = ((s1[0] + s1[1]) / 2, (s1[2] + s1[3]) / 2)
            c2 = ((s2[0] + s2[1]) / 2, (s2[2] + s2[3]) / 2)
            for t in (0.5, 1.32):                           # (2,85 - 1,60) / 2,50 and (4,90 - 1,60) / 2,50
                out.append((c1[0] + t * (c2[0] - c1[0]), c1[1] + t * (c2[1] - c1[1]), oben - ABHANG_LE))
        return out
    w, t = r["x1"] - r["x0"], r["y1"] - r["y0"]
    anzahl = math.ceil(w * t / LEUCHTE_JE_M2 - 1e-9)
    nx = max(1, min(anzahl, round(math.sqrt(anzahl * w / t))))
    ny = math.ceil(anzahl / nx)
    out = []
    for a in range(nx):
        for c in range(ny):
            x, y = r["x0"] + w * (a + 0.5) / nx, r["y0"] + t * (c + 0.5) / ny
            if d in ("MF", "GK"):
                z = ud(g)
                if g:      # a light under a beam (in the OG lower than the ceiling): move it along the room
                    lang = w >= t
                    for dv in (0.0, 0.5, -0.5, 1.0, -1.0, 1.5, -1.5):
                        xx, yy = (x + dv, y) if lang else (x, y + dv)
                        if not _unter_balken(xx, yy):
                            x, y = xx, yy
                            break
            else:
                z = oben - (ABHANG_LE if g and _unter_balken(x, y) else 0.08)
            out.append((x, y, z))
    return out


def elektro(b) -> None:
    for g in range(len(KEYS)):
        _, lg = _ring(D_KT)
        _ringlauf(b, "KT", "Kabelrinne", g, D_KT, hoehen(g)["KT"], ("rinne", 0.30, 0.06), "Elektro", [(0.0, 4 * lg)])
        for i, rd in enumerate(S.raeume(g)):
            leuchten = _leuchten(g, rd)
            if not leuchten:
                continue
            sp = raum(b, g, i)
            for k, (x, y, z) in enumerate(leuchten):
                b.geraet("LE", f"Leuchte {sp.Name} {k + 1}", KEYS[g], x - 0.31, y - 0.31, z, "leuchte",
                         system="Beleuchtung", raum=sp)


# --- lift ---------------------------------------------------------------------------------------------
AZ_TUER = (0.90, 2.10)   # landing door (rohbau: door 0,90 × 2,10 m in the shell opening 1,10 × 2,20)


def aufzug(b) -> None:
    """The lift in the shaft of core 1 (rohbau.LIFT, clear 8,225 … 10,675 × 10,925 … 13,375): cabin at the
    bottom stop, two guide rails from the pit floor (rohbau.UNTERFAHRT) to the underside of the core's roof
    field, a landing door at each of the four stops in the shell opening of the shaft's south wall. One
    element (KG 461)."""
    x0, x1, y0, y1 = R.LIFT
    z0, grube, kopf = FFB[0], FFB[0] - R.UNTERFAHRT, uk(len(KEYS) - 1)
    q = b.quader
    items = [q(0.25, 0.20, 0.0, x1 - x0 - 0.5, y1 - y0 - 0.45, 2.30),
             q(0.08, (y1 - y0) / 2 - 0.05, grube - z0, 0.10, 0.10, kopf - grube),
             q(x1 - x0 - 0.18, (y1 - y0) / 2 - 0.05, grube - z0, 0.10, 0.10, kopf - grube)]
    tb, th = AZ_TUER
    for z in FFB:
        items.append(q((x1 - x0 - tb) / 2, 0.0, z - z0, tb, 0.05, th))
    i = next(i for i, r in enumerate(S.raeume(0)) if r["name"] == "Aufzug")
    b.element("AZ", "Aufzug", KEYS[0], matrix(x0, y0, z0), b._items(items), raum=raum(b, 0, i),
              Haltestellen=len(FFB), Foerderhoehe=round(FFB[-1] - FFB[0], 2))


def bauen(b) -> None:
    _DURCH.clear()
    heizung(b)
    sanitaer(b)
    lueftung(b)
    elektro(b)
    aufzug(b)
    durchbrueche(b)
