"""Demo "Kulturcampus Wiesenhang": three cultural buildings on one site, one
construction section each. Inspired by three Midjourney images (glass box under a
green mound, stacked wavy floor plates, white concrete shells). Everything is
fictional.

    BA1 Hügelhaus    x 0–48     recessed glazed ground floor, cantilevered glass
                                box with Corten soffit, green-roof mound on top
    BA2 Wellenhaus   around x 80  four free-form floor plates, each rotated and
                                larger than the one below, white edge bands,
                                recessed glazing, central core
    BA3 Schalenhaus  x 108–168  concert hall: podium, seating tiers, two
                                concrete shells, glass fronts in the openings
"""

from __future__ import annotations

import math
from datetime import date

from .. import formen
from ..modell import Builder, matrix
from ..projekt import Anteil, Los, Position, Vorgang

PROJEKT_NAME = "Kulturcampus Wiesenhang (fiktiv)"
BIETER = "Arge Wiesenhang (fiktiv)"
BAUBEGINN = date(2027, 4, 5)  # a Monday
DATEINAME = "Kulturcampus_Wiesenhang"

BAUABSCHNITTE = {"BA1": "Hügelhaus", "BA2": "Wellenhaus", "BA3": "Schalenhaus"}

# Storeys per building: (key, name, elevation, building)
H_EG_HOEHE, H_OG_HOEHE = 4.5, 4.6
W_GESCHOSS, W_LICHT = 4.2, 3.85
GESCHOSSE = [
    ("H-EG", "Hügelhaus EG", 0.0, "Hügelhaus"),
    ("H-OG", "Hügelhaus OG", H_EG_HOEHE + 0.4, "Hügelhaus"),
    *[(f"W-{n}", f"Wellenhaus {n}", i * W_GESCHOSS, "Wellenhaus")
      for i, n in enumerate(["EG", "1OG", "2OG", "3OG"])],
    ("S-EG", "Schalenhaus Saal", 0.0, "Schalenhaus"),
]

FARBEN = {
    "Beton": (0.62, 0.63, 0.64),
    "Weiß": (0.93, 0.93, 0.91),
    "Glas": (0.40, 0.56, 0.60),
    "Corten": (0.52, 0.26, 0.14),
    "Gründach": (0.40, 0.54, 0.28),
    "Dach": (0.30, 0.31, 0.33),
    "Lüftung": (0.20, 0.62, 0.55),
    "Leuchte": (0.98, 0.97, 0.90),
}

# Bauteilschlüssel → (IFC class, predefined type, description, colour)
BAUTEILE = {
    "BP": ("IfcSlab", "BASESLAB", "Bodenplatte C30/37, d=50 cm", "Beton"),
    "ST": ("IfcColumn", "COLUMN", "Stütze C35/45, 50/50 cm", "Beton"),
    "KW": ("IfcWall", "SHEAR", "Kernwand C30/37, d=30 cm", "Beton"),
    "DE": ("IfcSlab", "FLOOR", "Decke C30/37, d=40 cm, mit Auskragung", "Beton"),
    "DE-F": ("IfcSlab", "FLOOR", "Freiformdecke C35/45, d=35 cm", "Weiß"),
    "DA": ("IfcSlab", "ROOF", "Dachdecke C30/37, d=40 cm", "Beton"),
    "RA": ("IfcSlab", "FLOOR", "Zuschauerrang Stahlbeton, gestuft", "Beton"),
    "SC": ("IfcSlab", "ROOF", "Schalentragwerk Spritzbeton, d=30 cm", "Weiß"),
    "GF": ("IfcWindow", "WINDOW", "Glasfassade Pfosten-Riegel", "Glas"),
    "FB": ("IfcPlate", "SHEET", "Fassadenband GFB weiß, h=1,20 m", "Weiß"),
    "CB": ("IfcPlate", "SHEET", "Stirnband Cortenstahl", "Corten"),
    "US": ("IfcCovering", "CEILING", "Untersicht Cortenstahl, hinterlüftet", "Corten"),
    "DA-AB": ("IfcCovering", "ROOFING", "Flachdach Dämmung + Abdichtung", "Dach"),
    "GD": ("IfcCovering", "ROOFING", "Gründach-Hügel, modelliertes Substrat", "Gründach"),
    "LU": ("IfcDuctSegment", "RIGIDSEGMENT", "Luftkanal 1000 x 500 mm", "Lüftung"),
    "LE": ("IfcLightFixture", "DIRECTIONSOURCE", "LED-Pendelleuchte", "Leuchte"),
}

