"""Ziegelhof, part D (round 4): floors, wall tiles and ceilings of the fit-out.

Per room of ``spezifikation.raeume``: floating screed, the floor covering of its ``belag``
(linoleum, carpet, floor tiles, Betonwerkstein, floor coating in the basement), skirting,
wall tiles in the tiled rooms (WCs), the suspended ceiling of its ``decke`` (mineral fibre,
plasterboard) and the acoustic panels of the offices; the entrance mat in the hall; the
Betonwerkstein covering of the flights and intermediate landings of both stairs.
Not here: walls, plaster, paint, doors, railings (module ``ausbau``), services (``tga``).

Every element lies on the clear outline of its room: the room's axis rectangle, inset on
each side by what stands there (outer wall, concrete core, corridor wall, partition,
the WC shaft) plus the inner plaster; nothing on a side that is open to the next room.
Every number comes from ``spezifikation``; sizes it does not give are marked ANNAHME.
"""

from __future__ import annotations

import math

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

# Bauteilschlüssel → (IFC class, predefined type, description, material, DIN 276 cost group).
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
FFB = {k: z for k, _, z in S.GESCHOSSE}
L, B, AY = S.L, S.B, S.AY

# --- assumptions (ANNAHME): sizes the specification does not give -------------------------------
PUTZ = 0.015                     # ANNAHME: inner plaster on masonry and concrete (part A), 15 mm
BELAG_DICKE = {"LIN": 0.005, "TEP": 0.008, "FLI": 0.015, "BWS": 0.03, "BES": 0.002}   # ANNAHME, incl. bed
BELAG_KEY = {"LIN": "BL-LIN", "TEP": "BL-TEP", "FLI": "FL-B", "BWS": "BWS", "BES": "BES"}
NAME = {"LIN": "Linoleum", "TEP": "Teppich", "FLI": "Bodenfliesen", "BWS": "Betonwerkstein", "BES": "Beschichtung"}
# ANNAHME: skirting only on linoleum, carpet and Betonwerkstein; tiled rooms are tiled from the floor
# (coordinator: wall tiles in FLI rooms), the coated basement floors get none
SOCKEL = {"LIN": ("SO-BL", 0.06, 0.015), "TEP": ("SO-BL", 0.06, 0.015), "BWS": ("SO-BWS", 0.08, 0.015)}
# ANNAHME: underside of the suspended ceilings above the FFB (EG: 3,37 m raw clear height, above: 2,97 m;
# the 3. OG has only 2,82 m below the roof slab). Services lie above.
UK_UNTERDECKE = {"EG": 3.00, "1OG": 2.50, "2OG": 2.50, "3OG": 2.50}
DECKE_KEY = {"MF": ("UD-MF", 0.02), "GK": ("UD-GK", 0.0125)}   # ANNAHME: board thickness
FLIESE_WAND = 0.008              # ANNAHME: wall tile with adhesive
SEGEL = 0.04                     # acoustic panel thickness (detail.segel default), hangers 0,30 m
SEGEL_ABHANG = 0.30
STUFE_MIN = 0.10                 # ANNAHME: wall ends shorter than this get no tiles / skirting of their own
STEIN = 0.03                     # Betonwerkstein on stairs: as the raw stair lies below (detail.treppe)


def _kg(g: int, kg_og: str) -> str | None:
    """Cost group of a floor element: on the ground slab (UG) 324, else the catalogue's."""
    return "324" if g == 0 else kg_og


def uk_rohdecke(g: int) -> float:
    """Underside of the slab above storey g (roof slab over the 3. OG)."""
    oben = FFB[KEYS[g + 1]] - S.AUFBAU if g + 1 < len(KEYS) else S.OK_DACH_FERTIG - S.DACHAUFBAU
    return oben - S.DECKE


