"""Kastanienhof, part C: the envelope.

The curtain wall outside (64 elements per storey) and to the courtyard (24 per storey), each
2,70 m wide and a storey high, with the precast band panel in front of the regular elements
(FA, FS); the entrance (two FE with a double door), the exits and the door to the courtyard
(FT); the Raffstores on the outer façades (``SONNENSCHUTZ_HOF`` off); sealing and perimeter
insulation of the basement walls and the sealing on the ground slab; the flat roof build-up
with its upstands, roof drains, the parapet cover, the roof exit above stair 1 and the smoke
vents above both stairs (``GRUENDACH_DACH`` off); the courtyard on its lower slab: sealing,
root barrier, insulation, drainage layer, substrate, planting, the paving strip along the
façades and the courtyard drains.
Not here: columns, slabs, the precast parapet (module ``fertigteile``), basement walls,
courtyard slab (module ``rohbau``).

Every number comes from ``spezifikation``; sizes it does not give are marked ANNAHME.
"""

from __future__ import annotations

import math

from ...detail import PSET_MENGEN
from ...modell import matrix
from .. import rahmen
from . import spezifikation as S

FARBEN = {
    "Fassade Stahl": (0.20, 0.22, 0.25), "Glas": (0.55, 0.72, 0.86), "Beton Band": (0.74, 0.72, 0.68),
    "Sonnenschutz": (0.52, 0.54, 0.56), "Dach": (0.30, 0.31, 0.33), "Daemmung": (0.93, 0.84, 0.45),
    "Abdichtung": (0.16, 0.16, 0.18), "Substrat": (0.42, 0.32, 0.22), "Pflanzen": (0.36, 0.58, 0.30),
    "Pflaster": (0.78, 0.77, 0.74), "Blech": (0.76, 0.77, 0.78),
}

