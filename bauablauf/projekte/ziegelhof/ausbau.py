"""Ziegelhof, part A of round 4: the fit-out (Ausbau) without floors, ceilings and services.

Every room of the specification as an IfcSpace (``raum``); drywall from the EG up (corridor
walls TW150, room partitions TW100, installation walls in the WCs) where rooms meet and no
concrete or masonry wall of the shell stands; inner plaster on masonry and concrete faces
(per room side); inner doors T1, T2, T3 (Tischler) and T30, ST (Metallbau), in the drywall
or in the shell's openings; railings and wall handrails in both stairs; built-in furniture;
paint per room side and on the open slabs (rooms with a painted ceiling, ``ROH`` / ``AKS``).

Not here: screed, floor coverings, wall tiles, skirting, suspended ceilings and acoustic panels
(module ``belaege``), services (module ``tga``), outer doors (module ``fassade``).

Every number comes from ``spezifikation``; the places of the shell's walls, columns, stairs and
openings from ``rohbau`` (read only). Sizes the specification does not give are marked ANNAHME.
"""

from __future__ import annotations

from ...detail import PSET_MENGEN
from . import raum, raum_nummer
from . import rohbau as R
from . import spezifikation as S

FARBEN = {
    "Trockenbau": (0.80, 0.79, 0.75), "Putz": (0.90, 0.89, 0.86), "Tuer Holz": (0.62, 0.45, 0.28),
    "Tuer Stahl": (0.70, 0.22, 0.20), "Gelaender": (0.25, 0.25, 0.28), "Moebel": (0.78, 0.66, 0.50),
    "Farbe": (0.97, 0.96, 0.93),
}

# Bauteilschlüssel → (IFC class, predefined type, description, material, DIN 276 cost group)
BAUTEILE = {
    "TB-TW150": ("IfcWall", "PARTITIONING", "Flurwand Metallständer CW 100, beidseitig 2 × 12,5 mm GK, d=15 cm, EI 30",
                 "Trockenbau", "342"),
    "TB-TW100": ("IfcWall", "PARTITIONING", "Trennwand Metallständer CW 75, beidseitig 12,5 mm GK, d=10 cm",
                 "Trockenbau", "342"),
    "TB-VW": ("IfcWall", "PARTITIONING", "Installationsvorwand Metallständer, 2 × 12,5 mm GK imprägniert, d=20 cm, "
              "h=1,20 m", "Trockenbau", "342"),
    "PU-A": ("IfcCovering", "CLADDING", "Innenputz Kalkgips 15 mm auf Außenwand", "Putz", "336"),
    "PU-I": ("IfcCovering", "CLADDING", "Innenputz Kalkgips 15 mm auf Innenwand", "Putz", "345"),
    "TI-T1": ("IfcDoor", "DOOR", S.TUEREN["T1"][0], "Tuer Holz", "344"),
    "TI-T2": ("IfcDoor", "DOOR", S.TUEREN["T2"][0], "Tuer Holz", "344"),
    "TI-T3": ("IfcDoor", "DOOR", S.TUEREN["T3"][0], "Tuer Holz", "344"),
    "TS-T30": ("IfcDoor", "DOOR", S.TUEREN["T30"][0], "Tuer Stahl", "344"),
    "TS-ST": ("IfcDoor", "DOOR", S.TUEREN["ST"][0], "Tuer Stahl", "344"),
    "GEL": ("IfcRailing", "GUARDRAIL", "Treppengeländer Stahl, Füllstab, h=1,00 m", "Gelaender", "359"),
    "HL": ("IfcRailing", "HANDRAIL", "Wandhandlauf Stahl Ø 42 mm auf Wandhaltern, h=0,90 m", "Gelaender", "359"),
    "EB-KUE": ("IfcFurniture", "USERDEFINED", "Küchenzeile mit Unter- und Oberschränken, Arbeitsplatte", "Moebel",
               "381"),
    "EB-WS": ("IfcFurniture", "USERDEFINED", "Wandschrank raumhoch am Aufzug", "Moebel", "381"),
    "EB-TRE": ("IfcFurniture", "USERDEFINED", "Empfangstresen mit erhöhter Front", "Moebel", "381"),
    "EB-GAR": ("IfcFurniture", "USERDEFINED", "Garderobe mit Stange und Hutablage", "Moebel", "381"),
    "MAL-A": ("IfcCovering", "CLADDING", "Dispersionsanstrich Wand, Innenseite Außenwand", "Farbe", "336"),
    "MAL-I": ("IfcCovering", "CLADDING", "Dispersionsanstrich Wand innen", "Farbe", "345"),
    "MAL-D": ("IfcCovering", "CEILING", "Dispersionsanstrich Deckenuntersicht (Rohdecke)", "Farbe", "354"),
}