# --- the clear outline of a room ------------------------------------------------------------------
def _linien(g: int) -> list[tuple]:
    """Wall lines of storey g, first match wins: (axis of the line, its coordinate, t0, t1, inset of
    the clear face from the line, source). Axis "y": a line y = c running in x from t0 to t1."""
    aussen = (S.KELLERWAND if g == 0 else S.AW_INNEN) + PUTZ
    kern = S.WAND_KERN / 2 + PUTZ
    out = [("y", 0.0, 0.0, L, aussen, "aussen"), ("y", B, 0.0, L, aussen, "aussen"),
           ("x", 0.0, 0.0, B, aussen, "aussen"), ("x", L, 0.0, B, aussen, "aussen")]
    if g > 0:   # WC shaft walls (rohbau.schacht) on both sides of the partition x = 18,90, plastered
        x0, x1, y0, y1 = S.SCHACHT_WC
        d = S.WAND_SCHACHT
        # from the WC side of the partition Vorraum / WC (y = 10,10) to the plaster on the shaft's north face
        out.append(("x", (x0 + x1) / 2, round(y0 - d - S.WAND_TROCKENBAU["TW100"] / 2, 4), y1 + d + PUTZ,
                    (x1 - x0) / 2 + d + PUTZ, "schacht"))
    for xa, ya, xb, yb in S.STB_WAENDE[2:]:
        if xa == xb:
            out.append(("x", xa, min(ya, yb), max(ya, yb), kern, "kern"))
        else:
            out.append(("y", ya, min(xa, xb), max(xa, xb), kern, "kern"))
    if g == 0:   # masonry 17,5 cm everywhere inside the basement
        out += [("y", AY["B"], 0.0, L, S.WAND_MAUERWERK_KELLER / 2 + PUTZ, "mauerwerk"),
                ("y", AY["C"], 0.0, L, S.WAND_MAUERWERK_KELLER / 2 + PUTZ, "mauerwerk")]
    else:        # corridor walls TW150 (part A)
        out += [("y", AY["B"], 0.0, L, S.WAND_TROCKENBAU["TW150"] / 2, "flur"),
                ("y", AY["C"], 0.0, L, S.WAND_TROCKENBAU["TW150"] / 2, "flur")]
    return out


def _standard(g: int) -> tuple:
    """Any other room boundary: masonry in the basement, a TW100 partition above (part A)."""
    return (S.WAND_MAUERWERK_KELLER / 2 + PUTZ, "mauerwerk") if g == 0 else (S.WAND_TROCKENBAU["TW100"] / 2, "trenn")


def _seitenlinie(r: dict, s: str) -> tuple:
    return {"S": ("y", r["y0"], r["x0"], r["x1"]), "N": ("y", r["y1"], r["x0"], r["x1"]),
            "W": ("x", r["x0"], r["y0"], r["y1"]), "O": ("x", r["x1"], r["y0"], r["y1"])}[s]


def _offen(r: dict, s: str, rr) -> list[tuple]:
    """Spans of side s with no wall: the room is open there, or a neighbour is open towards it."""
    ax, c, a, e = _seitenlinie(r, s)
    if s in r["offen"]:
        return [(a, e)]
    out = []
    for n in rr:
        for s2 in n["offen"]:
            ax2, c2, a2, e2 = _seitenlinie(n, s2)
            if ax2 == ax and abs(c2 - c) < 1e-6 and min(e, e2) - max(a, a2) > 1e-6:
                out.append((max(a, a2), min(e, e2)))
    return out