# Bauteilschlüssel → (IFC class, predefined type, description, colour, DIN 276 cost group)
BAUTEILE = {
    # curtain wall: elements and their parts
    "FA": ("IfcCurtainWall", "USERDEFINED", S.ELEMENTE["FA"][0], "Fassade Stahl", "337"),
    "FA-S": ("IfcCurtainWall", "USERDEFINED", S.ELEMENTE["FS"][0], "Fassade Stahl", "337"),
    "FA-H": ("IfcCurtainWall", "USERDEFINED", S.ELEMENTE["FH"][0], "Fassade Stahl", "337"),
    "FE": ("IfcCurtainWall", "USERDEFINED", S.ELEMENTE["FE"][0], "Fassade Stahl", "337"),
    "FT-T": ("IfcCurtainWall", "USERDEFINED", S.ELEMENTE["FT"][0], "Fassade Stahl", "337"),
    "FA-P": ("IfcMember", "MULLION", "Pfosten Stahl 50/100 im Fassadenelement", "Fassade Stahl", "337"),
    "FA-R": ("IfcMember", "TRANSOM", "Riegel Stahl 50/100 im Fassadenelement", "Fassade Stahl", "337"),
    "FA-G": ("IfcPlate", "CURTAIN_PANEL", "Isolierverglasung dreifach", "Glas", "337"),
    "FA-GS": ("IfcPlate", "CURTAIN_PANEL", "Isolierverglasung dreifach, satiniert (WC)", "Glas", "337"),
    "FA-PA": ("IfcPlate", "CURTAIN_PANEL", "geschlossenes Paneel, gedämmt, hinter dem Brüstungsband",
              "Fassade Stahl", "337"),
    "FA-F": ("IfcWindow", "WINDOW", "Drehkippflügel im Fassadenelement", "Glas", "337"),
    "FE-T": ("IfcDoor", "DOOR", "Türflügel im Eingangselement (mit dem Nachbarelement zweiflüglig)",
             "Fassade Stahl", "337"),
    "FT-TF": ("IfcDoor", "DOOR", "Türflügel im Türelement", "Fassade Stahl", "337"),
    "BAND": ("IfcCovering", "CLADDING", "Brüstungsband Betonfertigteil, d=20 cm", "Beton Band", "335"),
    "SOS": ("IfcShadingDevice", "JALOUSIE", "Raffstore mit Blende und Führungsschienen", "Sonnenschutz", "338"),
    # basement
    "ABD-KW": ("IfcCovering", "MEMBRANE", "Abdichtung Kelleraußenwand (Bitumen-Dickbeschichtung)", "Abdichtung",
               "335"),
    "ABD-PD": ("IfcCovering", "INSULATION", "Perimeterdämmung XPS Kelleraußenwand", "Daemmung", "335"),
    "ABD-BP": ("IfcCovering", "MEMBRANE", "Abdichtung auf der Bodenplatte", "Abdichtung", "325"),
    # flat roof
    "DACH-DS": ("IfcCovering", "ROOFING", "Flachdach Dampfsperre", "Dach", "363"),
    "DACH-DAE": ("IfcCovering", "INSULATION", "Flachdach Gefälledämmung", "Daemmung", "363"),
    "DACH-ABD": ("IfcCovering", "ROOFING", "Flachdach Abdichtung zweilagig", "Dach", "363"),
    "DACH-GR": ("IfcCovering", "ROOFING", "Extensive Dachbegrünung", "Pflanzen", "363"),
    "DACH-AK": ("IfcCovering", "ROOFING", "Attika-Aufkantung: Dämmung und Abdichtung", "Dach", "363"),
    "DACH-AB": ("IfcWasteTerminal", "ROOFDRAIN", "Dachablauf DN 100 mit Aufsatzstück", "Blech", "363"),
    "DACH-A": ("IfcDoor", "TRAPDOOR", "Dachausstieg 1,00 × 1,00 m mit Aufsetzkranz", "Blech", "362"),
    "RWA": ("IfcDoor", "TRAPDOOR", "Rauch- und Wärmeabzug im Treppenraum, Klappe 1,20 × 1,00 m mit Aufsetzkranz",
            "Blech", "362"),
    "KL-AT": ("IfcCovering", "USERDEFINED", "Attika-Abdeckung Aluminium", "Blech", "363"),
    # courtyard on the lower slab
    "HOF-ABD": ("IfcCovering", "MEMBRANE", "Abdichtung Hofdecke", "Abdichtung", "363"),
    "HOF-WS": ("IfcCovering", "MEMBRANE", "Wurzelschutzbahn", "Abdichtung", "363"),
    "HOF-DAE": ("IfcCovering", "INSULATION", "Wärmedämmung XPS (Umkehrdach)", "Daemmung", "363"),
    "HOF-DR": ("IfcCovering", "USERDEFINED", "Dränschicht mit Filtervlies", "Substrat", "363"),
    "HOF-SUB": ("IfcCovering", "USERDEFINED", "Substrat intensiv", "Substrat", "363"),
    "HOF-PFL": ("IfcCovering", "USERDEFINED", "Bepflanzung (Stauden, Gräser)", "Pflanzen", "363"),
    "HOF-BETT": ("IfcCovering", "USERDEFINED", "Splittbett Plattenstreifen", "Pflaster", "363"),
    "HOF-PL": ("IfcCovering", "FLOORING", "Betonplatten Plattenstreifen", "Pflaster", "363"),
    "HOF-AB": ("IfcWasteTerminal", "GULLYTRAP", "Hofablauf mit Rost 30 × 30 cm", "Blech", "363"),
}

GESCH = [k for k, _, _ in S.GESCHOSSE]                  # UG, EG, 1OG, 2OG
FFB = {k: z for k, _, z in S.GESCHOSSE}
NAMEN = {"S": "Süd", "N": "Nord", "W": "West", "O": "Ost"}

# Coordinator (W4): the 40 cm columns reach 0,20 m beyond the axis, so the curtain wall starts there; the whole
# façade package moves 5 cm outward against the gate 1 section (outer dimension + 2 × 5 cm).
VERSATZ = 0.05
GLAS = (S.FASSADE_GLAS[0] + VERSATZ, S.FASSADE_GLAS[1] + VERSATZ)     # 0,20 .. 0,30
BAND = (S.FASSADE_BAND[0] + VERSATZ, S.FASSADE_BAND[1] + VERSATZ)     # 0,30 .. 0,50
RAFF = (S.RAFFSTORE[0] + VERSATZ, S.RAFFSTORE[1] + VERSATZ)           # 0,50 .. 0,67
RAFF_H = S.RAFFSTORE[2]
UNTER = S.AUFBAU + S.DECKE + S.GLAS_UNTER_DECKE         # an element starts this far below its FFB (OG): 0,70

