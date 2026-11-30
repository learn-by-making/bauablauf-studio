"""Demo "Bürohaus Am Eichenhain": storey-by-storey interior fit-out of an office
building with a hung glass curtain wall. Everything is fictional.

Four storeys, 36 × 18 m, concrete frame and two cores. Per storey:

    18.0 ┌──────────┬─core W─┬──────┬──────┬─core O─┬──────────┐
         │Besprech. │  WC    │ Open │ Open │  WC    │ Büro NO  │   north
   10.25 ├──────────┴────────┴──────┴──────┴────────┴──────────┤
         │  corridor: duct, sprinkler main, cable tray above   │
    7.75 ├────┬────┬────┬────┬────┬────┬────┬────┬────┬────────┤
         │    │    │    │ 10 cell offices, 3.6 m │    │        │   south
     0.0 └────┴────┴────┴────┴────┴────┴────┴────┴────┴────────┘
         0               BA1 West │ BA2 Ost                   36

Suspended ceilings at 2.75 m hide the services in the ceiling void (2.80–3.30 m):
branch ducts to every room, sprinkler branches, cable trays. Below the ceiling:
diffusers, sprinkler heads, lights.
"""

from __future__ import annotations

from datetime import date

from ..modell import Builder, matrix
from ..projekt import Anteil, Los, Position, Vorgang

PROJEKT_NAME = "Bürohaus Am Eichenhain (fiktiv)"
BIETER = "Ausbau Eichenhain GmbH (fiktiv)"
BAUBEGINN = date(2027, 3, 1)
DATEINAME = "Buerohaus_Eichenhain"

L, B = 36.0, 18.0
GESCHOSS, WH, DECKE = 3.60, 3.30, 0.30
UD_HOEHE = 2.75  # suspended ceiling (room height)
GESCHOSS_KEYS = ["EG", "1OG", "2OG", "3OG"]
GESCHOSSE = [(k, n, i * GESCHOSS) for i, (k, n) in
             enumerate(zip(GESCHOSS_KEYS, ["Erdgeschoss", "1. Obergeschoss", "2. Obergeschoss", "3. Obergeschoss"]))]
BAUABSCHNITTE = {"BA1": "West", "BA2": "Ost"}

Y_FLUR_S, Y_FLUR_N = 7.75, 10.25  # corridor faces
KERNE = {"West": (6.4, 11.6), "Ost": (24.4, 29.6)}  # x ranges, from the corridor to the north façade
STUETZEN_X = [0.6, 10.8, 18.0, 25.2, 35.4]
STUETZEN_Y = [0.6, 9.0, 17.4]
FASSADE_ABSTAND, RASTER = 0.30, 3.6  # curtain wall plane outside the slab edge, panel width

FARBEN = {
    "Beton": (0.62, 0.63, 0.64),
    "Glas": (0.45, 0.62, 0.70),
    "Pfosten": (0.25, 0.27, 0.30),
    "Dach": (0.30, 0.31, 0.33),
    "Trockenbau": (0.78, 0.77, 0.73),
    "Estrich": (0.66, 0.62, 0.55),
    "Teppich": (0.42, 0.46, 0.58),
    "Linoleum": (0.62, 0.50, 0.38),
    "Fliesen": (0.42, 0.72, 0.74),
    "Unterdecke": (0.93, 0.93, 0.96),
    "Wandfarbe": (0.98, 0.92, 0.74),
    "Tür": (0.58, 0.39, 0.24),
    "Lüftung": (0.20, 0.62, 0.55),
    "Sprinkler": (0.86, 0.16, 0.16),
    "Elektro": (0.95, 0.75, 0.15),
    "Leuchte": (0.99, 0.98, 0.80),
    "Sanitär": (0.96, 0.96, 0.98),
}

