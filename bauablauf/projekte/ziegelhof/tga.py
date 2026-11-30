"""Part C of the Ziegelhof demo (round 4): building services (TGA) as simple bodies.

Heating (radiator under every F1, main pipes in the corridors, risers in the WC shaft), sanitary
(WCs, washbasins, urinals), ventilation (ducts in the corridor ceilings, outlets in WCs and
meeting rooms), electrical (cable trays in the corridor ceilings, lights per room) and the lift.
Every element is one trade's work in one step and belongs to one LV position and cost group.
Numbers come from ``spezifikation``; sizes it does not give are marked ANNAHME.

Layout of the corridor ceiling void (y across the corridor, z below the underside of the slab):
cable tray at the south, heating flow and return in the middle, the main duct at the north. The
pipes and the duct turn north to the WC shaft (x 18,60 … 19,20) at x = 18,9 and rise there.
"""

from __future__ import annotations

import math

from ...modell import matrix
from . import raum
from . import spezifikation as S

FARBEN = {"Heizung": (0.80, 0.25, 0.22), "Sanitaer": (0.96, 0.96, 0.98), "Lueftung": (0.55, 0.70, 0.55),
          "Elektro": (0.95, 0.75, 0.20), "Aufzug": (0.50, 0.52, 0.60)}

BAUTEILE = {
    "HK": ("IfcSpaceHeater", "RADIATOR", "Flachheizkörper Typ 22, 1,60 × 0,60 m, unter Fenster F1", "Heizung", "423"),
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
    "AZ": ("IfcTransportElement", "ELEVATOR", "Personenaufzug 1000 kg, 5 Haltestellen, mit Schachttüren", "Aufzug",
           "461"),
}

KEYS = [k for k, _, _ in S.GESCHOSSE]
FFB = [z for *_, z in S.GESCHOSSE]
ROH_DACH = S.OK_DACH_FERTIG - S.DACHAUFBAU          # top of the roof slab: 13.70
FLUR = (S.AY["B"], S.AY["C"])                       # corridor band 5.70 … 8.10

# --- assumptions (ANNAHME) -----------------------------------------------------------------------
UD = {1: 3.00}         # underside of the suspended ceilings (MF, GK) above the FFB: EG 3,00, 1.-3. OG 2,50 (part B)
PUTZ = 0.015           # ANNAHME: inner plaster on the outer walls (part A), the radiators hang in front of it
FLIESE = 0.025         # ANNAHME: tiles with adhesive on the WC walls (part B); sanitary objects stand on them
HK_UNTEN = 0.12        # ANNAHME: radiator 12 cm above the FFB (window sill at 0,90)
ROHR_D = 0.05          # ANNAHME: heating pipe DN 20 with insulation, 5 cm outside
LEUCHTE_JE_M2 = 10.0   # ANNAHME: one 625 × 625 light per 10 m² begun (about 500 lx in offices)
UNTERFAHRT = 1.20      # ANNAHME: lift pit 1,20 m below the UG floor (as rohbau.py)
AZ_TUER = (0.90, 2.10)  # ANNAHME: lift landing door 0,90 × 2,10 m (shell opening 1,10 × 2,20, rohbau.py)

# plan positions (x, y) in the corridor and the shaft
Y_KT, Y_VL, Y_RL, Y_LK = 6.15, 6.90, 6.75, 7.60     # tray, flow, return, main duct (centres)
LK = (0.40, 0.20)                                   # main duct, width × height
LS = (0.24, 0.20)                                   # duct to the shaft and in it
X_VL, X_RL, X_LS = 18.66, 18.76, 19.075             # west of / east of the WC partition at x = 18,90
Y_STEIG_HZ, Y_STEIG_LU = 10.40, 10.90               # risers in the shaft (clear y 10,265 … 11,265)


def roh(g: int) -> float:
    return FFB[g] - S.AUFBAU


def uk(g: int) -> float:
    """Underside of the slab above storey g."""
    oben = roh(g + 1) if g + 1 < len(FFB) else ROH_DACH
    return oben - S.DECKE


def ud(g: int) -> float:
    """Underside of the suspended ceilings in storey g, absolute."""
    return FFB[g] + UD.get(g, 2.50)


# The void between ceiling and slab is 0,35 m in the EG (3,37 - 3,00 - 0,02): everything hangs within
# 0,335 m under the slab.
def z_vl(g):  # flow pipe, centre
    return uk(g) - 0.255


def z_rl(g):  # return pipe, centre (below the flow, so its branch to the shaft passes under it)
    return uk(g) - 0.31


def z_lk(g):  # main duct, centre (top 2 cm under the slab)
    return uk(g) - 0.12


def z_kt(g):  # cable tray, centre
    return uk(g) - 0.31