# the installation wall (TB-VW) is no type of ``detail.WANDTYPEN``
WANDTYPEN = {
    "VW200": ("Installationsvorwand Metallständer CW 50 mit Tragständern, 2 × 12,5 mm GKBI, d=20 cm", "PARTITIONING",
              [("Gipskarton GKBI 2 × 12,5 mm", "gypsum", 0.025), ("Installationsebene / CW 50", "insulation", 0.175)],
              dict(tragend=False)),
}

KEYS, FFB = R.KEYS, R.FFB
B, L = S.B, S.L
TW150, TW100 = S.WAND_TROCKENBAU["TW150"], S.WAND_TROCKENBAU["TW100"]
TUER_KEY = {"T1": "TI-T1", "T2": "TI-T2", "T3": "TI-T3", "T30": "TS-T30", "ST": "TS-ST"}
BRAND = {"T30": "EI2 30-C5-Sa", "ST": "EI2 30-C5"}

# --- assumptions (ANNAHME): sizes the specification does not give ----------------------------
PUTZ = 0.015              # ANNAHME: inner plaster 15 mm, on every masonry and concrete face inside
FARBE = 0.002             # paint layer (modelled 2 mm so it is visible)
SEITENTEIL = 0.50         # T3: fixed glass side panel (specification, TUER_MASSE comment)
VORWAND = (0.20, 1.20)    # ANNAHME: installation wall in the WCs 20 cm deep, 1,20 m above the finished floor
GEL_H, HL_H = 1.00, 0.90  # ANNAHME: guard rail 1,00 m above the nosing line, handrail 0,90 m
HL_ABSTAND = 0.07         # ANNAHME: handrail axis 7 cm off the wall face (plaster + bracket)
# ANNAHME: wall paint reaches from the finished floor to the underside of the suspended ceiling where the room
# has one (MF, GK; heights as module belaege assumes them: EG 3,00 m, 1.-3. OG 2,50 m), else to the slab.
UK_UNTERDECKE = {"EG": 3.00, "1OG": 2.50, "2OG": 2.50, "3OG": 2.50}
# ANNAHME (correction of a size): the Wandschrank of the specification starts at x = 13.85, inside the 20 cm
# concrete wall of stair 1 (face at 13.90). It is set against the plastered face, 0,45 m deep as specified.


def anstrich_hoehe(i: int, r: dict, hoehe: float) -> float:
    """Height of the wall paint above the finished floor (see ANNAHME above)."""
    if r["decke"] in ("MF", "GK"):
        return min(hoehe, UK_UNTERDECKE[KEYS[i]])
    return hoehe


def raumhoehe(i: int) -> float:
    """Finished floor to the underside of the slab above (the roof slab above the 3. OG), as the frame's raum()."""
    return round(R.uk(i) - FFB[KEYS[i]], 3)