# ANNAHME: field heights and sash layout of the elements (all 2,70 m: two columns of 1,275 m between posts)
TUER_H = 2.40                                           # ANNAHME: door leaves in FE / FT 1,275 × 2,40 m, transom
#                                                         at 2,40 m; FE: two leaves side by side = main entrance
#                                                         2,55 m; FH: transom at the same height
BAND_EG_UNTEN = S.PERIMETER_OK                          # ANNAHME: the EG band starts on top of the perimeter insulation
# ANNAHME: two-leaf RS doors across the corridors (built by the fit-out, sized here): 2 × 1,135 m (the leaf of
# TUEREN["RS"]) × 2,135 m in a steel frame over the corridor's clear width
RS_ZWEIFLUEGLIG = (2 * S.TUEREN["RS"][2], 2.135)

# basement
KW_AUSSEN = S.KELLERWAND / 2                            # ANNAHME: basement wall centred on the axis, outer face 0,15
D_ABD_KW = 0.01                                         # ANNAHME: sealing 1 cm, the rest of PERIMETER insulation
BP_OK = FFB["UG"] - S.AUFBAU                            # top of the ground slab: -3,75
BP_UK = BP_OK - S.BODENPLATTE                           # underside: -4,05
D_ABD_BP = 0.005                                        # ANNAHME

# roof
ROH_DACH = S.OK_DACH_FERTIG - S.AUFBAU                   # top of the roof slab: 11,05
DACH_SCHICHTEN = (0.005, S.DACHAUFBAU - 0.005 - 0.015, 0.015)   # ANNAHME: vapour barrier, insulation, sealing
DACH_OK = ROH_DACH + S.DACHAUFBAU                        # 11,35
ATT_INNEN = S.ATTIKA_ZONE[0]                             # inner face of the precast parapet (fertigteile): 0,05 out
TROPF = 0.03                                            # ANNAHME: cover 3 cm over both faces, 3 cm thick
KRANZ = 0.30                                            # ANNAHME: curbs of roof exit and vents 30 cm above the roof
LUKE = (11.65, 12.65, 8.35, 9.35)                       # ANNAHME: roof exit above the floor landing of stair 1
RWA_1 = (11.55, 12.75, 12.30, 13.30)                    # ANNAHME: vent above the far landing of stair 1
RWA_2 = tuple(round(S.L - v, 2) for v in (RWA_1[1], RWA_1[0], RWA_1[3], RWA_1[2]))   # stair 2, turned by 180°
# ANNAHME: two roof drains per wing, on the wing's middle line
ABLAEUFE = [(10.80, 6.75), (32.40, 6.75), (10.80, 36.45), (32.40, 36.45),
            (6.75, 16.20), (6.75, 27.00), (36.45, 16.20), (36.45, 27.00)]
ABLAUF = 0.30

# courtyard: ANNAHME how the 0,55 m build-up splits (HOF_SCHICHTEN: 0,20 sealing + insulation, 0,10 drainage)
HOF_ROH = S.HOF_OK - S.HOF_AUFBAU                       # top of the courtyard slab: -0,60
HOF_RAND = GLAS[0]                                      # ANNAHME: build-up starts at the column faces / curtain wall
D_HOF_ABD, D_HOF_WS = 0.01, 0.005                       # sealing, root barrier
D_HOF_DAE = S.HOF_SCHICHTEN[0] - D_HOF_ABD - D_HOF_WS   # 0,185
D_PFL = 0.05                                            # planting
D_SUB = S.HOF_AUFBAU - S.HOF_SCHICHTEN[0] - S.HOF_SCHICHTEN[1] - D_PFL   # 0,20
D_PL = 0.08                                             # paving slabs; bedding below, insulation to 0,30
HOF_ABLAUF_S = S.L / 2 - S.MODUL                        # ANNAHME: one drain per side in the paving strip, at 18,90


def _seite(f) -> str:
    name = f[0]
    return ("Hof " + NAMEN[name[-1]]) if f[6] else NAMEN[name]


def _linie(f, o_in: float, o_out: float, s0: float, s1: float):
    """p0, p1 of a layer between the offsets o_in .. o_out outward from façade f's axis line, from s0 to s1 along
    it; the layer lies LEFT of p0 → p1 (as ``bekleidung`` and ``fassadenelement`` want it). At the corners the
    layers of two façades close without overlap: outside the S/N layers run on by o_out, the W/O layers by o_in;
    in the courtyard (inner corners) the S/N layers stop o_out short, the W/O layers o_in short."""
    _, a, v, lo, hi, sg, hof = f
    ext = o_out if a == "y" else o_in
    if hof:
        ext = -ext
    if abs(s0 - lo) < 1e-6:
        s0 -= ext
    if abs(s1 - hi) < 1e-6:
        s1 += ext
    c = v + sg * o_in
    if a == "y":
        pa, pb = (s0, c), (s1, c)
        return (pa, pb) if sg > 0 else (pb, pa)
    pa, pb = (c, s0), (c, s1)
    return (pa, pb) if sg < 0 else (pb, pa)