def _leitung(b, key, name, g, p0, p1, profil, system, r):
    """A straight run; ifc5d measures its length (Qto_<Class>BaseQuantities.Length)."""
    return b.leitung(key, name, KEYS[g], p0, p1, profil, system=system, raum=r)


def _flur(g: int):
    """Corridor rooms of storey g along the corridor band: [(index, x0, x1)] between the inner wall faces."""
    kante = S.KELLERWAND if g == 0 else S.AW_INNEN
    out = []
    for i, r in enumerate(S.raeume(g)):
        if (r["name"].startswith("Flur") or r["name"] == "Eingangshalle") and r["y0"] <= FLUR[0] and r["y1"] >= FLUR[1]:
            out.append((i, max(r["x0"], kante), min(r["x1"], S.L - kante)))
    return sorted(out, key=lambda t: t[1])


def _raum_bei(g: int, x: float, y: float) -> int:
    for i, r in enumerate(S.raeume(g)):
        if r["x0"] <= x <= r["x1"] and r["y0"] <= y <= r["y1"] and r["name"] != "Aufzug":
            return i
    raise ValueError(f"kein Raum bei {x}/{y} in {KEYS[g]}")


# --- heating ----------------------------------------------------------------------------------------
def heizung(b) -> None:
    for g in range(len(KEYS)):
        rr = S.raeume(g)
        # radiators: one under every F1, centred on it, in front of the plaster
        for xc, seite, typ in S.fenster(g, rr):
            if typ != "F1":
                continue
            i = _raum_bei(g, xc, 0.0 if seite == "S" else S.B)
            dx = 1.60
            if seite == "S":
                x, y, w = xc - dx / 2, S.AW_INNEN + PUTZ, 0
            else:
                x, y, w = xc + dx / 2, S.B - S.AW_INNEN - PUTZ, 180
            b.geraet("HK", f"Heizkörper {KEYS[g]} {'Süd' if seite == 'S' else 'Nord'} {xc:g}", KEYS[g], x, y,
                     FFB[g] + HK_UNTEN, "heizkoerper", winkel=w, system="Heizung", raum=raum(b, g, i))
        # main pipes in the corridor (UG: from the boiler room at x 35,1 to the shaft)
        abschnitte = _flur(g) if g else [(i, X_VL - 0.1, 35.1) for i, *_ in _flur(g)]
        for i, x0, x1 in abschnitte:
            r = raum(b, g, i)
            for art, y, z, system in (("Vorlauf", Y_VL, z_vl(g), "Heizung Vorlauf"),
                                      ("Rücklauf", Y_RL, z_rl(g), "Heizung Rücklauf")):
                _leitung(b, "HZ-V", f"Heizung {art} {r.Name}", g, (x0, y, z), (x1, y, z), ("rund", ROHR_D), system, r)
        # branch from the corridor north to the shaft; the riser in the shaft from the storey below
        i = next(i for i, x0, x1 in _flur(g) if x0 <= X_VL <= x1)
        r = raum(b, g, i)
        for art, x, y, z, system in (("Vorlauf", X_VL, Y_VL, z_vl, "Heizung Vorlauf"),
                                     ("Rücklauf", X_RL, Y_RL, z_rl, "Heizung Rücklauf")):
            _leitung(b, "HZ-V", f"Heizung {art} Anbindung Schacht {KEYS[g]}", g, (x, y + ROHR_D / 2, z(g)),
                     (x, Y_STEIG_HZ - ROHR_D / 2, z(g)), ("rund", ROHR_D), system, r)
            if g:
                _leitung(b, "HZ-S", f"Heizung {art} Steigleitung {KEYS[g]}", g, (x, Y_STEIG_HZ, z(g - 1)),
                         (x, Y_STEIG_HZ, z(g)), ("rund", ROHR_D), system, None)