# --- LV ----------------------------------------------------------------------------

LOSE = {
    "1": Los("Rohbauarbeiten", {"01": "Gründung", "02": "Stahlbeton", "03": "Freiformdecken"}),
    "2": Los("Schalentragwerk", {"01": "Schalen"}),
    "3": Los("Glasfassaden", {"01": "Pfosten-Riegel-Fassaden"}),
    "4": Los("Dacharbeiten", {"01": "Flachdach", "02": "Gründach"}),
    "5": Los("Fassadenbekleidung", {"01": "Bänder", "02": "Untersichten"}),
    "6": Los("Lüftungsarbeiten", {"01": "Luftverteilung"}),
    "7": Los("Elektroarbeiten", {"01": "Beleuchtung"}),
}
LOS_KURZ = {"1": "Rohbau", "2": "Schalen", "3": "Glasfassade", "4": "Dach",
            "5": "Bekleidung", "6": "Lueftung", "7": "Elektro"}

POSITIONEN = [
    Position("1", "01", "0010", "Bodenplatte C30/37, d=50 cm",
             "Stahlbetonbodenplatte C30/37, d = 50 cm, je Haus betoniert, einschließlich Bewehrung.",
             "m³", (Anteil("BP", "NetVolume"),), 260.00, None, "322"),
    Position("1", "02", "0010", "Stütze C35/45, 50/50 cm",
             "Stahlbetonstütze C35/45, 50 x 50 cm, einschließlich Schalung und Bewehrung.",
             "m³", (Anteil("ST", "NetVolume"),), 760.00, None, "343"),
    Position("1", "02", "0020", "Kernwand C30/37, d=30 cm",
             "Aussteifende Kernwand aus Stahlbeton C30/37, d = 30 cm.",
             "m²", (Anteil("KW", "NetSideArea"),), 150.00, None, "341"),
    Position("1", "02", "0030", "Decke mit Auskragung, d=40 cm",
             "Stahlbetondecke C30/37, d = 40 cm, allseitig bis 6 m auskragend, "
             "einschließlich Schalung und Bewehrung.",
             "m³", (Anteil("DE", "NetVolume"),), 395.00, None, "351"),
    Position("1", "02", "0040", "Dachdecke C30/37, d=40 cm",
             "Stahlbetondachdecke C30/37, d = 40 cm, für Gründachlast bemessen.",
             "m³", (Anteil("DA", "NetVolume"),), 380.00, None, "361"),
    Position("1", "02", "0050", "Zuschauerrang Stahlbeton, gestuft",
             "Gestufte Rangkonstruktion aus Stahlbeton, Stufenhöhe 50 cm, Sichtbeton SB3.",
             "m³", (Anteil("RA", "NetVolume"),), 610.00, None, "351"),
    Position("1", "03", "0010", "Freiformdecke C35/45, d=35 cm",
             "Stahlbetondecke C35/45 mit frei geformtem Rand, d = 35 cm, Randschalung "
             "nach CNC-gefertigten Schablonen, Sichtbeton SB4 an Stirn und Untersicht.",
             "m³", (Anteil("DE-F", "NetVolume"),), 540.00, None, "351"),
    Position("2", "01", "0010", "Schalentragwerk Spritzbeton, d=30 cm",
             "Doppelt gekrümmte Schale aus Spritzbeton C35/45 auf Freiformschalung, d = 30 cm, "
             "einschließlich Bewehrung und Lehrgerüst.",
             "m³", (Anteil("SC", "NetVolume"),), 1450.00, None, "361"),
    Position("3", "01", "0010", "Glasfassade Pfosten-Riegel",
             "Pfosten-Riegel-Fassade Aluminium, Dreifachverglasung, auch polygonal "
             "geführt. Menge: Glasfläche aus dem Modell.",
             "m²", (Anteil("GF", "Area"),), 890.00, None, "337"),
    Position("4", "01", "0010", "Flachdach Dämmung und Abdichtung",
             "Gefälledämmung EPS und zweilagige Abdichtung aus Polymerbitumenbahnen.",
             "m²", (Anteil("DA-AB", "NetArea"),), 95.00, None, "363"),
    Position("4", "02", "0010", "Gründach-Hügel, modelliertes Substrat",
             "Intensivbegrünung mit modelliertem Substrat bis 4 m Höhe, Drän- und "
             "Schutzlage, Bepflanzung Wiese. Menge: Grundfläche.",
             "m²", (Anteil("GD", "NetArea"),), 185.00, None, "363"),
    Position("5", "01", "0010", "Fassadenband GFB weiß, h=1,20 m",
             "Deckenstirnband aus glasfaserbewehrtem Beton, weiß, frei geformt, "
             "einschließlich Unterkonstruktion.",
             "m²", (Anteil("FB", "NetArea"),), 420.00, None, "335"),
    Position("5", "01", "0020", "Stirnband Cortenstahl",
             "Deckenstirnbekleidung aus Cortenstahlblech, vorbewittert.",
             "m²", (Anteil("CB", "NetArea"),), 380.00, None, "335"),
    Position("5", "02", "0010", "Untersicht Cortenstahl, hinterlüftet",
             "Untersicht der Auskragung aus Cortenstahlkassetten, hinterlüftet.",
             "m²", (Anteil("US", "NetArea"),), 340.00, None, "354"),
    Position("6", "01", "0010", "Luftkanal 1000 x 500 mm",
             "Rechteckiger Luftkanal aus verzinktem Stahlblech, 1000 x 500 mm, sichtbar geführt.",
             "m", (Anteil("LU", "Length"),), 340.00, None, "431"),
    Position("7", "01", "0010", "LED-Pendelleuchte",
             "LED-Pendelleuchte für hohe Räume, dimmbar, montiert und angeschlossen.",
             "St", (Anteil("LE", "Anzahl"),), 240.00, None, "445"),
]