# --- plan of the shell: footprints (x0, x1, y0, y1, kind) -------------------------------------------
# kinds: AW outer wall (plaster/paint inside count as 336), IW inner concrete or masonry wall, STZ inner
# column, TB drywall (no plaster). Taken from rohbau.py (read only) and fassade.py.
def _rohbau_grundriss(i: int) -> list[tuple]:
    out = []
    e = R.kante(i)                              # half the outer wall: 0.15 in the UG, 0.12 above
    out += [(-e, L + e, -e, e, "AW"), (-e, L + e, B - e, B + e, "AW"),
            (-e, e, -e, B + e, "AW"), (L - e, L + e, -e, B + e, "AW")]
    c = S.STUETZE_INNEN[0] / 2
    out += [(x - c, x + c, y - c, y + c, "STZ") for x, y in S.STUETZEN if y in (S.AY["B"], S.AY["C"])]
    k, n, yc = R.K, B - e, S.AY["C"]
    out += [(10.8 + k, 13.8 - k, yc - k, yc + k, "IW"), (10.8 - k, 10.8 + k, yc - k, n, "IW"),       # stair 1
            (13.8 - k, 13.8 + k, yc - k, n, "IW"),
            (13.8 + k, 16.2 - k, 11.2 - k, 11.2 + k, "IW"), (16.2 - k, 16.2 + k, 11.2 - k, n, "IW"),  # lift
            (34.8 + k, L - e, yc - k, yc + k, "IW"), (34.8 - k, 34.8 + k, yc - k, n, "IW")]          # stair 2
    if i == 0:
        out += [(*a, "IW") for a in _mauerwerk_ug()]
    else:
        x0, x1, y0, y1 = R.SCHACHT
        d = S.WAND_SCHACHT
        out.append((x0 - d, x1 + d, y0 - d, y1 + d, "IW"))
    return out


def _mauerwerk_ug() -> list[tuple]:
    """Footprints of the masonry inner walls of the basement, as ``rohbau.mauerwerk_ug`` builds them."""
    e, c, k, t = R.E_UG, S.STUETZE_INNEN[0] / 2, R.K, S.WAND_MAUERWERK_KELLER / 2
    AX, yb, yc = S.AX, S.AY["B"], S.AY["C"]
    flur_s = [(e, AX[1] - c)] + [(AX[j] + c, AX[j + 1] - c) for j in range(1, 6)] + [(AX[6] + c, L - e)]
    flur_n = [(e, AX[1] - c), (AX[1] + c, AX[2] - k), (AX[3] + c, AX[4] - c), (AX[4] + c, AX[5] - c),
              (AX[5] + c, AX[6] - c), (AX[6] + c, 34.8 - k)]
    out = [(x0, x1, yb - t, yb + t) for x0, x1 in flur_s] + [(x0, x1, yc - t, yc + t) for x0, x1 in flur_n]
    out += [(x - t, x + t, e, yb - c) for x in (AX[2], AX[4], AX[6])]
    out += [(x - t, x + t, yc + c, B - e) for x in (AX[1], AX[4], AX[5], AX[6])]
    out.append((AX[3] - t, AX[3] + t, yc + c, R.LIFT[2] - 2 * k))
    return out


# --- drywall ------------------------------------------------------------------------------------
def _grenzen(rr) -> list[tuple]:
    """Lines where two rooms meet and neither is open to the other: [("h", y, x0, x1) | ("v", x, y0, y1)],
    contiguous pieces merged."""
    roh = {}
    for a in rr:
        for b in rr:
            if abs(a["y1"] - b["y0"]) < 1e-6 and "N" not in a["offen"] and "S" not in b["offen"]:
                lo, hi = max(a["x0"], b["x0"]), min(a["x1"], b["x1"])
                if hi - lo > 1e-6:
                    roh.setdefault(("h", round(a["y1"], 3)), []).append((lo, hi))
            if abs(a["x1"] - b["x0"]) < 1e-6 and "O" not in a["offen"] and "W" not in b["offen"]:
                lo, hi = max(a["y0"], b["y0"]), min(a["y1"], b["y1"])
                if hi - lo > 1e-6:
                    roh.setdefault(("v", round(a["x1"], 3)), []).append((lo, hi))
    out = []
    for (r, c), stuecke in sorted(roh.items()):
        stuecke.sort()
        lo, hi = stuecke[0]
        for a, b in stuecke[1:]:
            if a <= hi + 1e-6:
                hi = max(hi, b)
            else:
                out.append((r, c, lo, hi))
                lo, hi = a, b
        out.append((r, c, lo, hi))
    return out


