"""Demo "Praxishaus Am Rosengarten": a clean, mid-sized example with complete
interior fit-out. Three storeys of medical practice rooms, two construction
sections (west/east), rooms as IfcSpace with finishes. Everything is fictional.

Plan per storey (metres, y = north):

    13.7 ┌WC─┬────┬────┬────┬core┬────┬────┬────┬─WC┐
         │   │    │    │    │ ▒▒ │    │    │    │   │   north rooms
     7.9 ├───┴─┬──┴────┴────┴─┬──┴────┴────┴────┴───┤
         │        corridor (suspended ceiling)       │
     6.0 ├────┬────┬────┬────┼────┬────┬────┬────┬───┤
         │    │    │    │    │    │    │    │    │   │   south rooms
     0.0 └────┴────┴────┴────┴────┴────┴────┴────┴───┘
         0          BA1 West │ BA2 Ost           28
"""

from __future__ import annotations

from datetime import date

from ..modell import Builder, matrix
from ..projekt import Anteil, Los, Position, Vorgang

PROJEKT_NAME = "Praxishaus Am Rosengarten (fiktiv)"
BIETER = "Bau Rosengarten GmbH (fiktiv)"
BAUBEGINN = date(2027, 3, 1)  # a Monday
DATEINAME = "Praxishaus_Rosengarten"

L, B = 28.0, 14.0
AW = 0.30  # exterior wall
WH = 3.00  # clear storey height
DECKE = 0.25
GESCHOSS = WH + DECKE
GESCHOSS_KEYS = ["EG", "1OG", "2OG"]
GESCHOSSE = [(k, n, i * GESCHOSS) for i, (k, n) in
             enumerate(zip(GESCHOSS_KEYS, ["Erdgeschoss", "1. Obergeschoss", "2. Obergeschoss"]))]
BAUABSCHNITTE = {"BA1": "West", "BA2": "Ost"}

Y_SUED, Y_FLUR_S, Y_FLUR_N, Y_NORD = 5.9, 6.025, 7.775, 7.9  # wall faces
SUED_ACHSEN = [AW] + [AW + 3.425 * i for i in range(1, 8)] + [L - AW]
NORD_ACHSEN = [AW, 3.0, 6.4, 9.8, 12.5, 15.5, 18.2, 21.6, 25.0, L - AW]
KERN = (12.5, 15.5)  # x range of the stair core on the north side

SUED_RAEUME = ["Empfang", "Wartezimmer", "Behandlung 1", "Behandlung 2", "Behandlung 3",
               "Behandlung 4", "Labor", "Büro"]
NORD_RAEUME = ["WC Damen", "Sozialraum", "Lager", "Technik", None, "Behandlung 5", "Röntgen",
               "Praxisleitung", "WC Herren"]  # None = core

FARBEN = {
    "Beton": (0.62, 0.63, 0.64),
    "Kalksandstein": (0.86, 0.84, 0.78),
    "Dach": (0.30, 0.31, 0.33),
    "Fenster": (0.50, 0.68, 0.82),
    "Trockenbau": (0.78, 0.77, 0.73),
    "Estrich": (0.66, 0.62, 0.55),
    "Linoleum": (0.33, 0.47, 0.62),
    "Fliesen": (0.42, 0.72, 0.74),
    "Unterdecke": (0.80, 0.78, 0.92),
    "Wandfarbe": (0.98, 0.91, 0.70),
    "Tür": (0.58, 0.39, 0.24),
    "Heizung": (0.80, 0.25, 0.22),
    "Sanitär": (0.96, 0.96, 0.98),
    "Leuchte": (0.99, 0.98, 0.80),
}