# --- Schedule ----------------------------------------------------------------------

GRUPPEN = {ba: f"{ba} {name}" for ba, name in BAUABSCHNITTE.items()}
TGA_GEWERKE = ("Lüftung", "Elektro")
W_KEYS = ["W-EG", "W-1OG", "W-2OG", "W-3OG"]


def _vorgaenge() -> list[Vorgang]:
    v = [Vorgang("BE", "Baustelleneinrichtung Campus", 10, gewerk="Rohbau", zeile="Baustelle")]

    def neu(ba, key, name, dauer, vorgaenger, bauteile, gewerk, geschoss=None):
        v.append(Vorgang(key, name, dauer, tuple(vorgaenger), bauteile, geschoss, ba, gewerk, ba, f"{ba} · {gewerk}"))

    # BA1 Hügelhaus
    neu("BA1", "H-BP", "Bodenplatte Hügelhaus", 10, ("BE",), ("BP",), "Rohbau")
    neu("BA1", "H-RO-EG", "Stützen und Kerne EG", 10, ("H-BP",), ("ST", "KW"), "Rohbau", "H-EG")
    neu("BA1", "H-DE", "Decke über EG mit Auskragung", 14, ("H-RO-EG",), ("DE",), "Rohbau", "H-EG")
    neu("BA1", "H-RO-OG", "Stützen und Kerne OG", 8, ("H-DE",), ("ST", "KW"), "Rohbau", "H-OG")
    neu("BA1", "H-DA", "Dachdecke", 10, ("H-RO-OG",), ("DA",), "Rohbau", "H-OG")
    neu("BA1", "H-AB", "Dämmung und Abdichtung", 6, ("H-DA",), ("DA-AB",), "Dach", "H-OG")
    neu("BA1", "H-GD", "Gründach-Hügel modellieren", 12, ("H-AB",), ("GD",), "Dach", "H-OG")
    neu("BA1", "H-GF-OG", "Glasfassade OG", 12, ("H-DA",), ("GF",), "Fassade", "H-OG")
    neu("BA1", "H-GF-EG", "Glasfassade EG", 8, ("H-GF-OG",), ("GF",), "Fassade", "H-EG")
    neu("BA1", "H-CB", "Corten-Stirnbänder und Untersicht", 10, ("H-GF-OG",), ("CB", "US"), "Bekleidung")
    for g in ("EG", "OG"):
        neu("BA1", f"H-LU-{g}", f"Lüftung {g}", 8, (f"H-GF-{g}",), ("LU",), "Lüftung", f"H-{g}")
        neu("BA1", f"H-EL-{g}", f"Elektro {g}", 5, (f"H-LU-{g}",), ("LE",), "Elektro", f"H-{g}")

    # BA2 Wellenhaus: starts when the Hügelhaus slab crew is free
    neu("BA2", "W-BP", "Bodenplatte Wellenhaus", 10, ("H-BP",), ("BP",), "Rohbau")
    vorher = "W-BP"
    for i, g in enumerate(W_KEYS):
        neu("BA2", f"{g}-RO", f"Kern und Stützen {g[2:]}", 8, (vorher,), ("KW", "ST"), "Rohbau", g)
        neu("BA2", f"{g}-DE", "Freiformdach" if i == len(W_KEYS) - 1 else f"Freiformdecke über {g[2:]}",
            14, (f"{g}-RO",), ("DE-F",), "Rohbau", g)
        vorher = f"{g}-DE"
    neu("BA2", "W-AB", "Dämmung und Abdichtung", 6, (vorher,), ("DA-AB",), "Dach", W_KEYS[-1])
    for i, g in enumerate(W_KEYS):
        unten = (f"{W_KEYS[i - 1]}-FB",) if i else ()
        neu("BA2", f"{g}-FB", f"Fassadenbänder {g[2:]}", 8, (f"{g}-DE", *unten), ("FB",), "Bekleidung", g)
        neu("BA2", f"{g}-GF", f"Glasfassade {g[2:]}", 9, (f"{g}-FB",), ("GF",), "Fassade", g)
        neu("BA2", f"{g}-LU", f"Lüftung {g[2:]}", 6, (f"{g}-GF",), ("LU",), "Lüftung", g)
        neu("BA2", f"{g}-EL", f"Elektro {g[2:]}", 4, (f"{g}-LU",), ("LE",), "Elektro", g)

    # BA3 Schalenhaus: starts when the Wellenhaus slab crew is free
    neu("BA3", "S-BP", "Podium und Bodenplatte", 14, ("W-BP",), ("BP",), "Rohbau")
    neu("BA3", "S-RO", "Kerne", 10, ("S-BP",), ("KW",), "Rohbau", "S-EG")
    neu("BA3", "S-RA", "Zuschauerränge", 15, ("S-RO",), ("RA",), "Rohbau", "S-EG")
    neu("BA3", "S-SC", "Schalen betonieren", 35, ("S-RO",), ("SC",), "Schalenbau", "S-EG")
    neu("BA3", "S-GF", "Glasfronten", 14, ("S-SC",), ("GF",), "Fassade", "S-EG")
    neu("BA3", "S-LU", "Lüftung Saal", 12, ("S-GF", "S-RA"), ("LU",), "Lüftung", "S-EG")
    neu("BA3", "S-EL", "Elektro Saal", 8, ("S-LU",), ("LE",), "Elektro", "S-EG")

    reihenfolge = ["Rohbau", "Schalenbau", "Dach", "Fassade", "Bekleidung", "Lüftung", "Elektro"]
    return sorted(v, key=lambda x: (x.gruppe or "", reihenfolge.index(x.gewerk)))