def _ort(p0, p1, z: float):
    """Placement on p0 → p1 at height z (local X along the line, local +Y to its left) and the line's length."""
    return (matrix(p0[0], p0[1], z, math.degrees(math.atan2(p1[1] - p0[1], p1[0] - p0[0]))),
            math.hypot(p1[0] - p0[0], p1[1] - p0[1]))


def _fassade_von(e):
    return next(f for f in S.FASSADEN if f[0] == e["seite"])


def _hoehen(gi: int):
    """(bottom, top) of the elements of storey gi: stacked; the EG ones stand on the floor, the top of each
    lies GLAS_UNTER_DECKE below the slab above."""
    oben = S.decke_uk(gi) - S.GLAS_UNTER_DECKE
    unten = FFB["EG"] if gi == 1 else S.decke_uk(gi - 1) - S.GLAS_UNTER_DECKE
    return round(unten, 3), round(oben, 3)


def _fassade(b) -> None:
    teile = {"pfosten": "FA-P", "riegel": "FA-R", "glas": "FA-G", "paneel": "FA-PA", "fluegel": "FA-F"}
    for gi in range(1, len(GESCH)):
        g = GESCH[gi]
        rr = S.raeume(gi)
        z0, z1 = _hoehen(gi)
        h = z1 - z0
        bruestung = FFB[g] + S.BRUESTUNG - z0              # closed panel behind the band: EG 0,90, OG 1,60
        for e in S.fenster(gi, rr):
            f, typ = _fassade_von(e), e["typ"]
            p0, p1 = _linie(f, *GLAS, e["s0"], e["s1"])
            seite = _seite(f)
            raum = rahmen.raum(b, S, gi, rr.index(e["r"]))
            schl = dict(teile)
            if typ in ("FA", "FS"):
                key = "FA" if typ == "FA" else "FA-S"
                if typ == "FS":
                    schl["glas"] = "FA-GS"
                felder = [("paneel", bruestung), (("glas", "fluegel"), h - bruestung)]
            elif typ == "FH":
                key, felder = "FA-H", [("glas", TUER_H), ("glas", h - TUER_H)]
            else:                                          # FE, FT: door leaf beside a fixed pane
                key = "FE" if typ == "FE" else "FT-T"
                schl["tuer"] = "FE-T" if typ == "FE" else "FT-TF"
                s_a = p0[0] if f[1] == "y" else p0[1]
                s_b = p1[0] if f[1] == "y" else p1[1]
                # FE: the two leaves meet in the middle of the entrance; FT: the leaf at the start of the line
                tuer_vorn = typ == "FT" or abs(s_a - S.L / 2) < abs(s_b - S.L / 2)
                felder = [(("tuer", "glas") if tuer_vorn else ("glas", "tuer"), TUER_H), ("glas", h - TUER_H)]
            name = f"Fassadenelement {typ} {g} {seite} {e['s0']:g}"
            b.fassadenelement({"element": key, **schl}, name, g, p0, p1, z0, felder, tiefe=GLAS[1] - GLAS[0],
                              typ=typ, raum=raum, Seite=seite)
            if e["band"]:
                q0, q1 = _linie(f, *BAND, e["s0"], e["s1"])
                unten = BAND_EG_UNTEN if gi == 1 and not f[6] else S.HOF_OK if gi == 1 else z0
                b.bekleidung("BAND", f"Brüstungsband {g} {seite} {e['s0']:g}", g, q0, q1, unten,
                             FFB[g] + S.BRUESTUNG - unten, BAND[1] - BAND[0], aussen=True, Seite=seite)
            if e["sonnenschutz"]:
                _raffstore(b, f, e, g, z1, FFB[g] + (S.BRUESTUNG if e["band"] else 0.0), raum, seite)