BAUTEILE = {
    "BP": ("IfcSlab", "BASESLAB", "Bodenplatte C30/37, d=40 cm", "Beton"),
    "ST": ("IfcColumn", "COLUMN", "Stütze C35/45, 40/40 cm", "Beton"),
    "KW": ("IfcWall", "SHEAR", "Kernwand C30/37, d=25 cm", "Beton"),
    "DE": ("IfcSlab", "FLOOR", "Flachdecke C30/37, d=30 cm", "Beton"),
    "DA": ("IfcSlab", "ROOF", "Dachdecke C30/37, d=30 cm", "Beton"),
    "DA-AB": ("IfcCovering", "ROOFING", "Flachdach Dämmung + Abdichtung", "Dach"),
    "GL": ("IfcPlate", "CURTAIN_PANEL", "Vorgehängte Glasfassade, Isolierglas", "Glas"),
    "PF": ("IfcMember", "MULLION", "Fassadenpfosten Aluminium 60/150", "Pfosten"),
    "TW": ("IfcWall", "PARTITIONING", "Metallständerwand 100 mm", "Trockenbau"),
    "FW": ("IfcWall", "PARTITIONING", "Flurwand Metallständer 125 mm", "Trockenbau"),
    "UD": ("IfcCovering", "CEILING", "Abhangdecke Mineralfaser 625 x 625 mm", "Unterdecke"),
    "ES": ("IfcCovering", "FLOORING", "Zementestrich schwimmend, 65 mm", "Estrich"),
    "TE": ("IfcCovering", "FLOORING", "Teppichfliesen", "Teppich"),
    "LI": ("IfcCovering", "FLOORING", "Linoleum 2,5 mm", "Linoleum"),
    "FL": ("IfcCovering", "FLOORING", "Bodenfliesen 30 x 60 cm", "Fliesen"),
    "MA": ("IfcCovering", "CLADDING", "Dispersionsanstrich Wand", "Wandfarbe"),
    "TI": ("IfcDoor", "DOOR", "Innentür 1,01 x 2,135 m", "Tür"),
    "LU-HK": ("IfcDuctSegment", "RIGIDSEGMENT", "Luftkanal 700 x 350 mm", "Lüftung"),
    "LU-AK": ("IfcDuctSegment", "RIGIDSEGMENT", "Luftkanal 300 x 200 mm", "Lüftung"),
    "LU-DA": ("IfcAirTerminal", "DIFFUSER", "Deckendrallauslass 600 x 600 mm", "Lüftung"),
    "SP-R": ("IfcPipeSegment", "RIGIDSEGMENT", "Sprinklerrohr Stahl DN 50/25", "Sprinkler"),
    "SP-K": ("IfcFireSuppressionTerminal", "SPRINKLER", "Sprinklerkopf, hängend", "Sprinkler"),
    "EL-KR": ("IfcCableCarrierSegment", "CABLETRAYSEGMENT", "Kabelrinne 300 x 60 mm", "Elektro"),
    "EL-LE": ("IfcLightFixture", "DIRECTIONSOURCE", "LED-Einbauleuchte 600 x 600 mm", "Leuchte"),
    "WC": ("IfcSanitaryTerminal", "TOILETPAN", "WC wandhängend", "Sanitär"),
}

# --- LV ----------------------------------------------------------------------------

LOSE = {
    "1": Los("Rohbauarbeiten", {"01": "Gründung", "02": "Stahlbeton"}),
    "2": Los("Vorgehängte Glasfassade", {"01": "Fassade"}),
    "3": Los("Dachabdichtung", {"01": "Flachdach"}),
    "4": Los("Lüftungsarbeiten", {"01": "Kanäle", "02": "Luftauslässe"}),
    "5": Los("Sprinkler und Sanitär", {"01": "Sprinkler", "02": "Sanitär"}),
    "6": Los("Elektroarbeiten", {"01": "Trassen", "02": "Beleuchtung"}),
    "7": Los("Trockenbau", {"01": "Wände", "02": "Abhangdecken"}),
    "8": Los("Estrich und Bodenbeläge", {"01": "Estrich", "02": "Beläge"}),
    "9": Los("Maler und Türen", {"01": "Malerarbeiten", "02": "Innentüren"}),
}
LOS_KURZ = {"1": "Rohbau", "2": "Fassade", "3": "Dach", "4": "Lueftung", "5": "Sprinkler_Sanitaer",
            "6": "Elektro", "7": "Trockenbau", "8": "Boden", "9": "Maler_Tueren"}


def _p(los, titel, nr, kurz, lang, einheit, schluessel, menge, ep, kg):
    return Position(los, titel, nr, kurz, lang, einheit, (Anteil(schluessel, menge),), ep, None, kg)


