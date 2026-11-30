"""Ziegelhof, part B: the envelope above ground and the roof.

Outer walls from the EG to the 3. OG (concrete gables, masonry infill of the long sides
between the façade columns), every window of the specification with frame, sashes, glass,
inner and outer sill, a Raffstore at every F1, the entrance as post-and-rail glazing with
its door, the two outer steel doors, WDVS per façade field with reveals and plinth, sealing
and perimeter insulation of the basement walls, sealing on the ground slab, the flat roof
(insulation and sealing, upstands, roof exit above stair 1, lift overrun) and the parapet
cover. Not here: columns, slabs, the concrete parapet, basement walls (module ``rohbau``).

Every number comes from ``spezifikation``; sizes it does not give are marked ANNAHME.
"""

from __future__ import annotations

import ifcopenshell.api.feature
import ifcopenshell.api.style

from ...detail import PSET_MENGEN
from ...modell import matrix
from . import spezifikation as S

FARBEN = {
    "Mauerwerk Fassade": (0.86, 0.83, 0.76), "Beton Fassade": (0.66, 0.66, 0.65),
    "WDVS": (0.94, 0.92, 0.87), "Fenster": (0.26, 0.28, 0.31), "Glas": (0.55, 0.68, 0.78),
    "Blech": (0.76, 0.77, 0.78), "Dach": (0.34, 0.35, 0.37), "Raffstore": (0.52, 0.54, 0.56),
    "Daemmung": (0.62, 0.62, 0.60), "Tuer aussen": (0.33, 0.35, 0.38),
}

# Bauteilschlüssel → (IFC class, predefined type, description, colour, DIN 276 cost group)
BAUTEILE = {
    "AW-B": ("IfcWall", "SOLIDWALL", "Giebelwand Stahlbeton C30/37, d=24 cm", "Beton Fassade", "331"),
    "AW-M": ("IfcWall", "SOLIDWALL", "Ausfachung Außenwand Kalksandstein, d=24 cm", "Mauerwerk Fassade", "332"),
    "AW-UEF": ("IfcWall", "SOLIDWALL", "Aufzugsüberfahrt Wand Stahlbeton, d=20 cm", "Beton Fassade", "331"),
    "DACH-UEF": ("IfcSlab", "ROOF", "Aufzugsüberfahrt Deckel Stahlbeton, d=20 cm", "Beton Fassade", "361"),
    "F1": ("IfcWindow", "WINDOW", S.FENSTER["F1"][0], "Fenster", "334"),
    "F2": ("IfcWindow", "WINDOW", S.FENSTER["F2"][0], "Fenster", "334"),
    "F3": ("IfcWindow", "WINDOW", S.FENSTER["F3"][0], "Fenster", "334"),
    "FB-I": ("IfcCovering", "USERDEFINED", "Innenfensterbank Kunststein, d=2,5 cm", "Fenster", "334"),
    "FB-A": ("IfcCovering", "USERDEFINED", "Außenfensterbank Aluminium mit Tropfkante", "Blech", "334"),
    "RAF": ("IfcShadingDevice", "JALOUSIE", "Raffstore mit Kasten und Führungsschienen", "Raffstore", "338"),
    "PR": ("IfcCurtainWall", "NOTDEFINED", S.FENSTER["PR"][0], "Fenster", "337"),
    "PR-P": ("IfcMember", "MULLION", "Pfosten Aluminium 60/150", "Fenster", "337"),
    "PR-R": ("IfcMember", "TRANSOM", "Riegel Aluminium 60/150", "Fenster", "337"),
    "PR-G": ("IfcPlate", "CURTAIN_PANEL", "Isolierverglasung", "Glas", "337"),
    "PR-T": ("IfcDoor", "DOOR", "Eingangstür in der Pfosten-Riegel-Fassade", "Fenster", "334"),
    "AT": ("IfcDoor", "DOOR", S.TUEREN["AT"][0], "Tuer aussen", "334"),
    "WDVS": ("IfcCovering", "CLADDING", "WDVS Mineralwolle 16 cm, Oberputz", "WDVS", "335"),
    "WDVS-L": ("IfcCovering", "INSULATION", "WDVS Laibung, Dämmung 3 cm, Putz", "WDVS", "335"),
    "WDVS-S": ("IfcCovering", "CLADDING", "WDVS Sockel, Perimeterdämmung 16 cm, Sockelputz", "Daemmung", "335"),
    "ABD-KW": ("IfcCovering", "MEMBRANE", "Abdichtung 1 cm und Perimeterdämmung 12 cm Kelleraußenwand", "Dach", "335"),
    "ABD-BP": ("IfcCovering", "MEMBRANE", "Abdichtung auf der Bodenplatte", "Dach", "325"),
    "DACH": ("IfcCovering", "ROOFING", "Flachdach: Dampfsperre, Gefälledämmung, Abdichtung zweilagig", "Dach",
             "363"),
    "DACH-AK": ("IfcCovering", "ROOFING", "Dachabdichtung Aufkantung mit Dämmung", "Dach", "363"),
    "DACH-A": ("IfcDoor", "TRAPDOOR", "Dachausstieg 1,00 × 1,00 m mit Aufsetzkranz", "Blech", "362"),
    "KL-AT": ("IfcCovering", "USERDEFINED", "Attikaabdeckung Aluminium", "Blech", "363"),
}