def _abzug(lo: float, hi: float, sperren) -> list[tuple]:
    frei = [(lo, hi)]
    for a, b in sperren:
        frei = [s for f0, f1 in frei for s in ((f0, min(f1, a)), (max(f0, b), f1)) if s[1] - s[0] > 1e-6]
    return [s for s in frei if s[1] - s[0] > 0.05]


def _stuecke(richtung: str, c: float, lo: float, hi: float, dicke: float, hindernisse) -> list[tuple]:
    """The free pieces of a wall of thickness `dicke` on the axis line, between the obstacles."""
    sperren = []
    for x0, x1, y0, y1, _ in hindernisse:
        q0, q1, l0, l1 = (y0, y1, x0, x1) if richtung == "h" else (x0, x1, y0, y1)
        if q0 < c + dicke / 2 - 1e-6 and q1 > c - dicke / 2 + 1e-6:
            sperren.append((l0, l1))
    return _abzug(lo, hi, sperren)


def trockenbau(b, i: int, rr, tueren) -> tuple[list, list]:
    """Drywall of storey i (EG up): TW150 on the corridor lines, then vertical TW100, then horizontal
    TW100, each running between the faces of what stands already. Returns (walls, footprints)."""
    g = KEYS[i]
    z, h = R.roh(i), R.uk(i) - R.roh(i)
    hindernisse = _rohbau_grundriss(i)
    grenzen = _grenzen(rr)
    flur = (S.AY["B"], S.AY["C"])
    stufen = [[(r, c, lo, hi) for r, c, lo, hi in grenzen if r == "h" and c in flur],
              [(r, c, lo, hi) for r, c, lo, hi in grenzen if r == "v"],
              [(r, c, lo, hi) for r, c, lo, hi in grenzen if r == "h" and c not in flur]]
    waende, neu = [], []
    for stufe, (typ, key, art) in zip(stufen, (("TW150", "TB-TW150", "Flurwand"), ("TW100", "TB-TW100", "Trennwand"),
                                               ("TW100", "TB-TW100", "Trennwand"))):
        d = S.WAND_TROCKENBAU[typ]
        for r, c, lo, hi in stufe:
            for a, e in _stuecke(r, c, lo, hi, d, hindernisse):
                if r == "h":
                    # T3 doors: the side panel lies toward the room's middle; a door at the east end of
                    # its room has it on the west, so that wall runs west (the panel follows the leaf)
                    drin = [t for t in tueren if abs(t["y"] - c) < 1e-6 and a < t["x"] < e]
                    rueck = any(t["panel_west"] for t in drin)
                    assert all(t["panel_west"] == rueck for t in drin), f"doors of both hands in one wall {g} {c}"
                    p0, p1 = ((e, c), (a, c)) if rueck else ((a, c), (e, c))
                    name = f"{art} {g} y {c:g} x {a:.2f}–{e:.2f}"
                else:
                    p0, p1, drin = (c, a), (c, e), []
                    name = f"{art} {g} x {c:g} y {a:.2f}–{e:.2f}"
                w = b.wand(key, name, g, p0, p1, z, h, typ, aussen=False)
                waende.append((w, drin))
                fp = (a, e, c - d / 2, c + d / 2, "TB") if r == "h" else (c - d / 2, c + d / 2, a, e, "TB")
                neu.append(fp)
                hindernisse.append(fp)
    return waende, neu