# --- sanitary ---------------------------------------------------------------------------------------
# ANNAHME (office layout per storey and sex): WC Damen 2 WCs, WC Herren 1 WC + 2 urinals, wall-hung on the
# installation walls of part A (20 cm, up to FFB + 1,20: Damen face x = 18,65, Herren face x = 19,15,
# barrierefrei face x = 21,85); one washbasin in each anteroom (west wall, north of the door swing);
# WC barrierefrei (EG) 1 WC and 1 washbasin. Heights: WC on the floor, urinal 35 cm, basin top 85 cm.
# The WC body of ``detail.geraet`` has a 12 cm deep frame (Vorwandelement) behind the bowl: it is set into
# the installation wall, so the bowl starts on the tiles.
VORWAND = {"WC Damen": 18.65, "WC Herren": 19.15, "WC barrierefrei": 21.85}   # faces, from part A
RAHMEN = 0.12
SANITAER = {  # room name → [(key, form, x, y, winkel, height above FFB)]; (x, y) = left back corner
    "WC Damen": [("SAN-WC", "wc", VORWAND["WC Damen"] - FLIESE + RAHMEN, 11.95 - 0.19, 90, 0.0),
                 ("SAN-WC", "wc", VORWAND["WC Damen"] - FLIESE + RAHMEN, 13.05 - 0.19, 90, 0.0)],
    "WC Herren": [("SAN-UR", "urinal", VORWAND["WC Herren"] + FLIESE, 11.75 + 0.18, 270, 0.35),
                  ("SAN-UR", "urinal", VORWAND["WC Herren"] + FLIESE, 12.35 + 0.18, 270, 0.35),
                  ("SAN-WC", "wc", VORWAND["WC Herren"] + FLIESE - RAHMEN, 13.05 + 0.19, 270, 0.0)],
    "Vorraum D": [("SAN-WT", "waschtisch", 16.25 + FLIESE, 9.60 + 0.30, 270, 0.69)],
    "Vorraum H": [("SAN-WT", "waschtisch", 18.95 + FLIESE, 9.60 + 0.30, 270, 0.69)],
    "WC barrierefrei": [("SAN-WC", "wc", VORWAND["WC barrierefrei"] + FLIESE - RAHMEN, 9.90 + 0.19, 270, 0.0),
                        ("SAN-WT", "waschtisch", 22.60, 10.85 - FLIESE, 180, 0.69)],
}
NAMEN = {"SAN-WC": "WC", "SAN-UR": "Urinal", "SAN-WT": "Waschtisch"}


def sanitaer(b) -> None:
    for g in range(1, len(KEYS)):
        for i, r in enumerate(S.raeume(g)):
            for k, (key, form, x, y, w, z) in enumerate(SANITAER.get(r["name"], ())):
                sp = raum(b, g, i)
                b.geraet(key, f"{NAMEN[key]} {sp.Name} {k + 1}", KEYS[g], x, y, FFB[g] + z, form, winkel=w,
                         system="Trinkwasser" if key == "SAN-WT" else "Abwasser", raum=sp)


# --- ventilation ------------------------------------------------------------------------------------
def _auslaesse(g: int):
    """Outlets (room index, x centre, y centre): WCs one each, near the WCs; meeting rooms one per
    façade module, on the room's centre line (between the rows of lights)."""
    out = []
    for i, r in enumerate(S.raeume(g)):
        n = r["name"]
        if n in ("WC Damen", "WC barrierefrei"):
            out.append((i, r["x1"] - 0.85, r["y1"] - 0.90 if n == "WC Damen" else r["y1"] - 0.60))
        elif n == "WC Herren":
            out.append((i, r["x0"] + 0.55, r["y1"] - 0.90))
        elif n in ("Besprechung", "Konferenz"):
            k = round((r["x1"] - r["x0"]) / S.MODUL)
            out += [(i, r["x0"] + S.MODUL * (j + 0.5), (r["y0"] + r["y1"]) / 2) for j in range(k)]
    return out


def lueftung(b) -> None:
    for g in range(len(KEYS)):
        z = z_lk(g)
        abschnitte = _flur(g) if g else [(i, X_LS - 0.2, 27.0) for i, *_ in _flur(g)]   # UG: from the plant room
        for i, x0, x1 in abschnitte:
            r = raum(b, g, i)
            _leitung(b, "LU-K", f"Lüftungskanal {r.Name}", g, (x0, Y_LK, z), (x1, Y_LK, z), ("rechteck", *LK),
                     "Lüftung", r)
        i = next(i for i, x0, x1 in _flur(g) if x0 <= X_LS <= x1)
        _leitung(b, "LU-S", f"Lüftungskanal Anbindung Schacht {KEYS[g]}", g, (X_LS, Y_LK + LK[0] / 2, z),
                 (X_LS, Y_STEIG_LU - LS[1] / 2, z), ("rechteck", *LS), "Lüftung", raum(b, g, i))
        if g:
            _leitung(b, "LU-S", f"Lüftungskanal Steigstrang {KEYS[g]}", g, (X_LS, Y_STEIG_LU, z_lk(g - 1)),
                     (X_LS, Y_STEIG_LU, z), ("rechteck", *LS), "Lüftung", None)
        for k, (i, x, y) in enumerate(_auslaesse(g)):
            sp = raum(b, g, i)
            b.geraet("LU-A", f"Luftauslass {sp.Name} {k + 1}", KEYS[g], x - 0.30, y - 0.30, ud(g), "luftauslass",
                     system="Lüftung", raum=sp)
            if S.raeume(g)[i]["name"].startswith("WC"):
                continue          # WCs: exhaust straight into the shaft beside them (connection not drawn)
            d = 0.16
            # branch from the main duct south into the room, then down to the outlet
            _leitung(b, "LU-R", f"Lüftungsrohr {sp.Name} {k + 1}", g, (x, Y_LK - LK[0] / 2, z), (x, y + d / 2, z),
                     ("rund", d), "Lüftung", sp)
            _leitung(b, "LU-R", f"Lüftungsrohr {sp.Name} {k + 1} Abgang", g, (x, y, ud(g) + 0.05), (x, y, z),
                     ("rund", d), "Lüftung", sp)