# Bauteilschlüssel → (IFC class, predefined type, description, colour)
BAUTEILE = {
    "BP": ("IfcSlab", "BASESLAB", "Bodenplatte C25/30, d=30 cm", "Beton"),
    "AW": ("IfcWall", "SOLIDWALL", "Außenwand KS, d=30 cm", "Kalksandstein"),
    "KW": ("IfcWall", "SHEAR", "Treppenhauswand Stahlbeton, d=25 cm", "Beton"),
    "DE": ("IfcSlab", "FLOOR", "Geschossdecke C25/30, d=25 cm", "Beton"),
    "DA": ("IfcSlab", "ROOF", "Dachdecke C25/30, d=25 cm", "Beton"),
    "DA-AB": ("IfcCovering", "ROOFING", "Flachdach Dämmung + Abdichtung", "Dach"),
    "FE": ("IfcWindow", "WINDOW", "Fenster Kunststoff 1,50 x 1,50 m", "Fenster"),
    "FE-K": ("IfcWindow", "WINDOW", "Fenster Kunststoff 0,80 x 0,80 m", "Fenster"),
    "TA": ("IfcDoor", "DOOR", "Haustür Aluminium 1,20 x 2,20 m", "Tür"),
    "TW": ("IfcWall", "PARTITIONING", "Metallständerwand 100 mm", "Trockenbau"),
    "FW": ("IfcWall", "PARTITIONING", "Flurwand Metallständer 125 mm", "Trockenbau"),
    "UD": ("IfcCovering", "CEILING", "Abhangdecke Gipskarton, Flur", "Unterdecke"),
    "ES": ("IfcCovering", "FLOORING", "Zementestrich schwimmend, 65 mm", "Estrich"),
    "BB": ("IfcCovering", "FLOORING", "Linoleum 2,5 mm", "Linoleum"),
    "FL": ("IfcCovering", "FLOORING", "Bodenfliesen 30 x 60 cm", "Fliesen"),
    "WFL": ("IfcCovering", "CLADDING", "Wandfliesen bis 2,00 m", "Fliesen"),
    "MA": ("IfcCovering", "CLADDING", "Dispersionsanstrich Wand", "Wandfarbe"),
    "TI": ("IfcDoor", "DOOR", "Innentür 1,01 x 2,135 m", "Tür"),
    "TI-WC": ("IfcDoor", "DOOR", "Innentür WC 0,885 x 2,01 m", "Tür"),
    "HK": ("IfcSpaceHeater", "RADIATOR", "Flachheizkörper 1600 x 600 mm", "Heizung"),
    "WC": ("IfcSanitaryTerminal", "TOILETPAN", "WC wandhängend", "Sanitär"),
    "WT": ("IfcSanitaryTerminal", "WASHHANDBASIN", "Waschtisch 600 mm", "Sanitär"),
    "LE": ("IfcLightFixture", "DIRECTIONSOURCE", "LED-Leuchte", "Leuchte"),
}

# --- LV ----------------------------------------------------------------------------

LOSE = {
    "1": Los("Rohbauarbeiten", {"01": "Gründung", "02": "Mauerwerk", "03": "Stahlbeton"}),
    "2": Los("Fenster und Außentüren", {"01": "Fenster", "02": "Außentüren"}),
    "3": Los("Dachabdichtung", {"01": "Flachdach"}),
    "4": Los("Trockenbau", {"01": "Trennwände", "02": "Unterdecken"}),
    "5": Los("Estrich und Bodenbelag", {"01": "Estrich", "02": "Linoleum"}),
    "6": Los("Fliesenarbeiten", {"01": "Boden", "02": "Wand"}),
    "7": Los("Malerarbeiten", {"01": "Wandflächen"}),
    "8": Los("Innentüren", {"01": "Türen"}),
    "9": Los("Haustechnik Endmontage", {"01": "Heizung", "02": "Sanitär", "03": "Elektro"}),
}
LOS_KURZ = {"1": "Rohbau", "2": "Fenster", "3": "Dach", "4": "Trockenbau", "5": "Estrich_Boden",
            "6": "Fliesen", "7": "Maler", "8": "Tueren", "9": "Haustechnik"}