POSITIONEN = [
    _p("1", "01", "0010", "Bodenplatte C30/37, d=40 cm", "Stahlbetonbodenplatte, je Bauabschnitt.", "m³", "BP", "NetVolume", 255.0, "322"),
    _p("1", "02", "0010", "Stütze C35/45, 40/40 cm", "Stahlbetonstütze, Höhe bis 3,30 m.", "m³", "ST", "NetVolume", 720.0, "343"),
    _p("1", "02", "0020", "Kernwand C30/37, d=25 cm", "Treppenhaus- und Schachtwand Stahlbeton.", "m²", "KW", "NetSideArea", 150.0, "341"),
    _p("1", "02", "0030", "Flachdecke C30/37, d=30 cm", "Stahlbetonflachdecke je Bauabschnitt.", "m³", "DE", "NetVolume", 335.0, "351"),
    _p("1", "02", "0040", "Dachdecke C30/37, d=30 cm", "Stahlbetondachdecke.", "m³", "DA", "NetVolume", 345.0, "361"),
    _p("2", "01", "0010", "Glasfassade, Isolierglas", "Vorgehängte Elementfassade, Dreifachisolierglas, "
       "geschosshoch, vor der Deckenstirn montiert. Menge: Glasfläche aus dem Modell.", "m²", "GL", "NetArea", 720.0, "337"),
    _p("2", "01", "0020", "Fassadenpfosten Aluminium", "Pfosten 60/150 mm, geschosshoch, je Raster 3,60 m.", "St", "PF", "Anzahl", 380.0, "337"),
    _p("3", "01", "0010", "Flachdach Dämmung und Abdichtung", "Gefälledämmung und zweilagige Abdichtung.", "m²", "DA-AB", "NetArea", 95.0, "363"),
    _p("4", "01", "0010", "Luftkanal 700 x 350 mm", "Flurverteilung, verzinktes Stahlblech.", "m", "LU-HK", "Length", 280.0, "431"),
    _p("4", "01", "0020", "Luftkanal 300 x 200 mm", "Abzweige in die Räume, über der Abhangdecke.", "m", "LU-AK", "Length", 150.0, "431"),
    _p("4", "02", "0010", "Deckendrallauslass 600 x 600 mm", "In die Abhangdecke eingesetzt.", "St", "LU-DA", "Anzahl", 210.0, "431"),
    _p("5", "01", "0010", "Sprinklerrohr Stahl", "Sprinklerleitungen im Deckenhohlraum, Haupt- und Verteilleitungen.", "m", "SP-R", "Length", 95.0, "474"),
    _p("5", "01", "0020", "Sprinklerkopf, hängend", "Sprinklerkopf 68 °C, durch die Abhangdecke geführt.", "St", "SP-K", "Anzahl", 85.0, "474"),
    _p("5", "02", "0010", "WC wandhängend", "WC mit Vorwandelement in den Kernen.", "St", "WC", "Anzahl", 950.0, "412"),
    _p("6", "01", "0010", "Kabelrinne 300 x 60 mm", "Kabelrinne im Flur über der Abhangdecke.", "m", "EL-KR", "Length", 48.0, "444"),
    _p("6", "02", "0010", "LED-Einbauleuchte 600 x 600 mm", "Einbauleuchte für Rasterdecke.", "St", "EL-LE", "Anzahl", 185.0, "445"),
    _p("7", "01", "0010", "Metallständerwand 100 mm", "Bürotrennwand, beidseitig einlagig beplankt.", "m²", "TW", "NetSideArea", 62.0, "342"),
    _p("7", "01", "0020", "Flurwand Metallständer 125 mm", "Flurwand, beidseitig zweilagig beplankt.", "m²", "FW", "NetSideArea", 88.0, "342"),
    _p("7", "02", "0010", "Abhangdecke Mineralfaser 625 x 625", "Rasterdecke, Abhänghöhe 55 cm, revisionierbar.", "m²", "UD", "NetArea", 58.0, "354"),
    _p("8", "01", "0010", "Zementestrich schwimmend, 65 mm", "Zementestrich auf Trittschalldämmung.", "m²", "ES", "NetArea", 30.0, "353"),
    _p("8", "02", "0010", "Teppichfliesen", "Teppichfliesen 50 x 50 cm, Büros und Open Space.", "m²", "TE", "NetArea", 42.0, "353"),
    _p("8", "02", "0020", "Linoleum 2,5 mm", "Linoleum im Flur.", "m²", "LI", "NetArea", 44.0, "353"),
    _p("8", "02", "0030", "Bodenfliesen 30 x 60 cm", "Feinsteinzeug in den WC-Kernen.", "m²", "FL", "NetArea", 82.0, "353"),
    _p("9", "01", "0010", "Dispersionsanstrich Wand", "Anstrich der Trockenbau- und Kernwände raumseitig.", "m²", "MA", "NetArea", 9.5, "345"),
    _p("9", "02", "0010", "Innentür 1,01 x 2,135 m", "Bürotür mit Stahlzarge.", "St", "TI", "Anzahl", 890.0, "344"),
]