def vorwaende(b, i: int, rr) -> None:
    """Installation walls in the WCs: on both sides of the partition between WC Damen and WC Herren,
    from the shaft to the north outer wall, and on the west wall of the WC barrierefrei."""
    g = KEYS[i]
    t, hv = VORWAND
    z, h = R.roh(i), FFB[g] + hv - R.roh(i)
    x0, x1, y0, y1 = R.SCHACHT
    n = B - R.kante(i)
    schacht_n = y1 + S.WAND_SCHACHT
    for k, r in enumerate(rr):
        name = r["name"]
        if name == "WC Damen":
            linie = ((r["x1"] - TW100 / 2, schacht_n), (r["x1"] - TW100 / 2, n))
        elif name == "WC Herren":
            linie = ((r["x0"] + TW100 / 2, n), (r["x0"] + TW100 / 2, schacht_n))
        elif name == "WC barrierefrei":
            c = S.STUETZE_INNEN[0] / 2
            linie = ((r["x0"] + TW100 / 2, r["y1"] - TW100 / 2), (r["x0"] + TW100 / 2, r["y0"] + c))
        else:
            continue
        b.wand("TB-VW", f"Installationsvorwand {raum_nummer(i, k)}", g, *linie, z, h, "VW200", seite=1,
               aussen=False, raum=raum(b, i, k))


# --- doors --------------------------------------------------------------------------------------------
def tuerliste(i: int, rr) -> list[dict]:
    out = []
    for k, r in enumerate(rr):
        for j, (x, y, d, t) in enumerate(S.tueren(i, [r])):
            if t == "AT":
                continue  # outer doors: module fassade
            mitte = (r["x0"] + r["x1"]) / 2
            out.append(dict(x=x, y=y, d=d, t=t, k=k, j=j, panel_west=(t == "T3" and x > mitte)))
    return out


def tueren(b, i: int, rr, waende) -> None:
    g = KEYS[i]
    for t in tuerliste(i, rr):
        k, typ = t["k"], t["t"]
        nr = raum_nummer(i, k)
        name = f"Tür {typ} {nr}" + (f" {t['j'] + 1}" if len(S.tueren(i, [rr[k]])) > 1 else "")
        eig = dict(typ=typ, raum=raum(b, i, k), brand=BRAND.get(typ))
        if typ in ("T30", "ST"):  # into the shell's opening (rohbau)
            if typ == "T30":
                loch = b.loch(f"Tür T30 Treppenhaus {1 if t['x'] < L / 2 else 2} {g}")
            else:
                loch = b.loch(f"Tür ST {t['x']:g}/{t['y']:g} UG")
            # the walls of the shell run east (+x): left is north
            b.tuer_einsetzen(TUER_KEY[typ], loch, FFB[g], name, aufschlag=t["d"], **eig)
            continue
        breite, hoehe = S.TUER_MASSE[typ]
        seitenteil = SEITENTEIL if typ == "T3" else 0.0
        w = next(w for w, drin in waende if t in drin)
        richtung = 1 if w.b[0] > w.a[0] else -1
        u = (t["x"] - breite / 2 - w.a[0]) if richtung > 0 else (w.a[0] - t["x"] - breite / 2)
        assert -1e-6 <= u and u + breite + seitenteil <= w.laenge + 1e-6, f"door {name} does not fit its wall"
        b.tuer(TUER_KEY[typ], w, u, FFB[g], breite, hoehe, name, aufschlag=t["d"] * richtung,
               seitenteil=seitenteil, **eig)


# --- plaster and paint per room side -------------------------------------------------------------------
PRIO = {"AW": 3, "IW": 2, "TB": 1, "STZ": 0}
MASSIV = ("AW", "IW")


def _seite(r: dict, s: str, grundriss) -> list[list]:
    """What stands on side s of room r (on its axis line): [[a, b, kind, face]] along the line
    (x for S/N, y for W/O), kind "-" where nothing stands; face = distance of the wall face from the axis."""
    if s in "SN":
        c, lo, hi = (r["y0"] if s == "S" else r["y1"]), r["x0"], r["x1"]
        auf = [(x0, x1, (y1 - c) if s == "S" else (c - y0), k) for x0, x1, y0, y1, k in grundriss if y0 < c < y1]
    else:
        c, lo, hi = (r["x0"] if s == "W" else r["x1"]), r["y0"], r["y1"]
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
    """(dominant kind, its face) of a side, and the segments with short pieces taken into the dominant
    kind (wall ends, columns); dominant None when less than 0,35 m of wall stands there."""
    laenge = {}
    for a, e, k, f in seg:
        if k in ("AW", "IW", "TB"):
            laenge[k] = laenge.get(k, 0.0) + e - a
    if sum(laenge.values()) < 0.35:
        return None, 0.0, seg
    dom = max(laenge, key=lambda k: (laenge[k], PRIO[k]))
    face = max((e - a, f) for a, e, k, f in seg if k == dom)[1]
    out = []
    for a, e, k, f in seg:
        if (k != "-" and e - a < 0.35) or k == "STZ" or (k == "-" and e - a < 0.05):
            k = dom
        if out and out[-1][2] == k:
            out[-1][1] = e
        else:
            out.append([a, e, k, f])
    return dom, face, out