def _raffstore(b, f, e, g: str, oben: float, schiene_unten: float, raum, seite: str) -> None:
    """Raffstore in front of the element: box RAFF_H high under the element's top, two guide rails."""
    p0, p1 = _linie(f, *RAFF, e["s0"] + 0.05, e["s1"] - 0.05)
    m, laenge = _ort(p0, p1, schiene_unten)
    tiefe, box_z = RAFF[1] - RAFF[0], oben - RAFF_H - schiene_unten
    teile = [b.quader(0.0, 0.0, box_z, laenge, tiefe, RAFF_H),
             b.quader(0.0, 0.0, 0.0, 0.03, 0.05, box_z), b.quader(laenge - 0.03, 0.0, 0.0, 0.03, 0.05, box_z)]
    b.element("SOS", f"Raffstore {g} {seite} {e['s0']:g}", g, m, b._items(teile), aussen=True, raum=raum,
              Seite=seite)


def _keller(b) -> None:
    """Sealing and perimeter insulation outside the basement walls, from the ground slab's underside to
    PERIMETER_OK; the sealing on the ground slab."""
    o = KW_AUSSEN
    h = S.PERIMETER_OK - BP_UK
    for f in S.FASSADEN[:4]:
        seite = _seite(f)
        for key, bez, o0, o1 in (("ABD-KW", "Abdichtung", o, o + D_ABD_KW),
                                 ("ABD-PD", "Perimeterdämmung", o + D_ABD_KW, o + S.PERIMETER)):
            p0, p1 = _linie(f, o0, o1, f[3], f[4])
            b.bekleidung(key, f"{bez} Kellerwand {seite} UG", "UG", p0, p1, BP_UK, h, o1 - o0, aussen=True,
                         Seite=seite)
    umriss = [(o, o), (S.L - o, o), (S.L - o, S.B - o), (o, S.B - o)]
    b.schicht("ABD-BP", "Abdichtung Bodenplatte UG", "UG", umriss, BP_OK, D_ABD_BP, aussen=False)