def _abschnitte(g: int, r: dict, s: str, rr) -> list[tuple]:
    """Side s split where what stands on it changes: [(t0, t1, inset, source)], t increasing."""
    ax, c, a, e = _seitenlinie(r, s)
    linien = [li for li in _linien(g) if li[0] == ax and abs(li[1] - c) < 1e-6]
    offen = _offen(r, s, rr)
    tt = sorted({a, e} | {t for li in linien for t in li[2:4] if a < t < e} | {t for o in offen for t in o if a < t < e})
    out = []
    for t0, t1 in zip(tt, tt[1:]):
        if t1 - t0 < 1e-6:
            continue
        tm = (t0 + t1) / 2
        if any(o0 < tm < o1 for o0, o1 in offen):
            ein, q = 0.0, "offen"
        else:
            li = next((li for li in linien if li[2] < tm < li[3]), None)
            ein, q = (li[4], li[5]) if li else _standard(g)
        if out and abs(out[-1][2] - ein) < 1e-9 and out[-1][3] == q:
            out[-1] = (out[-1][0], t1, ein, q)
        else:
            out.append((t0, t1, ein, q))
    return out


def umriss(g: int, r: dict, rr) -> tuple[list, list]:
    """The clear outline of room r (counter-clockwise) and its edges
    [(p0, p1, inset, source, side, line coordinate)]; a wall end between two insets is source "stufe"."""
    def lage(s, e):
        return {"S": ("y", r["y0"] + e), "N": ("y", r["y1"] - e), "W": ("x", r["x0"] + e), "O": ("x", r["x1"] - e)}[s]

    def punkt(s, e, t):
        ax, v = lage(s, e)
        return (t, v) if ax == "y" else (v, t)

    folge = []
    for s in "SONW":
        ab = _abschnitte(g, r, s, rr)
        if s in "NW":   # walked against t
            ab = [(t1, t0, e, q) for t0, t1, e, q in reversed(ab)]
        folge.append((s, ab))
    ecken = []   # (vertex, attributes of the edge that starts there)
    for k, (s, ab) in enumerate(folge):
        sp, abp = folge[k - 1]
        a1, v1 = lage(sp, abp[-1][2])
        _, v2 = lage(s, ab[0][2])
        ecke = (v2, v1) if a1 == "y" else (v1, v2)
        c = _seitenlinie(r, s)[1]
        ecken.append((ecke, (ab[0][2], ab[0][3], s, c)))
        for j in range(len(ab) - 1):
            t = ab[j][1]
            ecken.append((punkt(s, ab[j][2], t), (None, "stufe", s, None)))
            ecken.append((punkt(s, ab[j + 1][2], t), (ab[j + 1][2], ab[j + 1][3], s, c)))
    pts, kanten = [], []
    for i, (p, attr) in enumerate(ecken):
        q = ecken[(i + 1) % len(ecken)][0]
        p, q = tuple(round(v, 4) for v in p), tuple(round(v, 4) for v in q)
        if math.dist(p, q) < 1e-4:
            continue
        pts.append(p)
        kanten.append((p, q, *attr))
    return pts, kanten


def _stuetzen_loecher(pts) -> list:
    """Inner columns standing free inside an outline (the hall): holes, plastered."""
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    h = S.STUETZE_INNEN[0] / 2 + PUTZ
    return [[(x - h, y - h), (x + h, y - h), (x + h, y + h), (x - h, y + h)]
            for x, y in S.STUETZEN if y not in (AY["A"], AY["D"])
            and min(xs) + 0.05 < x - h and x + h < max(xs) - 0.05 and min(ys) + 0.05 < y - h and y + h < max(ys) - 0.05]


def _treppenraum(r: dict) -> bool:
    return r["name"].startswith("Treppenhaus")


def _rechnerisch(g: int, r: dict) -> dict:
    """The room as its floor is built: a stair room only up to the first riser (the floor landing;
    north of it is the stair hole, in the UG the space under the flights: ANNAHME no covering)."""
    if _treppenraum(r):
        return dict(r, y1=R.Y_LAUF, offen=r["offen"] + "N")
    return r