# --- electrical -------------------------------------------------------------------------------------
def _leuchten(g: int, r: dict):
    """(x centre, y centre, z bottom) of the lights of a room. Offices with acoustic panels: two per
    façade module in the gaps between the panels (``S.segel``), hung 40 cm below the slab; other rooms:
    one per LEUCHTE_JE_M2 begun, on a grid, in the suspended ceiling or on the slab. Stairs: one on the
    floor landing (the slab above it has no hole). Lift: none."""
    n, d = r["name"], r["decke"]
    if d == "-":
        return []
    if n.startswith("Treppenhaus"):
        return [(r["x0"] + 0.60, S.AY["C"] + 0.75, uk(g) - 0.08)]
    if d == "AKS":
        k = round((r["x1"] - r["x0"]) / S.MODUL)
        return [(r["x0"] + S.MODUL * (j + 0.5), r["y0"] + ya, uk(g) - 0.40) for j in range(k) for ya in (2.85, 5.20)]
    z = ud(g) if d in ("MF", "GK") else uk(g) - 0.08
    w, t = r["x1"] - r["x0"], r["y1"] - r["y0"]
    anzahl = math.ceil(w * t / LEUCHTE_JE_M2 - 1e-9)
    nx = max(1, min(anzahl, round(math.sqrt(anzahl * w / t))))
    ny = math.ceil(anzahl / nx)
    return [(r["x0"] + w * (a + 0.5) / nx, r["y0"] + t * (c + 0.5) / ny, z) for a in range(nx) for c in range(ny)]


def elektro(b) -> None:
    for g in range(len(KEYS)):
        for i, x0, x1 in _flur(g):
            r = raum(b, g, i)
            _leitung(b, "KT", f"Kabelrinne {r.Name}", g, (x0, Y_KT, z_kt(g)), (x1, Y_KT, z_kt(g)), ("rinne", 0.30, 0.06),
                     "Elektro", r)
        for i, rd in enumerate(S.raeume(g)):
            leuchten = _leuchten(g, rd)
            if not leuchten:
                continue
            sp = raum(b, g, i)
            for k, (x, y, z) in enumerate(leuchten):
                b.geraet("LE", f"Leuchte {sp.Name} {k + 1}", KEYS[g], x - 0.31, y - 0.31, z, "leuchte",
                         system="Beleuchtung", raum=sp)


# --- lift ---------------------------------------------------------------------------------------------
def aufzug(b) -> None:
    """The lift in the shaft of rohbau.py (clear 13,90 … 16,10 × 11,30 … 13,68): cabin at the bottom stop,
    two guide rails from the pit floor to the top of the roof slab, a landing door at each of the five
    stops in the shell opening of the shaft's south wall (centred at x 15,00). One element (KG 461)."""
    x0, x1, y0, y1 = 13.8 + S.WAND_KERN / 2, 16.2 - S.WAND_KERN / 2, 11.2 + S.WAND_KERN / 2, S.B - S.AW_INNEN
    z0, grube = FFB[0], FFB[0] - UNTERFAHRT
    q = b.quader
    items = [q(0.25, 0.20, 0.0, x1 - x0 - 0.5, y1 - y0 - 0.45, 2.30),
             q(0.08, (y1 - y0) / 2 - 0.05, grube - z0, 0.10, 0.10, ROH_DACH - grube),
             q(x1 - x0 - 0.18, (y1 - y0) / 2 - 0.05, grube - z0, 0.10, 0.10, ROH_DACH - grube)]
    tb, th = AZ_TUER
    for z in FFB:
        items.append(q((x1 - x0 - tb) / 2, 0.0, z - z0, tb, 0.05, th))
    i = next(i for i, r in enumerate(S.raeume(0)) if r["name"] == "Aufzug")
    b.element("AZ", "Aufzug", KEYS[0], matrix(x0, y0, z0), b._items(items), raum=raum(b, 0, i),
              Haltestellen=len(FFB), Foerderhoehe=round(FFB[-1] - FFB[0], 2))


def bauen(b) -> None:
    heizung(b)
    sanitaer(b)
    lueftung(b)
    elektro(b)
    aufzug(b)