POSITIONEN = [
    Position("1", "01", "0010", "Bodenplatte C25/30, d=30 cm",
             "Stahlbetonbodenplatte C25/30, d = 30 cm, je Bauabschnitt betoniert.",
             "m³", (Anteil("BP", "NetVolume"),), 250.00, None, "322"),
    Position("1", "02", "0010", "Außenwand KS, d=30 cm",
             "Mauerwerk aus Kalksandstein, d = 30 cm. Menge: Nettowandfläche aus dem Modell.",
             "m²", (Anteil("AW", "NetSideArea"),), 125.00, None, "331"),
    Position("1", "03", "0010", "Treppenhauswand Stahlbeton, d=25 cm",
             "Treppenhauswand aus Stahlbeton C25/30, d = 25 cm, Sichtbeton SB2.",
             "m²", (Anteil("KW", "NetSideArea"),), 150.00, None, "341"),
    Position("1", "03", "0020", "Geschossdecke C25/30, d=25 cm",
             "Stahlbetondecke C25/30, d = 25 cm, einschließlich Schalung und Bewehrung.",
             "m³", (Anteil("DE", "NetVolume"),), 320.00, None, "351"),
    Position("1", "03", "0030", "Dachdecke C25/30, d=25 cm",
             "Stahlbetondachdecke C25/30, d = 25 cm.",
             "m³", (Anteil("DA", "NetVolume"),), 330.00, None, "361"),
    Position("2", "01", "0010", "Fenster Kunststoff 1,50 x 1,50 m",
             "Kunststofffenster, Dreh-Kipp, Dreifachverglasung, einschließlich Einbau.",
             "St", (Anteil("FE", "Anzahl"),), 820.00, None, "334"),
    Position("2", "01", "0020", "Fenster Kunststoff 0,80 x 0,80 m",
             "Kunststofffenster für WC-Räume, Kipp, satiniert, einschließlich Einbau.",
             "St", (Anteil("FE-K", "Anzahl"),), 480.00, None, "334"),
    Position("2", "02", "0010", "Haustür Aluminium 1,20 x 2,20 m",
             "Aluminium-Haustür mit Seitenteil, Obentürschließer, barrierefrei.",
             "St", (Anteil("TA", "Anzahl"),), 2600.00, None, "334"),
    Position("3", "01", "0010", "Flachdach Dämmung und Abdichtung",
             "Gefälledämmung EPS und zweilagige Bitumenabdichtung.",
             "m²", (Anteil("DA-AB", "NetArea"),), 92.00, None, "363"),
    Position("4", "01", "0010", "Metallständerwand 100 mm",
             "Raumtrennwand, Ständer CW 50, beidseitig einlagig beplankt, Mineralwolle, Q2.",
             "m²", (Anteil("TW", "NetSideArea"),), 62.00, None, "342"),
    Position("4", "01", "0020", "Flurwand Metallständer 125 mm",
             "Flurtrennwand, beidseitig zweilagig beplankt, Schallschutz Praxis.",
             "m²", (Anteil("FW", "NetSideArea"),), 88.00, None, "342"),
    Position("4", "02", "0010", "Abhangdecke Gipskarton, Flur",
             "Abgehängte Gipskartondecke im Flur, Abhänghöhe 40 cm, Q3.",
             "m²", (Anteil("UD", "NetArea"),), 55.00, None, "354"),
    Position("5", "01", "0010", "Zementestrich schwimmend, 65 mm",
             "Zementestrich CT-C25-F4 auf Trittschalldämmung, d = 65 mm.",
             "m²", (Anteil("ES", "NetArea"),), 30.00, None, "353"),
    Position("5", "02", "0010", "Linoleum 2,5 mm",
             "Linoleum 2,5 mm, vollflächig verklebt, mit Sockelleiste.",
             "m²", (Anteil("BB", "NetArea"),), 44.00, None, "353"),
    Position("6", "01", "0010", "Bodenfliesen 30 x 60 cm",
             "Feinsteinzeug 30 x 60 cm im Dünnbett, R10, in den WC-Räumen.",
             "m²", (Anteil("FL", "NetArea"),), 82.00, None, "353"),
    Position("6", "02", "0010", "Wandfliesen bis 2,00 m",
             "Wandfliesen 30 x 60 cm, weiß, bis 2,00 m Höhe, in den WC-Räumen.",
             "m²", (Anteil("WFL", "NetArea"),), 78.00, None, "345"),
    Position("7", "01", "0010", "Dispersionsanstrich Wand",
             "Zweimaliger Anstrich mit Innendispersion, scheuerbeständig Klasse 2. "
             "Fensteröffnungen abgezogen, Türöffnungen übermessen (Demo).",
             "m²", (Anteil("MA", "NetArea"),), 9.50, None, "345"),
    Position("8", "01", "0010", "Innentür 1,01 x 2,135 m",
             "Praxistür aus Holzwerkstoff, Schallschutz 32 dB, mit Stahlzarge.",
             "St", (Anteil("TI", "Anzahl"),), 890.00, None, "344"),
    Position("8", "01", "0020", "Innentür WC 0,885 x 2,01 m",
             "WC-Tür mit Stahlzarge und WC-Garnitur.",
             "St", (Anteil("TI-WC", "Anzahl"),), 690.00, None, "344"),
    Position("9", "01", "0010", "Flachheizkörper 1600 x 600 mm",
             "Flachheizkörper Typ 22 unter dem Fenster, mit Thermostatventil.",
             "St", (Anteil("HK", "Anzahl"),), 480.00, None, "423"),
    Position("9", "02", "0010", "WC wandhängend",
             "Wandhängendes WC mit Vorwandelement und Sitz.",
             "St", (Anteil("WC", "Anzahl"),), 950.00, None, "412"),
    Position("9", "02", "0020", "Waschtisch 600 mm",
             "Waschtisch 600 mm mit Einhebelmischer und Spiegel.",
             "St", (Anteil("WT", "Anzahl"),), 520.00, None, "412"),
    Position("9", "03", "0010", "LED-Leuchte",
             "LED-Leuchte für Praxis- und Flurräume, montiert und angeschlossen.",
             "St", (Anteil("LE", "Anzahl"),), 210.00, None, "445"),
]