def oberflaechen(b, i: int, rr, grundriss) -> None:
    """Plaster (on masonry and concrete) and paint per room side; paint on painted slabs."""
    g = KEYS[i]
    hoehe = raumhoehe(i)
    for k, r in enumerate(rr):
        if r["belag"] == "-":                  # the lift shaft
            continue
        sp = raum(b, i, k)
        info = {s: _auswerten(_seite(r, s, grundriss)) for s in "SONW"}
        face = {s: (info[s][1] if info[s][0] else 0.0) for s in "SONW"}
        putz = {s: info[s][0] in MASSIV for s in "SONW"}
        ein = {s: face[s] + (PUTZ if putz[s] else 0.0) for s in "SONW"}
        streichen = r["belag"] != "FLI"        # WCs: tiled to the ceiling by belaege (coordinator, W2)
        for s in "SONW":
            dom, _, seg = info[s]
            if dom is None:
                continue
            aussen = dom == "AW"
            if putz[s]:
                inset = {q: face[q] + (PUTZ if putz[q] and s in "SN" else 0.0) for q in "SONW"}
                _belag(b, ("PU-A" if aussen else "PU-I"), f"Innenputz {sp.Name} {s}", r, s, face[s], inset, seg,
                       lambda kind: kind not in MASSIV, R.roh(i), R.uk(i) - R.roh(i), PUTZ, 0.0, sp)
            if streichen:
                _belag(b, ("MAL-A" if aussen else "MAL-I"), f"Anstrich {sp.Name} {s}", r, s, ein[s], ein, seg,
                       lambda kind: kind == "-", FFB[g], anstrich_hoehe(i, r, hoehe), FARBE,
                       PUTZ if putz[s] else 0.0, sp)
        if r["decke"] in ("ROH", "AKS"):
            _deckenanstrich(b, i, r, sp, ein, hoehe)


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


def _deckenanstrich(b, i: int, r, sp, ein, hoehe) -> None:
    g = KEYS[i]
    x0, x1, y0, y1 = r["x0"] + ein["W"], r["x1"] - ein["O"], r["y0"] + ein["S"], r["y1"] - ein["N"]
    loecher = []
    if r["name"].startswith("Treppenhaus"):
        treppe = "Treppe 1" if r["x0"] < L / 2 else "Treppe 2"
        if i + 1 < len(KEYS):
            y1 = R.Y_LAUF                       # the slab above has the stair hole over the whole room width
        elif treppe == "Treppe 1":
            lx0, lx1, ly0, ly1 = R.DACHLUKE     # roof slab: the roof exit
            loecher = [[(lx0, ly0), (lx1, ly0), (lx1, ly1), (lx0, ly1)]]
    umriss = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    z = FFB[g] + hoehe - FARBE
    b.schicht("MAL-D", f"Deckenanstrich {sp.Name}", g, umriss, z, FARBE, loecher=loecher, raum=sp)