# --- skirting -------------------------------------------------------------------------------------
def _tuerluecken(b, g: int, rr, p0, p1, ein: float, c: float | None, seite: str) -> list[tuple]:
    """Door openings on an edge (u0, u1 along it): the doors of the specification on that line
    and every recorded opening reaching down to the floor (doors of part A, the entrance)."""
    lang = math.dist(p0, p1)
    d = ((p1[0] - p0[0]) / lang, (p1[1] - p0[1]) / lang)
    out = []
    if c is not None:
        for x, y, _, t in S.tueren(g, rr):
            senkrecht = x in (0.0, L) and seite in "WO"
            auf = abs((x if senkrecht else y) - c) < 1e-6 and (senkrecht or seite in "SN")
            if not auf:
                continue
            u = (x - p0[0]) * d[0] + (y - p0[1]) * d[1]
            w = S.TUER_MASSE[t][0] / 2
            out.append((u - w, u + w))
    for u0, u1, z0, _, _ in b._loecher_an(p0, p1, ein or 0.0, False):
        if z0 <= FFB[KEYS[g]] + 0.01:
            out.append((u0, u1))
    return out


def sockel(b, g: int, rr, r: dict, space, kanten, schluessel: str, hoehe: float, dicke: float, name: str, kg):
    """Skirting along every walled edge of a room as ONE element, interrupted at doors."""
    z = FFB[KEYS[g]]
    items, laenge = [], 0.0
    for p0, p1, ein, quelle, seite, c in kanten:
        lang = math.dist(p0, p1)
        if quelle == "offen" or lang < STUFE_MIN:
            continue
        d = ((p1[0] - p0[0]) / lang, (p1[1] - p0[1]) / lang)
        n = (-d[1], d[0])
        luecken = [(u0, u1, 0.0, hoehe) for u0, u1 in _tuerluecken(b, g, rr, p0, p1, ein, c, seite)]
        for u0, u1, _, _ in b._stuecke(lang, hoehe, luecken):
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


# --- per room -------------------------------------------------------------------------------------
def boden(b, g: int, i: int, rr) -> None:
    """Screed, covering, skirting, wall tiles and ceiling of room i on storey g."""
    r = rr[i]
    if r["belag"] == "-":
        return
    key = KEYS[g]
    z = FFB[key]
    space = raum(b, g, i)
    nr = raum_nummer(g, i)
    rb = _rechnerisch(g, r)
    pts, kanten = umriss(g, rb, rr)
    loecher = _stuetzen_loecher(pts)
    belag = r["belag"]
    d = BELAG_DICKE[belag]
    b.schicht("EST", f"Estrich {nr} {r['name']}", key, pts, z - S.AUFBAU, S.AUFBAU - d, loecher=loecher, raum=space,
              kg=_kg(g, "353"))
    matte = []
    if r["name"] == "Eingangshalle":
        _, x0, x1, y0, y1 = next(e for e in S.einbauten(g) if e[0] == "Sauberlaufmatte")
        matte = [[(x0, y0), (x1, y0), (x1, y1), (x0, y1)]]
        b.schicht("SLM", f"Sauberlaufmatte {nr}", key, matte[0], z - d, d, raum=space, kg=_kg(g, "353"))
    b.schicht(BELAG_KEY[belag], f"{NAME[belag]} {nr} {r['name']}", key, pts, z - d, d, loecher=loecher + matte,
              raum=space, kg=_kg(g, "353" if belag == "BES" else None))
    if belag in SOCKEL:
        s_key, s_h, s_d = SOCKEL[belag]
        sk = kanten
        if _treppenraum(r):   # end the skirting at the first riser covering (2 cm in front of it)
            _, sk = umriss(g, dict(rb, y1=R.Y_LAUF - 0.02), rr)
        sockel(b, g, rr, r, space, sk, s_key, s_h, s_d, f"Sockel {nr} {r['name']}", _kg(g, "353"))
    if belag == "FLI":
        for k, (p0, p1, ein, quelle, seite, _) in enumerate(kanten):
            if quelle == "offen" or math.dist(p0, p1) < STUFE_MIN:
                continue
            b.bekleidung("FL-W", f"Wandfliesen {nr} {seite}{k + 1}", key, p0, p1, z, UK_UNTERDECKE[key], FLIESE_WAND,
                         abstand=ein or 0.0, raum=space, Seite_Raum=seite,
                         kg="336" if quelle == "aussen" else None)   # inner face of an outer wall: 336
    if r["decke"] in DECKE_KEY:
        u_key, u_d = DECKE_KEY[r["decke"]]
        b.schicht(u_key, f"Unterdecke {nr} {r['name']}", key, pts, z + UK_UNTERDECKE[key], u_d, loecher=loecher,
                  raum=space)
    if r["decke"] == "AKS":
        for k, (x0, x1, y0, y1) in enumerate(S.segel([r])):
            b.segel("AKS", f"Akustiksegel {nr} {k + 1}", key, x0, x1, y0, y1, uk_rohdecke(g) - SEGEL_ABHANG - SEGEL,
                    dicke=SEGEL, raum=space)