# --- Schedule ----------------------------------------------------------------------

GRUPPEN = {ba: f"{ba} {name}" for ba, name in BAUABSCHNITTE.items()}
TGA_GEWERKE = ("Lüftung", "Sprinkler", "Elektro", "Endmontage")
GEWERKGRUPPEN = {
    "Rohbau": "Rohbau", "Dach": "Hülle", "Fassade": "Hülle",
    "Lüftung": "TGA", "Sprinkler": "TGA", "Elektro": "TGA", "Endmontage": "TGA",
    "Trockenbau": "Innenausbau", "Estrich": "Innenausbau", "Abhangdecke": "Innenausbau",
    "Fliesen": "Innenausbau", "Maler": "Innenausbau", "Bodenbelag": "Innenausbau", "Innentüren": "Innenausbau",
}
REIHENFOLGE = ["Rohbau", "Dach", "Fassade", "Lüftung", "Sprinkler", "Elektro", "Trockenbau", "Estrich",
               "Abhangdecke", "Fliesen", "Maler", "Bodenbelag", "Innentüren", "Endmontage"]

# per storey: (code, trade, working days, Bauteilschlüssel, predecessors on the same storey; "AB" = roof)
AUSBAU = [
    ("FA", "Fassade", 4, ("GL", "PF"), ("DE",)),
    ("LU", "Lüftung", 4, ("LU-HK", "LU-AK"), ("FA",)),
    ("SP", "Sprinkler", 3, ("SP-R",), ("FA",)),
    ("EL", "Elektro", 2, ("EL-KR",), ("FA",)),
    ("TB", "Trockenbau", 6, ("TW", "FW"), ("LU", "SP", "EL", "AB")),
    ("ES", "Estrich", 3, ("ES",), ("TB",)),
    ("UD", "Abhangdecke", 4, ("UD",), ("ES",)),
    ("FL", "Fliesen", 2, ("FL",), ("ES",)),
    ("MA", "Maler", 3, ("MA",), ("UD",)),
    ("BB", "Bodenbelag", 3, ("TE", "LI"), ("MA", "FL")),
    ("TI", "Innentüren", 2, ("TI",), ("BB",)),
    ("EM", "Endmontage", 3, ("LU-DA", "SP-K", "EL-LE", "WC"), ("UD",)),
]