VORGAENGE = _vorgaenge()

# --- Model -------------------------------------------------------------------------


def _rechteck_kante(b, x0, y0, x1, y1, z, hoehe, key, g, ba, dicke=0.07, laenge_max=4.0, innen=0.0):
    """Glass or band segments around a rectangle, counter-clockwise, at most laenge_max long."""
    ecken = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    seiten = ["Süd", "Ost", "Nord", "West"]
    for k in range(4):
        (ax, ay), (bx, by) = ecken[k], ecken[(k + 1) % 4]
        laenge = math.hypot(bx - ax, by - ay)
        n = max(1, math.ceil(laenge / laenge_max))
        winkel = math.degrees(math.atan2(by - ay, bx - ax))
        for i in range(n):
            sx, sy = ax + (bx - ax) * i / n, ay + (by - ay) * i / n
            b.element(key, f"{BAUTEILE[key][2].split(',')[0]} {seiten[k]} {i + 1}", g,
                      matrix(sx, sy, z, winkel) @ matrix(0, innen, 0), b.box(laenge / n, hoehe, dicke),
                      Bauabschnitt=ba, Seite=seiten[k])


def _huegelhaus(b):
    ba = "BA1"
    rect = lambda w, h: [(0.0, 0.0), (w, 0.0), (w, h), (0.0, h)]  # noqa: E731
    b.element("BP", "Bodenplatte Hügelhaus", "H-EG", matrix(6, 3, -0.5), b.platte(rect(36, 14), 0.5), Bauabschnitt=ba)
    kerne = [(8.0, 5.0, 13.0, 10.0), (35.0, 10.0, 40.0, 15.0)]
    for g, z, h in (("H-EG", 0.0, H_EG_HOEHE), ("H-OG", H_EG_HOEHE + 0.4, H_OG_HOEHE)):
        stuetzen = ([(x, y) for x in (16, 22, 28) for y in (7, 13)] if g == "H-EG"
                    else [(x, y) for x in (4, 12, 20, 28, 36, 44) for y in (2.5, 17.5)])
        for i, (x, y) in enumerate(stuetzen, 1):
            b.element("ST", f"Stütze {g} {i}", g, matrix(x - 0.25, y - 0.25, z), b.box(0.5, h, 0.5), Bauabschnitt=ba)
        for k, (x0, y0, x1, y1) in enumerate(kerne, 1):
            for name, m, laenge in (("S", matrix(x0, y0, z), x1 - x0), ("N", matrix(x1, y1, z, 180), x1 - x0),
                                    ("O", matrix(x1, y0 + 0.3, z, 90), y1 - y0 - 0.6),
                                    ("W", matrix(x0, y1 - 0.3, z, 270), y1 - y0 - 0.6)):
                b.element("KW", f"Kernwand {g} K{k}-{name}", g, m, b.box(laenge, h, 0.3), Bauabschnitt=ba)
    # glazed ground floor, set back under the cantilever
    _rechteck_kante(b, 6.3, 3.3, 41.7, 16.7, 0.0, H_EG_HOEHE - 0.05, "GF", "H-EG", ba)
    # cantilevering slab, Corten soffit (only where it overhangs) and Corten edge band
    b.element("DE", "Decke über EG", "H-EG", matrix(0, 0, H_EG_HOEHE), b.platte(rect(48, 20), 0.4), Bauabschnitt=ba)
    for name, (x, y, w, h) in {"Süd": (0, 0, 48, 3), "Nord": (0, 17, 48, 3),
                               "West": (0, 3, 6, 14), "Ost": (42, 3, 6, 14)}.items():
        b.element("US", f"Untersicht {name}", "H-EG", matrix(x, y, H_EG_HOEHE - 0.05), b.platte(rect(w, h), 0.05),
                  Bauabschnitt=ba, Seite=name)
    _rechteck_kante(b, 0.0, 0.0, 48.0, 20.0, H_EG_HOEHE - 0.3, 0.75, "CB", "H-EG", ba, dicke=0.06, laenge_max=8.0,
                    innen=-0.06)
    # glass box upstairs, roof slab, waterproofing, mound, upper Corten band
    z_og = H_EG_HOEHE + 0.4
    _rechteck_kante(b, 0.2, 0.2, 47.8, 19.8, z_og, H_OG_HOEHE, "GF", "H-OG", ba)
    z_da = z_og + H_OG_HOEHE
    b.element("DA", "Dachdecke Hügelhaus", "H-OG", matrix(0, 0, z_da), b.platte(rect(48, 20), 0.4), Bauabschnitt=ba)
    _rechteck_kante(b, 0.0, 0.0, 48.0, 20.0, z_da - 0.1, 0.75, "CB", "H-OG", ba, dicke=0.06, laenge_max=8.0,
                    innen=-0.06)
    b.element("DA-AB", "Dachabdichtung Hügelhaus", "H-OG", matrix(0, 0, z_da + 0.4), b.platte(rect(48, 20), 0.15),
              Bauabschnitt=ba)
    verts, faces = formen.huegel(46, 18, 4.0, 28, 10, 13, 6.5)
    b.element("GD", "Gründach-Hügel", "H-OG", matrix(1, 1, z_da + 0.55), b.netz(verts, faces), Bauabschnitt=ba)
    # services
    for g, z, x0, laenge in (("H-EG", 3.6, 9.0, 30.0), ("H-OG", z_og + 3.7, 2.0, 44.0)):
        b.element("LU", f"Luftkanal {g}", g, matrix(x0, 10.5, z), b.box(laenge, 0.5, 1.0), Bauabschnitt=ba)
        for i, (x, y) in enumerate([(x, y) for x in (14, 20, 26, 32) for y in (6.5, 14.5)], 1):
            b.element("LE", f"Leuchte {g} {i}", g, matrix(x - 0.3, y - 0.3, z + 0.1), b.box(0.6, 0.3, 0.6),
                      Bauabschnitt=ba)