def _rechteck(x0, x1, y0, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def _um(p, d: float):
    """Square of side d around the point p."""
    return _rechteck(p[0] - d / 2, p[0] + d / 2, p[1] - d / 2, p[1] + d / 2)


def _kranz(b, key: str, name: str, g: str, feld, unten: float) -> None:
    """Roof exit or vent: a curb from the roof slab up to KRANZ above the roof, with a lid."""
    x0, x1, y0, y1 = feld
    bx, by, s, hk = x1 - x0, y1 - y0, 0.06, DACH_OK + KRANZ - unten
    teile = [b.quader(0, 0, 0, bx, s, hk), b.quader(0, by - s, 0, bx, s, hk),
             b.quader(0, s, 0, s, by - 2 * s, hk), b.quader(bx - s, s, 0, s, by - 2 * s, hk),
             b.quader(-0.05, -0.05, hk, bx + 0.10, by + 0.10, 0.06)]
    tuer = b.element(key, name, g, matrix(x0, y0, unten), b._items(teile), aussen=True)
    tuer.OverallWidth, tuer.OverallHeight = bx, by
    b._tuermengen(tuer, bx, by)


def _dach(b) -> None:
    g = GESCH[-1]
    r = S.DACH_RAND
    hof = _rechteck(S.HOF[0] - r, S.HOF[1] + r, S.HOF[0] - r, S.HOF[1] + r)
    feld = _rechteck(r, S.L - r, r, S.B - r)
    oeffnungen = [_rechteck(*LUKE), _rechteck(*RWA_1), _rechteck(*RWA_2)]
    ablaeufe = [_um(p, ABLAUF) for p in ABLAEUFE]
    z = ROH_DACH
    for key, bez, d in zip(("DACH-DS", "DACH-DAE", "DACH-ABD"), ("Dampfsperre", "Dämmung", "Abdichtung"),
                           DACH_SCHICHTEN):
        loecher = [hof] + oeffnungen + (ablaeufe if key != "DACH-DS" else [])
        b.schicht(key, f"Flachdach {bez}", g, feld, z, d, loecher=loecher, aussen=True)
        z += d
    if S.GRUENDACH_DACH:
        b.schicht("DACH-GR", "Flachdach Begrünung", g, feld, z, S.GRUEN_EXTENSIV, loecher=[hof] + oeffnungen + ablaeufe,
                  aussen=True)
    for i, p in enumerate(ABLAEUFE):
        x0, y0 = p[0] - ABLAUF / 2, p[1] - ABLAUF / 2
        z0 = ROH_DACH + DACH_SCHICHTEN[0]
        b.element("DACH-AB", f"Dachablauf {i + 1}", g, matrix(x0, y0, z0),
                  b._items([b.quader(0, 0, 0, ABLAUF, ABLAUF, DACH_OK - z0)]),
                  aussen=True)
    # upstands between the roof field and the precast parapet; the cover over parapet and upstand
    for f in S.FASSADEN:
        seite = _seite(f)
        p0, p1 = _linie(f, -r, ATT_INNEN, f[3], f[4])
        el = b.bekleidung("DACH-AK", f"Aufkantung Attika {seite}", g, p0, p1, ROH_DACH, S.ATTIKA - ROH_DACH,
                          r + ATT_INNEN, aussen=True, Seite=seite)
        b.menge(el, PSET_MENGEN, Length=math.hypot(p1[0] - p0[0], p1[1] - p0[1]))
        o0, o1 = -r - TROPF, S.ATTIKA_ZONE[1] + TROPF
        p0, p1 = _linie(f, o0, o1, f[3], f[4])
        m, laenge = _ort(p0, p1, S.ATTIKA)
        t = o1 - o0
        teile = [b.quader(0, 0, 0, laenge, t, TROPF),
                 b.quader(0, t - 0.02, -0.08, laenge, 0.02, 0.08),          # outer drip
                 b.quader(0, 0, -0.05, laenge, 0.02, 0.05)]                  # inner drip, over the upstand
        b.element("KL-AT", f"Attika-Abdeckung {seite}", g, m, b._items(teile), aussen=True, Seite=seite)
        b.menge(b._zuletzt, PSET_MENGEN, Length=laenge)
    _kranz(b, "DACH-A", "Dachausstieg Treppe 1", g, LUKE, ROH_DACH)
    _kranz(b, "RWA", "Rauchabzug Treppe 1", g, RWA_1, ROH_DACH)
    _kranz(b, "RWA", "Rauchabzug Treppe 2", g, RWA_2, ROH_DACH)


def _hof(b) -> None:
    """Courtyard on the lower slab: sealing over the whole yard; the green area in layers; the paving strip
    along the façades (a ring) on thicker insulation; one drain per side in the strip."""
    g = "EG"
    a0, a1 = S.HOF[0] + HOF_RAND, S.HOF[1] - HOF_RAND
    i0, i1 = a0 + S.PLATTENSTREIFEN, a1 - S.PLATTENSTREIFEN    # ANNAHME: the strip measured from the build-up edge
    aussen, gruen = _rechteck(a0, a1, a0, a1), _rechteck(i0, i1, i0, i1)
    b.schicht("HOF-ABD", "Hof Abdichtung", g, aussen, HOF_ROH, D_HOF_ABD, aussen=True)
    z = HOF_ROH + D_HOF_ABD
    b.aufbau([("HOF-WS", "Wurzelschutz", D_HOF_WS), ("HOF-DAE", "Dämmung", D_HOF_DAE),
              ("HOF-DR", "Dränschicht", S.HOF_SCHICHTEN[1]), ("HOF-SUB", "Substrat", D_SUB),
              ("HOF-PFL", "Bepflanzung", D_PFL)], "Hof Grünfläche", g, gruen, z, aussen=True)
    m = (a0 + i0) / 2                                          # middle of the strip
    punkte = [(HOF_ABLAUF_S, m), (S.L - HOF_ABLAUF_S, S.L - m), (m, S.L - HOF_ABLAUF_S), (S.L - m, HOF_ABLAUF_S)]
    roste = [_um(p, ABLAUF) for p in punkte]
    d_dae = S.PLATTENSTREIFEN_UNTERBAU - D_HOF_ABD
    d_bett = S.HOF_OK - (HOF_ROH + S.PLATTENSTREIFEN_UNTERBAU) - D_PL
    b.aufbau([("HOF-DAE", "Dämmung", d_dae), ("HOF-BETT", "Splittbett", d_bett), ("HOF-PL", "Platten", D_PL)],
             "Hof Plattenstreifen", g, aussen, z, loecher=[gruen] + roste, aussen=True)
    for i, (x, y) in enumerate(punkte):
        b.element("HOF-AB", f"Hofablauf {i + 1}", g, matrix(x - ABLAUF / 2, y - ABLAUF / 2, z),
                  b._items([b.quader(0, 0, 0, ABLAUF, ABLAUF, S.HOF_OK - z)]), aussen=True)


def bauen(b) -> None:
    _fassade(b)
    _keller(b)
    _dach(b)
    _hof(b)