# --- stairs: railings and handrails --------------------------------------------------------------------
def gelaender(b) -> None:
    breite, gg = S.TREPPE_LAUFBREITE, S.TREPPE_AUFTRITT
    for i, g in enumerate(KEYS):
        n = S.TREPPE_STEIGUNGEN[g]
        rr = S.raeume(i)
        for name, (x0, x_ost) in R.TREPPEN.items():
            k = next(k for k, r in enumerate(rr) if r["name"] == f"Treppenhaus {name[-1]}")
            sp = raum(b, i, k)
            xe1, xe2 = x_ost - breite + 0.04, x0 + breite - 0.04      # posts 4 cm inside the eye edges
            if not n:   # top storey: guard along the hole edge over flight 1 of the storey below
                if i and S.TREPPE_STEIGUNGEN[KEYS[i - 1]]:
                    y = R.Y_LAUF - 0.03
                    b.gelaender("GEL", f"Geländer {name} {g} Treppenauge", g,
                                [(xe2, y, FFB[g]), (x_ost - 0.03, y, FFB[g])], hoehe=GEL_H, raum=sp)
                continue
            hoch = FFB[KEYS[i + 1]] - FFB[g]
            h, m = hoch / n, n // 2
            z_pod = FFB[g] + m * h
            y_top = R.Y_LAUF + (m - 1) * gg
            y_end = y_top - (n - m - 1) * gg
            b.gelaender("GEL", f"Geländer {name} {g}", g,
                        [(xe1, R.Y_LAUF, FFB[g] + h), (xe1, y_top, z_pod), (xe2, y_top, z_pod + h),
                         (xe2, y_end, FFB[g] + hoch)], hoehe=GEL_H, raum=sp)
            xh1, xh2 = x_ost - HL_ABSTAND, x0 + HL_ABSTAND
            b.gelaender("HL", f"Handlauf {name} {g} Lauf 1", g,
                        [(xh1, R.Y_LAUF, FFB[g] + h), (xh1, y_top, z_pod)], hoehe=HL_H, art="HANDRAIL", raum=sp)
            b.gelaender("HL", f"Handlauf {name} {g} Lauf 2", g,
                        [(xh2, y_top, z_pod + h), (xh2, y_end, FFB[g] + hoch)], hoehe=HL_H, art="HANDRAIL",
                        raum=sp)


# --- built-in furniture --------------------------------------------------------------------------------
EINBAU = {"Küchenzeile": ("EB-KUE", "kueche", "W"), "Wandschrank": ("EB-WS", "schrank", "W"),
          "Empfangstresen": ("EB-TRE", "tresen", "N"), "Garderobe": ("EB-GAR", "garderobe", "O")}


def einbauten(b, i: int, rr) -> None:
    g = KEYS[i]
    for name, x0, x1, y0, y1 in S.einbauten(i):
        if name not in EINBAU:
            continue                            # the Sauberlaufmatte: belaege
        key, art, wand = EINBAU[name]
        if name == "Wandschrank":               # ANNAHME: against the plastered face of the stair wall (see top)
            x0, x1 = 13.8 + R.K + PUTZ, 13.8 + R.K + PUTZ + (x1 - x0)
        xm, ym = (x0 + x1) / 2, (y0 + y1) / 2
        k = next(k for k, r in enumerate(rr) if r["x0"] < xm < r["x1"] and r["y0"] < ym < r["y1"])
        el = b.moebel(key, f"{name} {raum_nummer(i, k)}", g, x0, x1, y0, y1, art, wand=wand, raum=raum(b, i, k))
        b.menge(el, PSET_MENGEN, Length=max(x1 - x0, y1 - y0))


# --- the module ----------------------------------------------------------------------------------------
def bauen(b) -> None:
    b.wandtypen = {**b.wandtypen, **WANDTYPEN}
    for i in range(len(KEYS)):
        rr = S.raeume(i)
        for k in range(len(rr)):
            raum(b, i, k)
    for i in range(len(KEYS)):
        rr = S.raeume(i)
        grundriss = _rohbau_grundriss(i)
        waende = []
        if i > 0:
            waende, neu = trockenbau(b, i, rr, tuerliste(i, rr))
            grundriss += neu
            vorwaende(b, i, rr)
        tueren(b, i, rr, waende)
        oberflaechen(b, i, rr, grundriss)
        einbauten(b, i, rr)
    gelaender(b)