def _wellenhaus(b, cx=80.0, cy=10.0):
    ba = "BA2"
    umrisse = [formen.welle(15 + 1.3 * s, 10.5 + 0.8 * s, 0.13, 3, 0.6 * s, 14 * s) for s in range(len(W_KEYS))]
    b.element("BP", "Bodenplatte Wellenhaus", "W-EG", matrix(cx, cy, -0.5),
              b.platte(formen.skaliert(umrisse[0], 0.9), 0.5), Bauabschnitt=ba)
    stuetzen = [(cx + 9.0 * math.cos(2 * math.pi * i / 8), cy + 6.2 * math.sin(2 * math.pi * i / 8)) for i in range(8)]
    for s, g in enumerate(W_KEYS):
        z = s * W_GESCHOSS
        umriss, glas = umrisse[s], formen.skaliert(umrisse[s], 0.86)
        for k, (x0, y0, x1, y1) in enumerate([(cx - 3.5, cy - 3.5, cx + 3.5, cy + 3.5)], 1):
            for name, m, laenge in (("S", matrix(x0, y0, z), 7.0), ("N", matrix(x1, y1, z, 180), 7.0),
                                    ("O", matrix(x1, y0 + 0.3, z, 90), 6.4), ("W", matrix(x0, y1 - 0.3, z, 270), 6.4)):
                b.element("KW", f"Kernwand {g}-{name}", g, m, b.box(laenge, W_LICHT, 0.3), Bauabschnitt=ba)
        for i, (x, y) in enumerate(stuetzen, 1):
            b.element("ST", f"Stütze {g} {i}", g, matrix(x - 0.25, y - 0.25, z), b.box(0.5, W_LICHT, 0.5),
                      Bauabschnitt=ba)
        # recessed glazing between the bands
        glas_hoehe = W_LICHT - 0.85  # up to the underside of the band
        for i, ((px, py), laenge, winkel) in enumerate(formen.segmente(glas), 1):
            b.element("GF", f"Glas {g} {i}", g, matrix(cx + px, cy + py, z, winkel), b.box(laenge, glas_hoehe, 0.07),
                      Bauabschnitt=ba, Seite=formen.seite(px, py))
        # free-form slab above, and the thick white band on its edge
        b.element("DE-F", f"Freiformdecke {g}", g, matrix(cx, cy, z + W_LICHT), b.platte(umriss, 0.35),
                  Bauabschnitt=ba)
        for i, ((px, py), laenge, winkel) in enumerate(formen.segmente(umriss), 1):
            b.element("FB", f"Band {g} {i}", g, matrix(cx + px, cy + py, z + W_LICHT - 0.85, winkel),
                      b.box(laenge, 1.2, 0.3), Bauabschnitt=ba, Seite=formen.seite(px, py))
        # services
        b.element("LU", f"Luftkanal {g}", g, matrix(cx - 11, cy + 4.2, z + 3.0), b.box(22, 0.5, 1.0), Bauabschnitt=ba)
        for i, (x, y) in enumerate([(cx + dx, cy + dy) for dx in (-8, 8) for dy in (-6, 0, 6)], 1):
            b.element("LE", f"Leuchte {g} {i}", g, matrix(x - 0.3, y - 0.3, z + 3.2), b.box(0.6, 0.3, 0.6),
                      Bauabschnitt=ba)
    oben = len(W_KEYS) * W_GESCHOSS - W_GESCHOSS + W_LICHT + 0.35
    b.element("DA-AB", "Dachabdichtung Wellenhaus", W_KEYS[-1], matrix(cx, cy, oben),
              b.platte(formen.skaliert(umrisse[-1], 0.97), 0.15), Bauabschnitt=ba)