GESCH = [k for k, _, _ in S.GESCHOSSE]                   # UG, EG, 1OG, 2OG, 3OG
FFB = {k: z for k, _, z in S.GESCHOSSE}
I, A = S.AW_INNEN, S.AW_AUSSEN                          # 0.12 structure face, 0.28 WDVS face
WD = S.WDVS                                             # 0.16
ROH_DACH = S.OK_DACH_FERTIG - S.DACHAUFBAU               # top of the roof slab: 13.70
KW_AUSSEN = S.KELLERWAND                                # outer face of the basement walls: 0.15 off the axis
BP_OK = FFB["UG"] - S.AUFBAU                            # top of the ground slab: -3.25
BP_UK = BP_OK - S.BODENPLATTE                           # underside: -3.50
EG_UK = FFB["EG"] - S.AUFBAU - S.DECKE                   # underside of the EG slab, top of the basement walls: -0.43
SOCKEL_OK = S.GELAENDE + 0.30                            # ANNAHME: plinth 30 cm above ground (DIN 18533 splash zone)
ATT_OK = S.ATTIKA - 0.03                                # ANNAHME: concrete parapet top under a 3 cm cover
ATT_D = 0.20                                            # ANNAHME: parapet 20 cm (ATT20), flush with the outer wall
AK_D = 0.10                                             # ANNAHME: upstand insulation + sealing 10 cm
LAIBUNG = 0.03                                          # reveal insulation (detail.wdvs)
SEITE = {"S": "Süd", "N": "Nord", "W": "West", "O": "Ost"}
TUER_H_PR, RIEGEL_PR = 2.30, 2.30                       # ANNAHME: entrance door height = transom height
LUKE = (11.80, 12.80, 8.45, 9.45)                       # ANNAHME: roof exit 1,00 × 1,00 m above the landing of stair 1
UEF_OK = S.ATTIKA                                       # ANNAHME: overrun lid top = parapet top (shaft head 3,95 m)
UEF_DECKEL = 0.20


def _roh(g: str) -> float:
    return FFB[g] - S.AUFBAU


def _uk(g: str) -> float:
    """Underside of the slab above storey g (the roof slab above the 3. OG)."""
    i = GESCH.index(g)
    return (FFB[GESCH[i + 1]] - S.AUFBAU if i + 1 < len(GESCH) else ROH_DACH) - S.DECKE