def _vorgaenge() -> list[Vorgang]:
    v = [Vorgang("BE", "Baustelleneinrichtung", 5, gewerk="Rohbau", zeile="Baustelle")]
    bas = list(BAUABSCHNITTE)
    oben = GESCHOSS_KEYS[-1]
    for i, ba in enumerate(bas):
        prev = bas[i - 1] if i else None

        def k(code, g=None, b=ba):
            return f"{b}-{code}" + (f"-{g}" if g else "")

        def nach(code, g=None):
            return (k(code, g, prev),) if prev else ()

        def neu(key, name, dauer, vorgaenger, bauteile, gewerk, geschoss=None):
            v.append(Vorgang(key, f"{name} {ba}", dauer, tuple(vorgaenger), bauteile, geschoss, ba,
                             gewerk, ba, f"{ba} · {gewerk}"))

        neu(k("BP"), "Bodenplatte", 6, ("BE", *nach("BP")), ("BP",), "Rohbau")
        for s, g in enumerate(GESCHOSS_KEYS):
            unten = k("BP") if s == 0 else k("DE", GESCHOSS_KEYS[s - 1])
            neu(k("RO", g), f"Stützen und Kerne {g}", 5, (unten, *nach("RO", g)), ("ST", "KW"), "Rohbau", g)
            neu(k("DE", g), "Dachdecke" if g == oben else f"Decke über {g}", 6, (k("RO", g), *nach("DE", g)),
                ("DA",) if g == oben else ("DE",), "Rohbau", g)
        neu(k("AB"), "Dachabdichtung", 4, (k("DE", oben), *nach("AB")), ("DA-AB",), "Dach")
        for code, gewerk, dauer, bauteile, vor in AUSBAU:
            for s, g in enumerate(GESCHOSS_KEYS):
                vorher = tuple(k(c) if c == "AB" else k(c, g) for c in vor)
                darunter = (k(code, GESCHOSS_KEYS[s - 1]),) if s else ()
                neu(k(code, g), f"{gewerk} {g}", dauer, (*vorher, *darunter, *nach(code, g)), bauteile, gewerk, g)
    return sorted(v, key=lambda x: (x.gruppe or "", REIHENFOLGE.index(x.gewerk)))


VORGAENGE = _vorgaenge()

# --- Model -------------------------------------------------------------------------


def _ba(x: float) -> str:
    return "BA1" if x < 18.0 else "BA2"


def _rechteck(x0, y0, x1, y1):
    return [(0.0, 0.0), (x1 - x0, 0.0), (x1 - x0, y1 - y0), (0.0, y1 - y0)]


def _im_kern(x: float, y: float, rand: float = 0.0) -> bool:
    return y >= Y_FLUR_N - rand and any(x0 - rand <= x <= x1 + rand for x0, x1 in KERNE.values())


def _anstrich(b, nr, g, z, x0, y0, x1, y1, seiten):
    """Paint on the room faces that are walls (not on the glass façade)."""
    for seite in seiten:
        m, laenge = {"S": (matrix(x0, y0, z), x1 - x0), "O": (matrix(x1, y0, z, 90), y1 - y0),
                     "N": (matrix(x1, y1, z, 180), x1 - x0), "W": (matrix(x0, y1, z, 270), y1 - y0)}[seite]
        b.element("MA", f"Anstrich {nr} {seite}", g, m, b.box(laenge, UD_HOEHE, 0.005), Bauabschnitt=_ba((x0 + x1) / 2),
                  Schnitt="sichtbar")


def _raum(b, nr, name, g, z, x0, y0, x1, y1, belag, seiten, decke=True):
    ba = _ba((x0 + x1) / 2)
    b.raum(nr, name, g, x0, y0, x1, y1, UD_HOEHE, Bauabschnitt=ba,
           BelagBoden={"TE": "Teppich", "LI": "Linoleum", "FL": "Fliesen"}[belag],
           Wand="Anstrich", Decke="Abhangdecke" if decke else "Sichtbeton",
           Sockel="Holz" if belag == "TE" else "Linoleum" if belag == "LI" else "Fliesensockel",
           Nutzungsart="Verkehrsfläche" if belag == "LI" else "Sanitär" if belag == "FL" else "Büro")
    flaeche = _rechteck(x0, y0, x1, y1)
    b.element("ES", f"Estrich {nr}", g, matrix(x0, y0, z), b.platte(flaeche, 0.065), Bauabschnitt=ba)
    b.element(belag, f"Belag {nr}", g, matrix(x0, y0, z + 0.065), b.platte(flaeche, 0.01), Bauabschnitt=ba)
    if decke:
        b.element("UD", f"Abhangdecke {nr}", g, matrix(x0, y0, z + UD_HOEHE), b.platte(flaeche, 0.02), Bauabschnitt=ba)
    _anstrich(b, nr, g, z, x0, y0, x1, y1, seiten)


def _klein(b, key, name, g, x, y, z, w=0.6, h=0.05, t=0.6):
    """Small fixture centred on (x, y), from height z."""
    return b.element(key, name, g, matrix(x - w / 2, y - t / 2, z), b.box(w, h, t), Bauabschnitt=_ba(x))