# --- Schedule ----------------------------------------------------------------------

GRUPPEN = {ba: f"{ba} {name}" for ba, name in BAUABSCHNITTE.items()}
TGA_GEWERKE = ("Heizung/Sanitär", "Elektro")
GEWERKGRUPPEN = {
    "Rohbau": "Rohbau", "Dach": "Hülle", "Fenster": "Hülle",
    "Trockenbau": "Innenausbau", "Estrich": "Innenausbau", "Fliesen": "Innenausbau",
    "Unterdecken": "Innenausbau", "Maler": "Innenausbau", "Bodenbelag": "Innenausbau",
    "Innentüren": "Innenausbau", "Heizung/Sanitär": "TGA", "Elektro": "TGA",
}
REIHENFOLGE = ["Rohbau", "Dach", "Fenster", "Trockenbau", "Estrich", "Fliesen", "Unterdecken",
               "Maler", "Bodenbelag", "Innentüren", "Heizung/Sanitär", "Elektro"]

# (code, trade, working days, Bauteilschlüssel, predecessors on the same storey)
AUSBAU = [
    ("TB", "Trockenbau", 6, ("TW", "FW"), ("FE", "AB")),
    ("ES", "Estrich", 3, ("ES",), ("TB",)),
    ("FL", "Fliesen", 3, ("FL", "WFL"), ("ES",)),
    ("UD", "Unterdecken", 2, ("UD",), ("ES",)),
    ("MA", "Maler", 4, ("MA",), ("UD", "FL")),
    ("BB", "Bodenbelag", 3, ("BB",), ("MA",)),
    ("TI", "Innentüren", 2, ("TI", "TI-WC"), ("BB",)),
    ("HS", "Heizung/Sanitär", 2, ("HK", "WC", "WT"), ("MA",)),
    ("EL", "Elektro", 2, ("LE",), ("MA",)),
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
            neu(k("MW", g), f"Mauerwerk und Treppenhaus {g}", 8, (unten, *nach("MW", g)), ("AW", "KW"), "Rohbau", g)
            neu(k("DE", g), "Dachdecke" if g == oben else f"Decke über {g}", 5, (k("MW", g), *nach("DE", g)),
                ("DA",) if g == oben else ("DE",), "Rohbau", g)
        neu(k("AB"), "Dachabdichtung", 4, (k("DE", oben), *nach("AB")), ("DA-AB",), "Dach")
        for s, g in enumerate(GESCHOSS_KEYS):
            darunter = (k("FE", GESCHOSS_KEYS[s - 1]),) if s else ()
            neu(k("FE", g), f"Fenster {g}", 3, (k("DE", g), *darunter, *nach("FE", g)), ("FE", "FE-K", "TA"),
                "Fenster", g)
        for code, gewerk, dauer, bauteile, vor in AUSBAU:
            for s, g in enumerate(GESCHOSS_KEYS):
                vorher = tuple(k(c) if c == "AB" else k(c, g) for c in vor)
                darunter = (k(code, GESCHOSS_KEYS[s - 1]),) if s else ()
                neu(k(code, g), f"{gewerk} {g}", dauer, (*vorher, *darunter, *nach(code, g)), bauteile, gewerk, g)
    return sorted(v, key=lambda x: (x.gruppe or "", REIHENFOLGE.index(x.gewerk)))


VORGAENGE = _vorgaenge()

# --- Model -------------------------------------------------------------------------


def _ba(x: float) -> str:
    return "BA1" if x < 14.0 else "BA2"


def _flaechen(b, key, name, g, x0, y0, x1, y1, z, hoehe, ba, seiten=("S", "O", "N", "W"), fenster=None):
    """Thin wall coverings (paint, tiles) on the inside faces of a room rectangle,
    `hoehe` high from `z`. `fenster` = (side, x centre, width, sill, height) — that
    face leaves the window opening free (sill and height relative to the storey floor)."""
    boden = z - GESCHOSSE[[k for k, *_ in GESCHOSSE].index(g)][2]  # band start above the storey floor
    for seite in seiten:
        m, laenge = {
            "S": (matrix(x0, y0, z), x1 - x0),
            "O": (matrix(x1, y0, z, 90), y1 - y0),
            "N": (matrix(x1, y1, z, 180), x1 - x0),
            "W": (matrix(x0, y1, z, 270), y1 - y0),
        }[seite]
        stuecke = [(0.0, laenge, 0.0, hoehe)]  # (from, to, bottom, top) in the face's local coordinates
        if fenster and fenster[0] == seite:
            _, xc, breite, bruestung, fh = fenster
            a = (xc - breite / 2 - x0) if seite == "S" else (x1 - (xc + breite / 2))
            lo, hi = bruestung - boden, bruestung + fh - boden  # window band within this covering band
            stuecke = [(0.0, a, 0.0, hoehe), (a + breite, laenge, 0.0, hoehe)]
            if lo > 0:
                stuecke.append((a, a + breite, 0.0, min(lo, hoehe)))
            if hi < hoehe:
                stuecke.append((a, a + breite, max(hi, 0.0), hoehe))
        # on an exterior wall the covering belongs to that façade side (hidden with it in a cutaway)
        aussen = {"S": y0 <= AW + 0.01, "N": y1 >= B - AW - 0.01, "W": x0 <= AW + 0.01, "O": x1 >= L - AW - 0.01}[seite]
        lage = ({"Seite": {"S": "Süd", "N": "Nord", "W": "West", "O": "Ost"}[seite]} if aussen
                else {"Schnitt": "sichtbar"})
        for i, (von, bis, unten, oben) in enumerate(stuecke):
            if bis - von < 0.01 or oben - unten < 0.01:
                continue
            b.element(key, f"{name} {seite}{i + 1 if len(stuecke) > 1 else ''}", g, m @ matrix(von, 0, unten),
                      b.box(bis - von, oben - unten, 0.005), Bauabschnitt=ba, **lage)


def _rechteck(x0, y0, x1, y1):
    return [(0.0, 0.0), (x1 - x0, 0.0), (x1 - x0, y1 - y0), (0.0, y1 - y0)]


def _raum(b, nr, name, g, z, x0, y0, x1, y1, fenster=None):
    """Room with its finishes: screed, floor finish, wall finishes, light, radiator."""
    ba = _ba((x0 + x1) / 2)
    wc, flur = name.startswith("WC"), name.startswith("Flur")
    b.raum(nr, name, g, x0, y0, x1, y1, WH, Bauabschnitt=ba,
           BelagBoden="Fliesen" if wc else "Linoleum",
           Wand="Fliesen bis 2,00 m / Anstrich" if wc else "Anstrich",
           Decke="Abhangdecke" if flur else "Anstrich",
           Sockel="Fliesensockel" if wc else "Linoleum",
           Nutzungsart="Sanitär" if wc else "Verkehrsfläche" if flur else "Praxis")
    flaeche = _rechteck(x0, y0, x1, y1)
    b.element("ES", f"Estrich {nr}", g, matrix(x0, y0, z), b.platte(flaeche, 0.065), Bauabschnitt=ba)
    b.element("FL" if wc else "BB", f"{'Fliesen' if wc else 'Linoleum'} {nr}", g, matrix(x0, y0, z + 0.065),
              b.platte(flaeche, 0.02 if wc else 0.01), Bauabschnitt=ba)
    if wc:
        _flaechen(b, "WFL", f"Wandfliesen {nr}", g, x0, y0, x1, y1, z, 2.0, ba, fenster=fenster)
        _flaechen(b, "MA", f"Anstrich {nr}", g, x0, y0, x1, y1, z + 2.0, WH - 2.0, ba, fenster=fenster)
    elif flur:  # corridor: long faces only, the section boundary is no wall
        _flaechen(b, "MA", f"Anstrich {nr}", g, x0, y0, x1, y1, z, WH, ba,
                  seiten=("S", "N", "W") if x0 < 1 else ("S", "N", "O"))
        b.element("UD", f"Abhangdecke {nr}", g, matrix(x0, y0, z + 2.60), b.platte(flaeche, 0.03), Bauabschnitt=ba)
    else:
        _flaechen(b, "MA", f"Anstrich {nr}", g, x0, y0, x1, y1, z, WH, ba, fenster=fenster)
    if flur:
        for i in range(3):
            xl = x0 + (x1 - x0) * (i + 0.5) / 3
            b.element("LE", f"Leuchte {nr} {i + 1}", g, matrix(xl - 0.3, (y0 + y1) / 2 - 0.3, z + 2.50),
                      b.box(0.6, 0.08, 0.6), Bauabschnitt=ba)
    else:
        b.element("LE", f"Leuchte {nr}", g, matrix((x0 + x1) / 2 - 0.3, (y0 + y1) / 2 - 0.3, z + 2.90),
                  b.box(0.6, 0.06, 0.6), Bauabschnitt=ba)


def build():
    b = Builder(PROJEKT_NAME, "Praxishaus", GESCHOSSE, BAUTEILE, FARBEN)
    for ba, x0 in (("BA1", 0.0), ("BA2", 14.0)):
        b.element("BP", f"Bodenplatte {ba}", "EG", matrix(x0, 0, -0.30), b.platte(_rechteck(0, 0, 14, B), 0.30),
                  Bauabschnitt=ba)

    for s, (g, _name, z) in enumerate(GESCHOSSE):
        nr = lambda i: f"{s}.{i:02d}"  # noqa: E731
        # Exterior walls, split at the section boundary
        aussen = {
            ("Süd", "BA1"): (matrix(0, 0, z), 14.0), ("Süd", "BA2"): (matrix(14, 0, z), 14.0),
            ("Nord", "BA2"): (matrix(L, B, z, 180), 14.0), ("Nord", "BA1"): (matrix(14, B, z, 180), 14.0),
            ("Ost", "BA2"): (matrix(L, AW, z, 90), B - 2 * AW), ("West", "BA1"): (matrix(0, B - AW, z, 270), B - 2 * AW),
        }
        waende = {}
        for (seite, ba), (m, laenge) in aussen.items():
            waende[(seite, ba)] = (b.element("AW", f"Außenwand {seite} {ba} {g}", g, m, b.box(laenge, WH, AW),
                                             Bauabschnitt=ba, Seite=seite), m)

        def fenster(seite, xc, key, breite, hoehe, bruestung, name):
            ba = _ba(xc)
            wand, m = waende[(seite, ba)]
            start = 0.0 if ba == "BA1" else 14.0
            offset = (xc - breite / 2 - start) if seite == "Süd" else (start + 14.0 - (xc + breite / 2))
            b.opening(wand, m, AW, offset, bruestung, breite, hoehe, key, name, g, Bauabschnitt=ba, Seite=seite)

        # South rooms: one window, a radiator below it, a door to the corridor
        for i, name in enumerate(SUED_RAEUME):
            xa = SUED_ACHSEN[i] + (0.05 if i else 0)
            xb = SUED_ACHSEN[i + 1] - (0.05 if i < 7 else 0)
            xc = (xa + xb) / 2
            fenster("Süd", xc, "FE", 1.5, 1.5, 0.9, f"Fenster {nr(i + 1)}")
            b.element("HK", f"Heizkörper {nr(i + 1)}", g, matrix(xc - 0.8, AW + 0.05, z + 0.15), b.box(1.6, 0.6, 0.1),
                      Bauabschnitt=_ba(xc))
            _raum(b, nr(i + 1), name, g, z, xa, AW, xb, Y_SUED, fenster=("S", xc, 1.5, 0.9, 1.5))
            if i:
                x = SUED_ACHSEN[i]
                b.element("TW", f"Trennwand Süd {x:g} {g}", g, matrix(x + 0.05, AW, z, 90),
                          b.box(Y_SUED - AW, WH, 0.10), Bauabschnitt=_ba(x), Schnitt="sichtbar")
        # North rooms
        n = len(SUED_RAEUME)
        for i, name in enumerate(NORD_RAEUME):
            if name is None:
                continue
            xa = NORD_ACHSEN[i] + (0.05 if i and NORD_ACHSEN[i] not in KERN else 0)
            xb = NORD_ACHSEN[i + 1] - (0.05 if i < 8 and NORD_ACHSEN[i + 1] not in KERN else 0)
            xc = (xa + xb) / 2
            wc = name.startswith("WC")
            if wc:
                fenster("Nord", xc, "FE-K", 0.8, 0.8, 1.4, f"Fenster {nr(n + i + 1)}")
                b.element("WC", f"WC {nr(n + i + 1)}", g, matrix(xa + 0.4, B - AW - 0.7, z), b.box(0.4, 0.4, 0.7),
                          Bauabschnitt=_ba(xc))
                b.element("WT", f"Waschtisch {nr(n + i + 1)}", g, matrix(xb - 0.75, B - AW - 0.5, z + 0.8),
                          b.box(0.6, 0.15, 0.5), Bauabschnitt=_ba(xc))
            else:
                fenster("Nord", xc, "FE", 1.5, 1.5, 0.9, f"Fenster {nr(n + i + 1)}")
                b.element("HK", f"Heizkörper {nr(n + i + 1)}", g, matrix(xc + 0.8, B - AW - 0.05, z + 0.15, 180),
                          b.box(1.6, 0.6, 0.1), Bauabschnitt=_ba(xc))
            _raum(b, nr(n + i + 1), name, g, z, xa, Y_NORD, xb, B - AW,
                  fenster=("N", xc, 0.8, 1.4, 0.8) if wc else ("N", xc, 1.5, 0.9, 1.5))
            x = NORD_ACHSEN[i + 1]
            if 0 < i + 1 < 9 and x not in KERN:
                b.element("TW", f"Trennwand Nord {x:g} {g}", g, matrix(x + 0.05, Y_NORD, z, 90),
                          b.box(B - AW - Y_NORD, WH, 0.10), Bauabschnitt=_ba(x), Schnitt="sichtbar")

        # Corridor walls with doors: south continuous, north interrupted by the core
        for ba, (xa, xb) in (("BA1", (AW, 14.0)), ("BA2", (14.0, L - AW))):
            m = matrix(xa, Y_SUED, z)
            fw = b.element("FW", f"Flurwand Süd {ba} {g}", g, m, b.box(xb - xa, WH, 0.125), Bauabschnitt=ba,
                           Schnitt="sichtbar")
            for i in range(len(SUED_RAEUME)):
                xc = (SUED_ACHSEN[i] + SUED_ACHSEN[i + 1]) / 2
                if xa <= xc < xb:
                    b.opening(fw, m, 0.125, xc - 0.505 - xa, 0.0, 1.01, 2.135, "TI", f"Tür {nr(i + 1)}", g,
                              Bauabschnitt=ba)
        for ba, (xa, xb) in (("BA1", (AW, KERN[0])), ("BA2", (KERN[1], L - AW))):
            m = matrix(xa, Y_FLUR_N, z)
            fw = b.element("FW", f"Flurwand Nord {ba} {g}", g, m, b.box(xb - xa, WH, 0.125), Bauabschnitt=ba,
                           Schnitt="sichtbar")
            for i, name in enumerate(NORD_RAEUME):
                if name is None:
                    continue
                xc = (NORD_ACHSEN[i] + NORD_ACHSEN[i + 1]) / 2
                if xa <= xc < xb:
                    wc = name.startswith("WC")
                    breite = 0.885 if wc else 1.01
                    b.opening(fw, m, 0.125, xc - breite / 2 - xa, 0.0, breite, 2.01 if wc else 2.135,
                              "TI-WC" if wc else "TI", f"Tür {nr(n + i + 1)}", g, Bauabschnitt=ba)
        # Stair core: two side walls and the corridor wall with the stair door
        k0, k1 = KERN
        for name, m, laenge in (("W", matrix(k0 + 0.25, Y_FLUR_N, z, 90), B - AW - Y_FLUR_N),
                                ("O", matrix(k1, Y_FLUR_N, z, 90), B - AW - Y_FLUR_N)):
            b.element("KW", f"Treppenhauswand {name} {g}", g, m, b.box(laenge, WH, 0.25), Bauabschnitt="BA2")
        m = matrix(k0 + 0.25, Y_FLUR_N, z)
        kw = b.element("KW", f"Treppenhauswand Flur {g}", g, m, b.box(k1 - k0 - 0.5, WH, 0.25), Bauabschnitt="BA2")
        b.opening(kw, m, 0.25, (k1 - k0 - 0.5) / 2 - 0.505, 0.0, 1.01, 2.135, "TI", f"Tür Treppenhaus {g}", g,
                  Bauabschnitt="BA2")
        # Corridor, one room per section; entrance doors in the EG, windows at the ends above
        for ba, (xa, xb), nr_flur in (("BA1", (AW, 14.0), "F1"), ("BA2", (14.0, L - AW), "F2")):
            _raum(b, f"{s}.{nr_flur}", f"Flur {BAUABSCHNITTE[ba]}", g, z, xa, Y_FLUR_S, xb, Y_FLUR_N)
        yc = (Y_FLUR_S + Y_FLUR_N) / 2
        for seite, ba in (("West", "BA1"), ("Ost", "BA2")):
            wand, m = waende[(seite, ba)]
            offset = (B - AW - (yc + 0.6)) if seite == "West" else (yc - 0.6 - AW)
            if g == "EG":
                b.opening(wand, m, AW, offset, 0.0, 1.2, 2.2, "TA", f"Haustür {seite}", g, Bauabschnitt=ba, Seite=seite)
            else:
                b.opening(wand, m, AW, offset, 0.9, 1.2, 1.5, "FE", f"Fenster Flur {seite} {g}", g,
                          Bauabschnitt=ba, Seite=seite)
        # Slab above, per section
        oben = s == len(GESCHOSSE) - 1
        for ba, x0 in (("BA1", 0.0), ("BA2", 14.0)):
            b.element("DA" if oben else "DE", f"{'Dachdecke' if oben else 'Decke über ' + g} {ba}", g,
                      matrix(x0, 0, z + WH), b.platte(_rechteck(0, 0, 14, B), DECKE), Bauabschnitt=ba)
            if oben:
                b.element("DA-AB", f"Dachabdichtung {ba}", g, matrix(x0, 0, z + WH + DECKE),
                          b.platte(_rechteck(0, 0, 14, B), 0.20), Bauabschnitt=ba)

    for element in b.f.by_type("IfcSpaceHeater"):
        b.system("Heizung", element)
    for element in b.f.by_type("IfcSanitaryTerminal"):
        b.system("Trinkwasser", element)
    for element in b.f.by_type("IfcLightFixture"):
        b.system("Beleuchtung", element)
    return b.fertig()