# --- stairs ---------------------------------------------------------------------------------------
def treppenbelag(b, g: int) -> None:
    """Betonwerkstein on both flights and the intermediate landing of the stairs from storey g up,
    on the raw stair of ``rohbau.treppen`` (which lies STEIN below the finished surfaces)."""
    key = KEYS[g]
    n = S.TREPPE_STEIGUNGEN[key]
    if not n:
        return
    rr = S.raeume(g)
    h, gg, breite = (FFB[KEYS[g + 1]] - FFB[key]) / n, S.TREPPE_AUFTRITT, S.TREPPE_LAUFBREITE
    m = n // 2
    lauf = (m - 1) * gg
    z_podest = FFB[key] + m * h
    nord = B - R.kante(g) - PUTZ
    for name, (x0, x1) in R.TREPPEN.items():
        nummer = name.replace("Treppe", "Treppenhaus")
        i = next(k for k, r in enumerate(rr) if r["name"] == nummer)
        space = raum(b, g, i)
        x_ost = x1
        wand_ost = (L - R.kante(g)) if name == "Treppe 2" else x1
        rechts = min(x_ost, wand_ost - PUTZ)            # flight 1 runs north along the east wall
        links = x0 + PUTZ                               # flight 2 runs south along the west wall
        for k, (x, y, z, winkel, w, stufen) in enumerate(
                ((rechts, R.Y_LAUF, FFB[key], 90, breite - (x_ost - rechts), m),
                 (links, R.Y_LAUF + lauf, z_podest, 270, breite - PUTZ, n - m))):
            items = []
            for s in range(stufen):
                items.append(b.quader(s * gg - 0.02, 0.0, s * h, 0.02, w, h - STEIN))          # riser
                if s < stufen - 1:
                    items.append(b.quader(s * gg, 0.0, (s + 1) * h - STEIN, gg, w, STEIN))    # tread
            el = b.element("BWS-L", f"Stufenbelag {name} {key} Lauf {k + 1}", key, matrix(x, y, z, winkel),
                           b._items(items), raum=space, Stufen=stufen - 1, Setzstufen=stufen)
            b.menge(el, "Qto_CoveringBaseQuantities", NetArea=w * ((stufen - 1) * gg + stufen * (h - STEIN)))
            b.menge(el, PSET_MENGEN, Length=w * (stufen - 1))
        b.schicht("BWS-P", f"Podestbelag {name} {key}", key,
                  [(links, R.Y_LAUF + lauf), (wand_ost - PUTZ, R.Y_LAUF + lauf), (wand_ost - PUTZ, nord), (links, nord)],
                  z_podest - STEIN, STEIN, raum=space)


def bauen(b) -> None:
    for g in range(len(KEYS)):
        rr = S.raeume(g)
        for i in range(len(rr)):
            raum(b, g, i)
            boden(b, g, i, rr)
        treppenbelag(b, g)