def _feld(x: float) -> int:
    return min(int(x // S.FELD), len(S.AX) - 2)


def _laibung(b, loch, aussen: int, z0: float, z1: float, name: str, geschoss: str, oben: bool = True, **eig):
    """Reveals (left, right, top) of an opening that ``detail.wdvs`` does not cover (doors,
    post-and-rail glazing): 3 cm insulation over the WDVS depth, as ``detail.wdvs`` makes them."""
    w, hh = loch.u1 - loch.u0, z1 - z0
    m = b._seitenrahmen(loch.wand, aussen, loch.u0, loch.u1, z0)
    teile = [b.quader(0, 0, 0, LAIBUNG, WD, hh), b.quader(w - LAIBUNG, 0, 0, LAIBUNG, WD, hh)]
    laenge = 2 * hh
    if oben:
        teile.append(b.quader(LAIBUNG, 0, hh - LAIBUNG, w - 2 * LAIBUNG, WD, LAIBUNG))
        laenge += w
    b.element("WDVS-L", f"Laibung {name}", geschoss, m, b._items(teile), aussen=True, **eig)
    b.menge(b._zuletzt, PSET_MENGEN, Length=laenge)


def _glas(b, window, fluegel: int) -> None:
    """Give the glass panes of a window made by ``detail.fenster`` the glass colour (item
    style; the frame keeps the window colour). Items: frame, then per sash frame and pane;
    fixed glazing (fluegel=0): frame, pane."""
    items = window.Representation.Representations[0].Items
    for k in ([1] if fluegel == 0 else [2 + 2 * k for k in range(fluegel)]):
        ifcopenshell.api.style.assign_item_style(b.f, item=items[k], style=b.styles["Glas"])


def _waende(b) -> dict:
    """Outer walls per storey: {(storey, side, bay): Wand}; gables under (storey, "W"/"O", 0)."""
    w = {}
    hx = S.STUETZE_FASSADE[0] / 2                       # the columns (rohbau) stand in the wall plane: leave them free
    saeulen = sorted({x for x, y in S.STUETZEN if y == S.AY["A"]})
    for g in GESCH[1:]:
        z, h = _roh(g), _uk(g) - _roh(g)
        for seite, x in (("W", 0.0), ("O", S.L)):
            w[(g, seite, 0)] = b.wand("AW-B", f"Giebelwand {SEITE[seite]} {g}", g, (x, -I), (x, S.B + I), z, h,
                                      "STB24", aussen=True, Seite=SEITE[seite])
        grenzen = [I] + [s for x in saeulen for s in (x - hx, x + hx)] + [S.L - I]
        for seite, y in (("S", 0.0), ("N", S.B)):
            for k, (x0, x1) in enumerate(zip(grenzen[::2], grenzen[1::2])):
                w[(g, seite, k)] = b.wand("AW-M", f"Außenwand {SEITE[seite]} Feld {k + 1} {g}", g, (x0, y), (x1, y),
                                          z, h, "MW24", aussen=True, Seite=SEITE[seite])
    return w


def _fenster(b, waende) -> None:
    for g in GESCH[1:]:
        gi = GESCH.index(g)
        rr = S.raeume(gi)
        for xc, seite, typ in S.fenster(gi, rr):
            if typ == "PR":
                continue
            breite = S.FENSTER[typ][1]
            hoehe = S.FENSTER_MASSE[typ][1]
            bruestung = S.bruestung(gi, rr, xc, seite, typ)    # F3 in a stair: from the intermediate landing
            if seite in ("S", "N"):
                wand, aussen = waende[(g, seite, _feld(xc))], (-1 if seite == "S" else 1)
            else:  # gables: the reference line runs north (+y); outside is left in the west, right in the east
                wand, aussen = waende[(g, seite, 0)], (1 if seite == "W" else -1)
            u = xc - breite / 2 - (wand.a[0] if seite in ("S", "N") else wand.a[1])
            fluegel = {"F1": 2, "F3": 0}.get(typ, 1)            # F3: fixed glazing, no sash
            name = f"Fenster {typ} {g} {SEITE[seite]} {xc:g}"
            window = b.fenster(typ, wand, u, FFB[g] + bruestung, breite, hoehe, name, aussen=aussen,
                               fluegel=fluegel, typ=typ, raffstore="RAF" if typ == "F1" else None,
                               bank_innen="FB-I", bank_aussen="FB-A", wdvs=WD, Seite=SEITE[seite])
            _glas(b, window, fluegel)
            oben = FFB[g] + bruestung + hoehe
            if seite in ("S", "N") and oben > _uk(g):
                # the window reaches through the slab edge into the outer wall of the storey above
                # (rohbau leaves the slab edge open there): cut that wall too
                g2 = GESCH[gi + 1]
                w2 = waende[(g2, seite, _feld(xc))]
                b.oeffnung(w2, xc - breite / 2 - w2.a[0], _roh(g2), breite, oben - _roh(g2), f"{name} oben")


def _eingang_und_tueren(b, waende) -> list:
    """Entrance glazing (EG south) and the outer steel doors (EG north); returns the openings
    with what their reveals need: (loch, aussen, z0, z1, name, seite)."""
    g, gi = "EG", 1
    out = []
    for xc, seite, typ in S.fenster(gi, S.raeume(gi)):
        if typ != "PR":
            continue
        wand = waende[(g, seite, _feld(xc))]
        # between the columns at axes 3 and 4: the field from column face to column face (5,00 m)
        breite, hoehe = S.FENSTER["PR"][1], S.FENSTER_MASSE["PR"][1]
        assert abs(breite - wand.laenge) < 1e-6, "PR: the specification's width is not the field between the columns"
        loch = b.oeffnung(wand, 0.0, wand.z, breite, FFB[g] + hoehe - wand.z, "Eingang")
        cw = b.pfosten_riegel({"fassade": "PR", "pfosten": "PR-P", "riegel": "PR-R", "glas": "PR-G", "tuer": "PR-T"},
                              f"Pfosten-Riegel-Fassade Eingang {g}", g, (wand.a[0], -I), (wand.b[0], -I),
                              FFB[g] + S.FENSTER_MASSE["PR"][0], hoehe, 3, riegel=(RIEGEL_PR,), tuer_feld=1,
                              tuer_hoehe=TUER_H_PR, typ="PR", Seite=SEITE[seite])
        ifcopenshell.api.feature.add_filling(b.f, opening=loch.opening, element=cw)
        loch.fuellung, loch.aussen = cw, -1
        out.append((loch, -1, FFB[g], loch.z1, "Eingang", seite))
    for x, y, richtung, typ in S.tueren(gi, S.raeume(gi)):
        if typ != "AT":
            continue
        breite, hoehe = S.TUER_MASSE[typ]
        if x in (0.0, S.L):  # gable: the reference line runs north, left is west
            seite = "W" if x == 0.0 else "O"
            wand = waende[(g, seite, 0)]
            u, aufschlag = y - breite / 2 - wand.a[1], -richtung         # +1 east / -1 west → right / left
            aussen = 1 if seite == "W" else -1
            name = f"Außentür {g} {SEITE[seite]} {y:g}"
        else:  # long sides: the walls run east, left is north (+1 north, -1 south)
            seite = "N" if y == S.B else "S"
            wand = waende[(g, seite, _feld(x))]
            u, aufschlag = x - breite / 2 - wand.a[0], richtung
            aussen = 1 if seite == "N" else -1
            name = f"Außentür {g} {SEITE[seite]} {x:g}"
        tuer = b.tuer(typ, wand, u, FFB[g], breite, hoehe, name,
                      aufschlag=aufschlag, typ=typ, aussen=True, Seite=SEITE[seite])
        loch = next(lo for lo in b.loecher if lo.fuellung is tuer)
        loch.aussen = aussen
        out.append((loch, loch.aussen, FFB[g], loch.z1, tuer.Name, seite))
    return out


def _wdvs(b, oeffnungen) -> None:
    """WDVS per façade field (bay between two axes on the long sides, whole gable) and storey,
    with reveals; the EG fields with the plinth."""
    baender = {}
    for g in GESCH[1:]:
        unten = EG_UK if g == "EG" else _uk(GESCH[GESCH.index(g) - 1])
        oben = ATT_OK if g == GESCH[-1] else _uk(g)
        baender[g] = (unten, oben)
    for g, (z0, z1) in baender.items():
        sockel = ("WDVS-S", SOCKEL_OK - z0) if g == "EG" else None
        felder = []
        for k in range(len(S.AX) - 1):
            xa = S.AX[k] if k else -A
            xb = S.AX[k + 1] if k + 1 < len(S.AX) - 1 else S.L + A
            felder.append(("S", k, (xb, -I), (xa, -I)))
            felder.append(("N", k, (xa, S.B + I), (xb, S.B + I)))
        felder += [("W", 0, (-I, -I), (-I, S.B + I)), ("O", 0, (S.L + I, S.B + I), (S.L + I, -I))]
        for seite, k, p0, p1 in felder:
            name = f"WDVS {SEITE[seite]}" + (f" Feld {k + 1}" if seite in "SN" else "") + f" {g}"
            b.wdvs("WDVS", name, g, p0, p1, z0, z1 - z0, WD, laibung="WDVS-L", sockel=sockel, Seite=SEITE[seite])
    for loch, aussen, z0, z1, name, seite in oeffnungen:
        _laibung(b, loch, aussen, z0, z1, name, "EG", Seite=SEITE[seite])


def _keller(b) -> None:
    """Sealing and perimeter insulation of the basement walls (the walls are the rohbau's:
    30 cm, centred on the outer axes, from the ground slab to the EG slab), plinth-high
    flush with the WDVS; sealing on the ground slab."""
    d = S.ABDICHTUNG_KELLERWAND + S.PERIMETER_DAEMMUNG    # 1 + 12 cm, flush with the WDVS (= A - KW_AUSSEN)
    e = KW_AUSSEN
    for seite, p0, p1 in (("S", (S.L + e + d, -e), (-e - d, -e)), ("N", (-e - d, S.B + e), (S.L + e + d, S.B + e)),
                          ("W", (-e, -e), (-e, S.B + e)), ("O", (S.L + e, S.B + e), (S.L + e, -e))):
        b.bekleidung("ABD-KW", f"Abdichtung Kellerwand {SEITE[seite]} UG", "UG", p0, p1, BP_UK, EG_UK - BP_UK, d,
                     aussen=True, Seite=SEITE[seite])
    umriss = [(e, e), (S.L - e, e), (S.L - e, S.B - e), (e, S.B - e)]
    b.schicht("ABD-BP", "Abdichtung Bodenplatte UG", "UG", umriss, BP_OK, S.ABDICHTUNG_BODENPLATTE, aussen=False)


def _dach(b) -> None:
    g = GESCH[-1]
    innen = I - ATT_D                                   # inner face of the parapet, from the axis: -0.08
    r = -innen + AK_D                                   # edge of the roof field: 0.18 from the axes
    # lift overrun above the shaft (core walls 20 cm on the axes 13.80 / 16.20 / 11.20, north the parapet)
    kx0, kx1, ky0 = 13.80, 16.20, 11.20
    t = S.WAND_KERN / 2
    yn = S.B + innen                                    # inside of the north parapet: 13.72
    h = UEF_OK - UEF_DECKEL - ROH_DACH
    for name, a, e in (("West", (kx0, ky0 - t), (kx0, yn)), ("Ost", (kx1, ky0 - t), (kx1, yn)),
                       ("Süd", (kx0 + t, ky0), (kx1 - t, ky0)), ("Nord", (kx0 + t, yn - t), (kx1 - t, yn - t))):
        b.wand("AW-UEF", f"Aufzugsüberfahrt Wand {name}", g, a, e, ROH_DACH, h, "STB20", aussen=True, Seite=name)
    ux0, ux1, uy0 = kx0 - t, kx1 + t, ky0 - t           # outer faces of the overrun: 13.70 / 16.30 / 11.10
    b.decke("DACH-UEF", "Aufzugsüberfahrt Deckel", g, [(ux0, uy0), (ux1, uy0), (ux1, yn), (ux0, yn)], UEF_OK,
            UEF_DECKEL, aussen=True)
    ak = dict(aussen=True)
    # upstands of the overrun stand on the roof build-up; the roof field runs up to the overrun walls
    hu = UEF_OK - S.OK_DACH_FERTIG
    for name, p0, p1 in (("West", (ux0, uy0), (ux0, yn - AK_D)), ("Ost", (ux1, yn - AK_D), (ux1, uy0)),
                         ("Süd", (ux1 + AK_D, uy0), (ux0 - AK_D, uy0))):
        el = b.bekleidung("DACH-AK", f"Aufkantung Überfahrt {name}", g, p0, p1, S.OK_DACH_FERTIG, hu, AK_D,
                          Seite=name, **ak)
        b.menge(el, PSET_MENGEN, Length=abs(p1[0] - p0[0]) + abs(p1[1] - p0[1]))
    # parapet upstands, inside the parapet; the north one in two pieces, up to the overrun walls
    hp = ATT_OK - ROH_DACH
    for name, seite, p0, p1 in (("Süd", "Süd", (-innen, -innen), (S.L + innen, -innen)),
                                ("Nord Ost", "Nord", (S.L + innen, yn), (ux1, yn)),
                                ("Nord West", "Nord", (ux0, yn), (-innen, yn)),
                                ("West", "West", (-innen, yn - AK_D), (-innen, -innen + AK_D)),
                                ("Ost", "Ost", (S.L + innen, -innen + AK_D), (S.L + innen, yn - AK_D))):
        el = b.bekleidung("DACH-AK", f"Aufkantung Attika {name}", g, p0, p1, ROH_DACH, hp, AK_D, Seite=seite, **ak)
        b.menge(el, PSET_MENGEN, Length=abs(p1[0] - p0[0]) + abs(p1[1] - p0[1]))
    # roof field: insulation and sealing between the upstands, around the overrun, with the roof exit
    x0, x1, y0, y1 = r, S.L - r, r, S.B - r
    umriss = [(x0, y0), (x1, y0), (x1, y1), (ux1, y1), (ux1, uy0), (ux0, uy0), (ux0, y1), (x0, y1)]
    lx0, lx1, ly0, ly1 = LUKE
    b.schicht("DACH", "Flachdach Dämmung und Abdichtung", g, umriss, ROH_DACH, S.DACHAUFBAU,
              loecher=[[(lx0, ly0), (lx1, ly0), (lx1, ly1), (lx0, ly1)]], aussen=True)
    b.schicht("DACH", "Abdichtung Aufzugsüberfahrt", g,
              [(ux0 - AK_D, uy0 - AK_D), (ux1 + AK_D, uy0 - AK_D), (ux1 + AK_D, yn), (ux0 - AK_D, yn)],
              UEF_OK, AK_D, aussen=True)
    # roof exit: upstand curb through the slab, lid
    s, kranz_ok, deckel = 0.06, S.OK_DACH_FERTIG + 0.30, 0.06    # ANNAHME: curb 30 cm above the finished roof
    bx, by, z0 = lx1 - lx0, ly1 - ly0, ROH_DACH - S.DECKE
    teile = [b.quader(0, 0, 0, bx, s, kranz_ok - z0), b.quader(0, by - s, 0, bx, s, kranz_ok - z0),
             b.quader(0, s, 0, s, by - 2 * s, kranz_ok - z0), b.quader(bx - s, s, 0, s, by - 2 * s, kranz_ok - z0),
             b.quader(-0.05, -0.05, kranz_ok - z0, bx + 0.10, by + 0.10, deckel)]
    luke = b.element("DACH-A", "Dachausstieg Treppe 1", g, matrix(lx0, ly0, z0), b._items(teile), aussen=True)
    luke.OverallWidth, luke.OverallHeight = bx, by
    b._tuermengen(luke, bx, by)
    # parapet cover over parapet, WDVS and upstand; at the overrun only over parapet and WDVS
    aussen_k, innen_k = -A - 0.03, -innen + AK_D + 0.03      # ANNAHME: 3 cm drip on both sides
    voll, kurz = innen_k - aussen_k, (S.B - aussen_k) - yn  # north at the overrun: from the outside to its lid
    seiten = {  # side: (placement: origin, angle; local X along the side, local Y inwards), pieces in world coords
        "S": (matrix(0, aussen_k, ATT_OK, 0), lambda w: w, [(-A - 0.03, S.L + A + 0.03, voll)]),
        "N": (matrix(S.L, S.B - aussen_k, ATT_OK, 180), lambda w: S.L - w,
              [(-A - 0.03, ux0 - AK_D, voll), (ux0 - AK_D, ux1 + AK_D, kurz), (ux1 + AK_D, S.L + A + 0.03, voll)]),
        "W": (matrix(aussen_k, S.B, ATT_OK, 270), lambda w: S.B - w, [(innen_k, S.B - innen_k, voll)]),
        "O": (matrix(S.L - aussen_k, 0, ATT_OK, 90), lambda w: w, [(innen_k, S.B - innen_k, voll)]),
    }
    for seite, (m, lokal, stuecke) in seiten.items():
        items, laenge = [], 0.0
        for w0, w1, tiefe in stuecke:
            a0, a1 = sorted((lokal(w0), lokal(w1)))
            items += [b.quader(a0, 0.0, 0.0, a1 - a0, tiefe, 0.03),                   # top
                      b.quader(a0, 0.0, -0.08, a1 - a0, 0.02, 0.08)]                   # outer drip
            if tiefe == voll:
                items.append(b.quader(a0, tiefe - 0.02, -0.05, a1 - a0, 0.02, 0.05))  # inner drip
            laenge += a1 - a0
        b.element("KL-AT", f"Attikaabdeckung {SEITE[seite]}", g, m, b._items(items), aussen=True, Seite=SEITE[seite])
        b.menge(b._zuletzt, PSET_MENGEN, Length=laenge)


def bauen(b) -> None:
    waende = _waende(b)
    _fenster(b, waende)
    oeffnungen = _eingang_und_tueren(b, waende)
    _wdvs(b, oeffnungen)
    _keller(b)
    _dach(b)