def _schalenhaus(b):
    ba = "BA3"
    rect = lambda w, h: [(0.0, 0.0), (w, 0.0), (w, h), (0.0, h)]  # noqa: E731
    b.element("BP", "Podium Schalenhaus", "S-EG", matrix(106, -12, -0.6), b.platte(rect(62, 44), 0.6), Bauabschnitt=ba)
    for k, (x0, y0) in enumerate([(120.0, 22.0), (135.0, 22.0)], 1):
        x1, y1 = x0 + 5, y0 + 4
        for name, m, laenge in (("S", matrix(x0, y0, 0), 5.0), ("N", matrix(x1, y1, 0, 180), 5.0),
                                ("O", matrix(x1, y0 + 0.3, 0, 90), 3.4), ("W", matrix(x0, y1 - 0.3, 0, 270), 3.4)):
            b.element("KW", f"Kernwand K{k}-{name}", "S-EG", m, b.box(laenge, 4.5, 0.3), Bauabschnitt=ba)
    for i in range(7):  # seating tiers rising to the north
        b.element("RA", f"Rang {i + 1}", "S-EG", matrix(116, 6 + 2.0 * i, 0), b.box(28, 0.5 * (i + 1), 2.0),
                  Bauabschnitt=ba)
    schalen = [  # centre, radii, azimuth range (open side), glass front
        ("Große Schale", (130.0, 10.0), (24.0, 19.0, 17.0), (-20.0, 200.0), (200.0, 340.0, 9.0)),
        ("Kleine Schale", (153.0, 14.0), (13.0, 11.0, 12.0), (40.0, 320.0), (-40.0, 40.0, 6.5)),
    ]
    for name, (sx, sy), (rx, ry, rz), (az0, az1), (g0, g1, gh) in schalen:
        verts, faces = formen.schale(rx, ry, rz, 0.30, az0, az1)
        b.element("SC", name, "S-EG", matrix(sx, sy, 0), b.netz(verts, faces), Bauabschnitt=ba)
        n = 12 if rx > 20 else 8
        pts = [((rx - 1.0) * math.cos(math.radians(g0 + (g1 - g0) * i / n)),
                (ry - 1.0) * math.sin(math.radians(g0 + (g1 - g0) * i / n))) for i in range(n + 1)]
        for i in range(n):
            (ax, ay), (bx, by) = pts[i], pts[i + 1]
            laenge, winkel = math.hypot(bx - ax, by - ay), math.degrees(math.atan2(by - ay, bx - ax))
            b.element("GF", f"Glasfront {name} {i + 1}", "S-EG", matrix(sx + ax, sy + ay, 0, winkel),
                      b.box(laenge, gh, 0.07), Bauabschnitt=ba, Seite=formen.seite(ax, ay))
    for y in (0.0, 15.0):
        b.element("LU", f"Luftkanal Saal {y:g}", "S-EG", matrix(118, y, 7.5), b.box(24, 0.5, 1.0), Bauabschnitt=ba)
    for i, (x, y) in enumerate([(x, y) for x in (118, 124, 130, 136, 142) for y in (3, 12)], 1):
        b.element("LE", f"Pendelleuchte {i}", "S-EG", matrix(x - 0.3, y - 0.3, 7.0), b.box(0.6, 0.4, 0.6),
                  Bauabschnitt=ba)


def build():
    b = Builder(PROJEKT_NAME, "Kulturcampus", GESCHOSSE, BAUTEILE, FARBEN)
    _huegelhaus(b)
    _wellenhaus(b)
    _schalenhaus(b)
    return b.fertig()