def build():
    b = Builder(PROJEKT_NAME, "Bürohaus Eichenhain", GESCHOSSE, BAUTEILE, FARBEN)
    for ba, x0 in (("BA1", 0.0), ("BA2", 18.0)):
        b.element("BP", f"Bodenplatte {ba}", "EG", matrix(x0, 0, -0.40), b.platte(_rechteck(0, 0, 18, B), 0.40),
                  Bauabschnitt=ba)
    nord_x = [1.8 + RASTER * k for k in range(10) if not _im_kern(1.8 + RASTER * k, 12.0, 0.3)]

    for s, (g, _name, z) in enumerate(GESCHOSSE):
        oben = s == len(GESCHOSSE) - 1
        nr = lambda i: f"{s}.{i:02d}"  # noqa: E731
        # --- Shell: columns, cores, slab
        for cx in STUETZEN_X:
            for cy in STUETZEN_Y:
                if not _im_kern(cx, cy):
                    b.element("ST", f"Stütze {cx:g}/{cy:g} {g}", g, matrix(cx - 0.2, cy - 0.2, z), b.box(0.4, WH, 0.4),
                              Bauabschnitt=_ba(cx))
        for kern, (x0, x1) in KERNE.items():
            y0, y1, t = Y_FLUR_N, B, 0.25
            ba = _ba((x0 + x1) / 2)
            m_s = matrix(x0, y0, z)
            sw = b.element("KW", f"Kernwand {kern} S {g}", g, m_s, b.box(x1 - x0, WH, t), Bauabschnitt=ba)
            b.opening(sw, m_s, t, (x1 - x0) / 2 - 0.505, 0.0, 1.01, 2.135, "TI", f"Tür Kern {kern} {g}", g, Bauabschnitt=ba)
            for name, m, laenge in (("N", matrix(x1, y1, z, 180), x1 - x0),
                                    ("W", matrix(x0, y1 - t, z, 270), y1 - y0 - 2 * t),
                                    ("O", matrix(x1, y0 + t, z, 90), y1 - y0 - 2 * t)):
                b.element("KW", f"Kernwand {kern} {name} {g}", g, m, b.box(laenge, WH, t), Bauabschnitt=ba)
            # WC core: tiles on screed, two WCs
            b.raum(f"{s}.K{kern[0]}", f"WC/Treppe {kern}", g, x0 + t, y0 + t, x1 - t, y1 - t, WH, Bauabschnitt=ba,
                   BelagBoden="Fliesen", Wand="Anstrich", Decke="Sichtbeton", Sockel="Fliesensockel", Nutzungsart="Sanitär")
            fl = _rechteck(x0 + t, y0 + t, x1 - t, y1 - t)
            b.element("ES", f"Estrich Kern {kern} {g}", g, matrix(x0 + t, y0 + t, z), b.platte(fl, 0.065), Bauabschnitt=ba)
            b.element("FL", f"Fliesen Kern {kern} {g}", g, matrix(x0 + t, y0 + t, z + 0.065), b.platte(fl, 0.02),
                      Bauabschnitt=ba)
            for i in range(2):
                b.element("WC", f"WC {kern} {i + 1} {g}", g, matrix(x0 + 0.8 + 1.2 * i, y1 - t - 0.7, z),
                          b.box(0.4, 0.4, 0.7), Bauabschnitt=ba)
        for ba, x0 in (("BA1", 0.0), ("BA2", 18.0)):
            b.element("DA" if oben else "DE", f"{'Dachdecke' if oben else 'Decke über ' + g} {ba}", g,
                      matrix(x0, 0, z + WH), b.platte(_rechteck(0, 0, 18, B), DECKE), Bauabschnitt=ba)
            if oben:
                b.element("DA-AB", f"Dachabdichtung {ba}", g, matrix(x0, 0, z + WH + DECKE),
                          b.platte(_rechteck(0, 0, 18, B), 0.20), Bauabschnitt=ba)

        # --- Hung curtain wall: storey-high glass panels and mullions outside the slab edge
        hoehe = GESCHOSS + (0.5 if oben else 0.0)
        felder = []  # (start x, start y, angle, side) of each 3.6 m panel
        for i in range(10):
            felder.append((RASTER * i, -FASSADE_ABSTAND, 0, "Süd"))
            felder.append((L - RASTER * i, B + FASSADE_ABSTAND, 180, "Nord"))
        for i in range(5):
            felder.append((L + FASSADE_ABSTAND, RASTER * i, 90, "Ost"))
            felder.append((-FASSADE_ABSTAND, B - RASTER * i, 270, "West"))
        for sx, sy, winkel, seite in felder:
            m = matrix(sx, sy, z, winkel)
            mitte = m @ [RASTER / 2, 0, 0, 1]
            b.element("GL", f"Glas {seite} {sx:g}/{sy:g} {g}", g, m, b.box(RASTER, hoehe, 0.03),
                      Bauabschnitt=_ba(mitte[0]), Seite=seite)
            b.element("PF", f"Pfosten {seite} {sx:g}/{sy:g} {g}", g, m @ matrix(-0.03, -0.12, 0), b.box(0.06, hoehe, 0.15),
                      Bauabschnitt=_ba(mitte[0]), Seite=seite)

        # --- Corridor walls with doors, office partitions
        bueros = [(RASTER * k + (0.05 if k else 0), RASTER * (k + 1) - (0.05 if k < 9 else 0)) for k in range(10)]
        for ba, (xa, xb) in (("BA1", (0.0, 18.0)), ("BA2", (18.0, L))):
            m = matrix(xa, Y_FLUR_S - 0.125, z)
            fw = b.element("FW", f"Flurwand Süd {ba} {g}", g, m, b.box(xb - xa, WH, 0.125), Bauabschnitt=ba,
                           Schnitt="sichtbar")
            for i, (a, e) in enumerate(bueros):
                xc = (a + e) / 2
                if xa <= xc < xb:
                    b.opening(fw, m, 0.125, xc - 0.505 - xa, 0.0, 1.01, 2.135, "TI", f"Tür {nr(i + 1)}", g,
                              Bauabschnitt=ba)
        for k in range(1, 10):
            x = RASTER * k
            b.element("TW", f"Trennwand {x:g} {g}", g, matrix(x + 0.05, 0.0, z, 90), b.box(Y_FLUR_S - 0.125, WH, 0.10),
                      Bauabschnitt=_ba(x), Schnitt="sichtbar")
        nord_raeume = [("Besprechung", 0.0, 6.4), ("Open Space West", 11.6, 17.95), ("Open Space Ost", 18.05, 24.4),
                       ("Büro Nordost", 29.6, L)]
        for name, xa, xb in nord_raeume:
            ba = _ba((xa + xb) / 2)
            m = matrix(xa, Y_FLUR_N, z)
            fw = b.element("FW", f"Flurwand {name} {g}", g, m, b.box(xb - xa, WH, 0.125), Bauabschnitt=ba,
                           Schnitt="sichtbar")
            b.opening(fw, m, 0.125, (xb - xa) / 2 - 0.505, 0.0, 1.01, 2.135, "TI", f"Tür {name} {g}", g, Bauabschnitt=ba)
        b.element("TW", f"Trennwand Open Space {g}", g, matrix(18.05, Y_FLUR_N + 0.125, z, 90),
                  b.box(B - Y_FLUR_N - 0.125, WH, 0.10), Bauabschnitt="BA2", Schnitt="sichtbar")

        # --- Rooms with floor build-up, suspended ceiling, paint
        for i, (a, e) in enumerate(bueros):
            seiten = ("N",) + (("W",) if i else ()) + (("O",) if i < 9 else ())
            _raum(b, nr(i + 1), f"Büro {i + 1}", g, z, a, 0.0, e, Y_FLUR_S - 0.125, "TE", seiten)
        for ba, (xa, xb) in (("BA1", (0.0, 18.0)), ("BA2", (18.0, L))):
            _raum(b, f"{s}.F{ba[-1]}", f"Flur {BAUABSCHNITTE[ba]}", g, z, xa, Y_FLUR_S, xb, Y_FLUR_N, "LI", ("S", "N"))
        for j, (name, xa, xb) in enumerate(nord_raeume):
            seiten = ("S",) + (("W",) if xa > 0 else ()) + (("O",) if xb < L else ())
            _raum(b, f"{s}.N{j + 1}", name, g, z, xa, Y_FLUR_N + 0.125, xb, B, "TE", seiten)

        # --- Services in the ceiling void (2.80–3.30 m) and below the ceiling
        for ba, (xa, xb) in (("BA1", (0.3, 18.0)), ("BA2", (18.0, L - 0.3))):
            b.system("Lüftung", b.element("LU-HK", f"Luftkanal Flur {ba} {g}", g, matrix(xa, 7.9, z + 2.85),
                                          b.box(xb - xa, 0.35, 0.70), Bauabschnitt=ba))
            b.system("Sprinkler", b.element("SP-R", f"Sprinkler Hauptleitung {ba} {g}", g, matrix(xa, 9.95, z + 3.22),
                                            b.box(xb - xa, 0.08, 0.08), Bauabschnitt=ba))
            b.system("Elektro", b.element("EL-KR", f"Kabelrinne {ba} {g}", g, matrix(xa, 9.4, z + 3.05),
                                          b.box(xb - xa, 0.06, 0.30), Bauabschnitt=ba))
        for i, (a, e) in enumerate(bueros):  # south: branch duct, sprinkler branch, fixtures per office
            xc = (a + e) / 2
            b.system("Lüftung", b.element("LU-AK", f"Abzweig {nr(i + 1)}", g, matrix(xc - 0.15, 7.9, z + 2.95, 270),
                                          b.box(5.4, 0.20, 0.30), Bauabschnitt=_ba(xc)))
            b.system("Sprinkler", b.element("SP-R", f"Sprinkler {nr(i + 1)}", g, matrix(xc + 0.86, 9.95, z + 3.22, 270),
                                            b.box(8.9, 0.05, 0.05), Bauabschnitt=_ba(xc)))
            b.system("Lüftung", _klein(b, "LU-DA", f"Auslass {nr(i + 1)}", g, xc, 2.5, z + UD_HOEHE - 0.03, h=0.03))
            for y in (2.2, 5.6):
                b.system("Sprinkler", _klein(b, "SP-K", f"Sprinklerkopf {nr(i + 1)}/{y:g}", g, xc + 0.9, y,
                                             z + UD_HOEHE - 0.10, w=0.08, h=0.13, t=0.08))
                b.system("Elektro", _klein(b, "EL-LE", f"Leuchte {nr(i + 1)}/{y:g}", g, xc - 0.6, y + 0.3,
                                           z + UD_HOEHE - 0.05))
        for x in nord_x:  # north: same pattern into meeting room, open space and office
            b.system("Lüftung", b.element("LU-AK", f"Abzweig Nord {x:g} {g}", g, matrix(x + 0.15, 8.6, z + 2.95, 90),
                                          b.box(7.0, 0.20, 0.30), Bauabschnitt=_ba(x)))
            b.system("Sprinkler", b.element("SP-R", f"Sprinkler Nord {x:g} {g}", g, matrix(x + 0.94, 10.03, z + 3.22, 90),
                                            b.box(7.0, 0.05, 0.05), Bauabschnitt=_ba(x)))
            b.system("Lüftung", _klein(b, "LU-DA", f"Auslass Nord {x:g} {g}", g, x, 15.0, z + UD_HOEHE - 0.03, h=0.03))
            for y in (12.6, 16.0):
                b.system("Sprinkler", _klein(b, "SP-K", f"Sprinklerkopf Nord {x:g}/{y:g} {g}", g, x + 0.9, y,
                                             z + UD_HOEHE - 0.10, w=0.08, h=0.13, t=0.08))
                b.system("Elektro", _klein(b, "EL-LE", f"Leuchte Nord {x:g}/{y:g} {g}", g, x - 0.6, y - 0.3,
                                           z + UD_HOEHE - 0.05))
        for i in range(10):  # corridor lights
            b.system("Elektro", _klein(b, "EL-LE", f"Leuchte Flur {i + 1} {g}", g, 1.8 + RASTER * i, 9.0 + 0.6,
                                       z + UD_HOEHE - 0.05))
    return b.fertig()
