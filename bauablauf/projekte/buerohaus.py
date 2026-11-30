"""Demo "Bürohaus Kanalbogen": a five-storey office building in four construction
sections (one per quarter), shell (KG 300) and building services (KG 400).
Everything is fictional.

Layout (plan, metres):

    y=32 ┌───────────────┬───────────────┐
         │  BA4 Nordwest │  BA3 Nordost  │   core B (stairs, WC) in BA3
    y=16 ├───────────────┼───────────────┤   corridor zone y 11–21
         │  BA1 Südwest  │  BA2 Südost   │   core A (stairs, WC) in BA1
    y=0  └───────────────┴───────────────┘
         x=0            x=32            x=64

Skeleton frame (columns on an 8 m grid, flat slabs, two concrete cores),
façade of concrete parapets with aluminium window bands, drywall offices along
the façades, ducts, pipes and cable trays in the ceiling zone of every storey.
The schedule is a takt plan: each crew works through BA1 → BA2 → BA3 → BA4,
storey by storey.
"""

from __future__ import annotations

from datetime import date

from ..modell import Builder, matrix
from ..projekt import Anteil, Los, Position, Vorgang

PROJEKT_NAME = "Bürohaus Kanalbogen (fiktiv)"
BIETER = "Arge Kanalbogen (fiktiv)"
BAUBEGINN = date(2027, 3, 1)  # a Monday
DATEINAME = "Buerohaus_Kanalbogen"

# --- Geometry (metres) -----------------------------------------------------

L, B = 64.0, 32.0
GESCHOSSHOEHE = 3.60
WH = 3.30  # clear height to the slab underside
DECKE = 0.30
BODENPLATTE = 0.40
DACHAUFBAU = 0.25
BRUESTUNG = 1.00
FASSADE = 0.25  # parapet thickness

GESCHOSS_NAMEN = ["Erdgeschoss", "1. Obergeschoss", "2. Obergeschoss", "3. Obergeschoss", "4. Obergeschoss"]
GESCHOSS_KEYS = ["EG", "1OG", "2OG", "3OG", "4OG"]
GESCHOSSE = [(k, n, i * GESCHOSSHOEHE) for i, (k, n) in enumerate(zip(GESCHOSS_KEYS, GESCHOSS_NAMEN))]

BAUABSCHNITTE = {"BA1": "Südwest", "BA2": "Südost", "BA3": "Nordost", "BA4": "Nordwest"}
BA_RECHTECK = {"BA1": (0, 0), "BA2": (32, 0), "BA3": (32, 16), "BA4": (0, 16)}  # lower-left corner, 32 × 16
KERNE = {"A": ((4.0, 3.0, 12.0, 10.0), "BA1"), "B": ((52.0, 22.0, 60.0, 29.0), "BA3")}  # x0, y0, x1, y1
RASTER_X = [0.5, 8, 16, 24, 32, 40, 48, 56, 63.5]
RASTER_Y = [0.5, 8, 16, 24, 31.5]


def bauabschnitt(x: float, y: float) -> str:
    if y < 16:
        return "BA1" if x < 32 else "BA2"
    return "BA4" if x < 32 else "BA3"


def _im_kern(x: float, y: float, rand: float = 0.0) -> bool:
    return any(x0 - rand <= x <= x1 + rand and y0 - rand <= y <= y1 + rand for (x0, y0, x1, y1), _ in KERNE.values())


def _kern_x(x: float, sued: bool, rand: float = 0.3) -> bool:
    """True if x falls into the x-range of a core in the same (south/north) half."""
    for (x0, y0, x1, _y1), _ in KERNE.values():
        if (y0 < 16) == sued and x0 - rand <= x <= x1 + rand:
            return True
    return False


FARBEN = {
    "Beton": (0.62, 0.63, 0.64),
    "Brüstung": (0.82, 0.81, 0.78),
    "Glas": (0.50, 0.68, 0.82),
    "Dach": (0.30, 0.31, 0.33),
    "Trockenbau": (0.93, 0.92, 0.88),
    "Lüftung": (0.20, 0.62, 0.55),
    "Heizung": (0.80, 0.25, 0.22),
    "Wasser": (0.20, 0.45, 0.80),
    "Elektro": (0.95, 0.75, 0.15),
    "Leuchte": (0.98, 0.97, 0.90),
    "Estrich": (0.72, 0.68, 0.60),
    "Bodenbelag": (0.33, 0.43, 0.60),
    "Fliesen": (0.55, 0.76, 0.78),
    "Unterdecke": (0.80, 0.83, 0.92),
    "Wandfarbe": (0.92, 0.80, 0.52),
    "Tür": (0.55, 0.38, 0.25),
}

# Bauteilschlüssel → (IFC class, predefined type, description, colour)
BAUTEILE = {
    "BP": ("IfcSlab", "BASESLAB", "Bodenplatte C30/37, d=40 cm", "Beton"),
    "ST-A": ("IfcColumn", "COLUMN", "Außenstütze C35/45, 40/40 cm", "Beton"),
    "ST-I": ("IfcColumn", "COLUMN", "Innenstütze C35/45, 40/40 cm", "Beton"),
    "KW": ("IfcWall", "SHEAR", "Kernwand C30/37, d=30 cm", "Beton"),
    "BR": ("IfcWall", "PARAPET", "Brüstung Stahlbeton, h=1,00 m, d=25 cm", "Brüstung"),
    "DE": ("IfcSlab", "FLOOR", "Flachdecke C30/37, d=30 cm", "Beton"),
    "DA": ("IfcSlab", "ROOF", "Dachdecke C30/37, d=30 cm", "Beton"),
    "DA-AUFBAU": ("IfcCovering", "ROOFING", "Flachdachaufbau, Dämmung + Abdichtung", "Dach"),
    "FB": ("IfcWindow", "WINDOW", "Fensterband Aluminium, h=2,30 m", "Glas"),
    "TW": ("IfcWall", "PARTITIONING", "Metallständerwand 100 mm", "Trockenbau"),
    "FW": ("IfcWall", "PARTITIONING", "Flurwand Metallständer 125 mm, F30", "Trockenbau"),
    "LU-HK": ("IfcDuctSegment", "RIGIDSEGMENT", "Luftkanal 800 x 400 mm", "Lüftung"),
    "LU-AK": ("IfcDuctSegment", "RIGIDSEGMENT", "Luftkanal 400 x 250 mm", "Lüftung"),
    "LU-DA": ("IfcAirTerminal", "DIFFUSER", "Deckendrallauslass 600 x 600 mm", "Lüftung"),
    "HZ-ROHR": ("IfcPipeSegment", "RIGIDSEGMENT", "Heizungsrohr Stahl DN 25", "Heizung"),
    "HZ-HK": ("IfcSpaceHeater", "RADIATOR", "Flachheizkörper 1600 x 600 mm", "Heizung"),
    "SA-ROHR": ("IfcPipeSegment", "RIGIDSEGMENT", "Trinkwasser-Steigleitung Edelstahl DN 50", "Wasser"),
    "SA-WC": ("IfcSanitaryTerminal", "TOILETPAN", "WC-Anlage wandhängend", "Wasser"),
    "EL-KR": ("IfcCableCarrierSegment", "CABLETRAYSEGMENT", "Kabelrinne 300 x 60 mm", "Elektro"),
    "EL-LE": ("IfcLightFixture", "DIRECTIONSOURCE", "LED-Einbauleuchte 600 x 600 mm", "Leuchte"),
    "ES": ("IfcCovering", "FLOORING", "Zementestrich schwimmend, 65 mm", "Estrich"),
    "BB": ("IfcCovering", "FLOORING", "Linoleum 2,5 mm", "Bodenbelag"),
    "FL": ("IfcCovering", "FLOORING", "Bodenfliesen 30 x 60 cm", "Fliesen"),
    "UD": ("IfcCovering", "CEILING", "Mineralfaser-Rasterdecke 625 x 625 mm", "Unterdecke"),
    "MA": ("IfcCovering", "CLADDING", "Dispersionsanstrich Wand", "Wandfarbe"),
    "TI": ("IfcDoor", "DOOR", "Innentür Holz 1,01 x 2,135 m", "Tür"),
}

# --- LV: one lot per trade, KG 300 and KG 400 ----------------------------------

LOSE = {
    "1": Los("Rohbauarbeiten", {"01": "Gründung", "02": "Stahlbeton"}),
    "2": Los("Fassadenarbeiten", {"01": "Fensterbänder"}),
    "3": Los("Dachabdichtungsarbeiten", {"01": "Flachdach"}),
    "4": Los("Trockenbauarbeiten", {"01": "Trennwände"}),
    "5": Los("Heizungs- und Sanitärarbeiten", {"01": "Heizung", "02": "Sanitär"}),
    "6": Los("Lüftungsarbeiten", {"01": "Luftverteilung"}),
    "7": Los("Elektroarbeiten", {"01": "Installation", "02": "Beleuchtung"}),
    "8": Los("Bodenarbeiten", {"01": "Estrich", "02": "Bodenbeläge", "03": "Fliesen"}),
    "9": Los("Innenausbau Wand, Decke, Türen", {"01": "Unterdecken", "02": "Malerarbeiten", "03": "Innentüren"}),
}
LOS_KURZ = {"1": "Rohbau", "2": "Fassade", "3": "Dach", "4": "Trockenbau",
            "5": "Heizung_Sanitaer", "6": "Lueftung", "7": "Elektro", "8": "Boden", "9": "Ausbau"}

POSITIONEN = [
    Position("1", "01", "0010", "Bodenplatte C30/37, d=40 cm",
             "Stahlbetonbodenplatte C30/37, XC2, d = 40 cm, je Bauabschnitt betoniert, "
             "einschließlich Bewehrung nach Statik.",
             "m³", (Anteil("BP", "NetVolume"),), 255.00, None, "322"),
    Position("1", "01", "0020", "Abschalung Plattenrand und Arbeitsfugen",
             "Seitliche Schalung der Bodenplatte an Rändern und Arbeitsfugen zwischen den "
             "Bauabschnitten, Höhe 40 cm. Menge: Umfang je Bauabschnitt aus dem Modell.",
             "m", (Anteil("BP", "Perimeter"),), 32.00, None, "322"),
    Position("1", "02", "0010", "Außenstütze C35/45, 40/40 cm",
             "Stahlbetonstütze C35/45 in der Fassadenachse, 40 x 40 cm, Höhe bis 3,30 m, "
             "einschließlich Schalung und Bewehrung.",
             "m³", (Anteil("ST-A", "NetVolume"),), 720.00, None, "333"),
    Position("1", "02", "0020", "Innenstütze C35/45, 40/40 cm",
             "Stahlbetonstütze C35/45 im Gebäudeinneren, 40 x 40 cm, Höhe bis 3,30 m, "
             "einschließlich Schalung und Bewehrung.",
             "m³", (Anteil("ST-I", "NetVolume"),), 720.00, None, "343"),
    Position("1", "02", "0030", "Kernwand C30/37, d=30 cm",
             "Aussteifende Treppenhaus- und Schachtwand aus Stahlbeton C30/37, d = 30 cm, "
             "einschließlich Schalung und Bewehrung.",
             "m²", (Anteil("KW", "NetSideArea"),), 145.00, None, "341"),
    Position("1", "02", "0040", "Brüstung Stahlbeton, h=1,00 m, d=25 cm",
             "Brüstung aus Stahlbeton als Auflager für das Fensterband, h = 1,00 m, d = 25 cm.",
             "m²", (Anteil("BR", "NetSideArea"),), 165.00, None, "332"),
    Position("1", "02", "0050", "Flachdecke C30/37, d=30 cm",
             "Stahlbetonflachdecke C30/37, d = 30 cm, je Bauabschnitt und Geschoss betoniert, "
             "einschließlich Schalung und Bewehrung.",
             "m³", (Anteil("DE", "NetVolume"),), 335.00, None, "351"),
    Position("1", "02", "0060", "Dachdecke C30/37, d=30 cm",
             "Stahlbetondachdecke C30/37, d = 30 cm, einschließlich Schalung und Bewehrung.",
             "m³", (Anteil("DA", "NetVolume"),), 345.00, None, "361"),
    Position("2", "01", "0010", "Fensterband Aluminium, h=2,30 m",
             "Fensterband aus wärmegedämmten Aluminiumprofilen auf Brüstung, h = 2,30 m, "
             "Dreifachverglasung, Öffnungsflügel je Achse. Menge: Fensterfläche aus dem Modell.",
             "m²", (Anteil("FB", "Area"),), 640.00, None, "334"),
    Position("3", "01", "0010", "Wärmedämmung Flachdach EPS 200 mm",
             "Gefälledämmung aus EPS DAA dh, mittlere Dicke 200 mm.",
             "m²", (Anteil("DA-AUFBAU", "NetArea"),), 42.00, None, "363"),
    Position("3", "01", "0020", "Abdichtung Flachdach, zweilagig",
             "Abdichtung aus Polymerbitumenbahnen, zweilagig, vollflächig verschweißt.",
             "m²", (Anteil("DA-AUFBAU", "NetArea"),), 52.00, None, "363"),
    Position("4", "01", "0010", "Metallständerwand 100 mm",
             "Bürotrennwand, Ständer CW 50, beidseitig einlagig beplankt, Mineralwolle 40 mm, "
             "Oberfläche Q2.",
             "m²", (Anteil("TW", "NetSideArea"),), 68.00, None, "342"),
    Position("4", "01", "0020", "Flurwand Metallständer 125 mm, F30",
             "Flurtrennwand mit Feuerwiderstand 30 Minuten als geprüftes System, beidseitig "
             "zweilagig beplankt.",
             "m²", (Anteil("FW", "NetSideArea"),), 96.00, None, "342"),
    Position("5", "01", "0010", "Heizungsrohr Stahl DN 25",
             "Heizungsverteilleitung aus C-Stahl DN 25, Vor- und Rücklauf entlang der Fassade, "
             "einschließlich Befestigung und Dämmung.",
             "m", (Anteil("HZ-ROHR", "Length"),), 58.00, None, "422"),
    Position("5", "01", "0020", "Flachheizkörper 1600 x 600 mm",
             "Flachheizkörper Typ 22, 1600 x 600 mm, mit Thermostatventil, montiert und angeschlossen.",
             "St", (Anteil("HZ-HK", "Anzahl"),), 520.00, None, "423"),
    Position("5", "02", "0010", "Trinkwasser-Steigleitung DN 50",
             "Steigleitung Trinkwasser kalt aus Edelstahl DN 50 im Installationsschacht, "
             "einschließlich Befestigung und Dämmung.",
             "m", (Anteil("SA-ROHR", "Length"),), 64.00, None, "412"),
    Position("5", "02", "0020", "WC-Anlage wandhängend",
             "Wandhängendes WC mit Vorwandelement, Spülkasten und WC-Sitz, montiert und angeschlossen.",
             "St", (Anteil("SA-WC", "Anzahl"),), 1150.00, None, "412"),
    Position("6", "01", "0010", "Luftkanal 800 x 400 mm",
             "Rechteckiger Luftkanal aus verzinktem Stahlblech, 800 x 400 mm, Flurverteilung, "
             "einschließlich Abhängung.",
             "m", (Anteil("LU-HK", "Length"),), 310.00, None, "431"),
    Position("6", "01", "0020", "Luftkanal 400 x 250 mm",
             "Rechteckiger Luftkanal aus verzinktem Stahlblech, 400 x 250 mm, Abzweige in die Büros.",
             "m", (Anteil("LU-AK", "Length"),), 165.00, None, "431"),
    Position("6", "01", "0030", "Deckendrallauslass 600 x 600 mm",
             "Deckendrallauslass für Zuluft, 600 x 600 mm, mit Anschlusskasten.",
             "St", (Anteil("LU-DA", "Anzahl"),), 210.00, None, "431"),
    Position("7", "01", "0010", "Kabelrinne 300 x 60 mm",
             "Kabelrinne aus verzinktem Stahl, 300 x 60 mm, im Flur abgehängt, einschließlich Zubehör.",
             "m", (Anteil("EL-KR", "Length"),), 48.00, None, "444"),
    Position("7", "02", "0010", "LED-Einbauleuchte 600 x 600 mm",
             "LED-Einbauleuchte für Rasterdecke, 600 x 600 mm, 3500 lm, montiert und angeschlossen.",
             "St", (Anteil("EL-LE", "Anzahl"),), 185.00, None, "445"),
    Position("8", "01", "0010", "Zementestrich schwimmend, 65 mm",
             "Zementestrich CT-C25-F4 auf Trittschalldämmung 30 mm, d = 65 mm, mit Randdämmstreifen.",
             "m²", (Anteil("ES", "NetArea"),), 32.00, None, "353"),
    Position("8", "02", "0010", "Linoleum 2,5 mm",
             "Linoleumbelag 2,5 mm, vollflächig verklebt, einschließlich Spachtelung und Sockelleiste.",
             "m²", (Anteil("BB", "NetArea"),), 46.00, None, "353"),
    Position("8", "03", "0010", "Bodenfliesen 30 x 60 cm",
             "Feinsteinzeug 30 x 60 cm im Dünnbett, R10, in den WC-Kernen.",
             "m²", (Anteil("FL", "NetArea"),), 85.00, None, "353"),
    Position("9", "01", "0010", "Rasterdecke Mineralfaser 625 x 625 mm",
             "Abgehängte Rasterdecke aus Mineralfaserplatten in den Büros, Abhänghöhe bis 50 cm.",
             "m²", (Anteil("UD", "NetArea"),), 58.00, None, "354"),
    Position("9", "02", "0010", "Dispersionsanstrich Wand",
             "Zweimaliger Anstrich mit Innendispersion auf Gipsplatte, weiß bzw. Akzentfarbe Flur.",
             "m²", (Anteil("MA", "NetArea"),), 9.50, None, "345"),
    Position("9", "03", "0010", "Innentür Holz 1,01 x 2,135 m",
             "Bürotür aus Holzwerkstoff mit Stahlumfassungszarge, Rohbauöffnung 1,01 x 2,135 m.",
             "St", (Anteil("TI", "Anzahl"),), 980.00, None, "344"),
]

# --- Takt schedule ---------------------------------------------------------------

GRUPPEN = {ba: f"{ba} {name}" for ba, name in BAUABSCHNITTE.items()}
TGA_GEWERKE = ("Lüftung", "Heizung/Sanitär", "Elektro")
# Trades fold into four groups for the charts: a validated palette has at most 8 colours
GEWERKGRUPPEN = {
    "Rohbau": "Rohbau", "Dach": "Hülle", "Fassade": "Hülle",
    "Lüftung": "TGA", "Heizung/Sanitär": "TGA", "Elektro": "TGA",
    "Trockenbau": "Innenausbau", "Estrich": "Innenausbau", "Unterdecken": "Innenausbau", "Fliesen": "Innenausbau",
    "Maler": "Innenausbau", "Bodenbelag": "Innenausbau", "Innentüren": "Innenausbau",
}


def _vorgaenge() -> list[Vorgang]:
    v = [Vorgang("BE", "Baustelleneinrichtung", 10, gewerk="Rohbau", zeile="Baustelle")]
    bas = list(BAUABSCHNITTE)
    oben = GESCHOSS_KEYS[-1]
    for i, ba in enumerate(bas):
        prev = bas[i - 1] if i else None

        def k(code: str, g: str | None = None, b: str = ba) -> str:
            return f"{b}-{code}" + (f"-{g}" if g else "")

        def nach(code: str, g: str | None = None) -> tuple[str, ...]:
            """Same task in the previous section: the crew moves on from there."""
            return (k(code, g, prev),) if prev else ()

        def neu(key, name, dauer, vorgaenger, bauteile, gewerk, geschoss=None):
            v.append(Vorgang(key, f"{name} {ba}", dauer, tuple(vorgaenger), bauteile, geschoss, ba,
                             gewerk, ba, f"{ba} · {gewerk}"))

        neu(k("BP"), "Bodenplatte", 12, ("BE", *nach("BP")), ("BP",), "Rohbau")
        for s, g in enumerate(GESCHOSS_KEYS):
            unten = k("BP") if s == 0 else k("DE", GESCHOSS_KEYS[s - 1])
            neu(k("RO", g), f"Stützen, Kerne, Brüstungen {g}", 7, (unten, *nach("RO", g)),
                ("ST-A", "ST-I", "KW", "BR"), "Rohbau", g)
            neu(k("DE", g), "Dachdecke" if g == oben else f"Decke über {g}", 8, (k("RO", g), *nach("DE", g)),
                ("DA",) if g == oben else ("DE",), "Rohbau", g)
        neu(k("DA"), "Dachabdichtung", 8, (k("DE", oben), *nach("DA")), ("DA-AUFBAU",), "Dach")
        for s, g in enumerate(GESCHOSS_KEYS):
            darunter = (k("FA", GESCHOSS_KEYS[s - 1]),) if s else ()
            neu(k("FA", g), f"Fensterband {g}", 6, (k("DE", g), *darunter, *nach("FA", g)), ("FB",), "Fassade", g)
        for code, gewerk, dauer, bauteile in (
            ("LU", "Lüftung", 6, ("LU-HK", "LU-AK", "LU-DA")),
            ("HS", "Heizung/Sanitär", 6, ("HZ-ROHR", "HZ-HK", "SA-ROHR", "SA-WC")),
            ("EL", "Elektro", 5, ("EL-KR", "EL-LE")),
        ):
            for s, g in enumerate(GESCHOSS_KEYS):
                darunter = (k(code, GESCHOSS_KEYS[s - 1]),) if s else ()
                neu(k(code, g), f"{gewerk} {g}", dauer, (k("FA", g), *darunter, *nach(code, g)), bauteile, gewerk, g)
        for s, g in enumerate(GESCHOSS_KEYS):
            darunter = (k("TB", GESCHOSS_KEYS[s - 1]),) if s else ()
            tga = tuple(k(c, g) for c in ("LU", "HS", "EL"))
            neu(k("TB", g), f"Trockenbau {g}", 7, (*tga, *darunter, *nach("TB", g)), ("TW", "FW"), "Trockenbau", g)
        # Interior fit-out after the drywall, each trade one crew moving through the sections
        hat_kern = any(kba == ba for _, kba in KERNE.values())
        for code, gewerk, dauer, bauteile, vor in (
            ("ES", "Estrich", 6, ("ES",), ("TB",)),
            ("UD", "Unterdecken", 6, ("UD",), ("ES",)),
            ("FL", "Fliesen", 4, ("FL",), ("ES",)),
            ("MA", "Maler", 5, ("MA",), ("UD",)),
            ("BB", "Bodenbelag", 4, ("BB",), ("MA", "FL")),
            ("TI", "Innentüren", 3, ("TI",), ("BB",)),
        ):
            if code == "FL" and not hat_kern:
                continue
            for s, g in enumerate(GESCHOSS_KEYS):
                darunter = (k(code, GESCHOSS_KEYS[s - 1]),) if s else ()
                vorher = tuple(k(c, g) for c in vor if not (c == "FL" and not hat_kern))
                if code == "FL":  # only two sections have a core; the tiler goes BA1 -> BA3
                    kette = (f"BA1-FL-{g}",) if ba == "BA3" else ()
                else:
                    kette = nach(code, g)
                neu(k(code, g), f"{gewerk} {g}", dauer, (*vorher, *darunter, *kette), bauteile, gewerk, g)
    # Trades in a fixed order for the colours: shell first, then envelope, services, fit-out
    reihenfolge = ["Rohbau", "Dach", "Fassade", "Lüftung", "Heizung/Sanitär", "Elektro", "Trockenbau",
                   "Estrich", "Unterdecken", "Fliesen", "Maler", "Bodenbelag", "Innentüren"]
    return sorted(v, key=lambda x: (x.gruppe or "", reihenfolge.index(x.gewerk)))


VORGAENGE = _vorgaenge()

# --- Model -----------------------------------------------------------------------


def build():
    b = Builder(PROJEKT_NAME, "Bürohaus", GESCHOSSE, BAUTEILE, FARBEN)
    viertel = [(0.0, 0.0), (32.0, 0.0), (32.0, 16.0), (0.0, 16.0)]

    def el(schluessel, name, g, placement, rep, x, y, **extra):
        ba = bauabschnitt(x, y)
        return b.element(schluessel, f"{name} {ba} {g}", g, placement, rep, Bauabschnitt=ba, **extra)

    for ba, (x0, y0) in BA_RECHTECK.items():
        b.element("BP", f"Bodenplatte {ba}", "EG", matrix(x0, y0, -BODENPLATTE), b.platte(viertel, BODENPLATTE),
                  Bauabschnitt=ba)

    for s, (g, _name, z) in enumerate(GESCHOSSE):
        # Columns on the grid, except inside the cores
        for cx in RASTER_X:
            for cy in RASTER_Y:
                if _im_kern(cx, cy):
                    continue
                aussen = cx in (RASTER_X[0], RASTER_X[-1]) or cy in (RASTER_Y[0], RASTER_Y[-1])
                el("ST-A" if aussen else "ST-I", f"Stütze {cx:g}/{cy:g}", g,
                   matrix(cx - 0.2, cy - 0.2, z), b.box(0.4, WH, 0.4), cx, cy)

        # Façade: parapet + window band per 8 m bay. (start x, start y, angle, length, side)
        felder = []
        for i in range(8):
            felder.append((8.0 * i, 0.0, 0, 8.0, "Süd"))
            felder.append((8.0 * i + 8, B, 180, 8.0, "Nord"))
        for y0, y1 in ((FASSADE, 8.0), (8.0, 16.0), (16.0, 24.0), (24.0, B - FASSADE)):
            felder.append((L, y0, 90, y1 - y0, "Ost"))
            felder.append((0.0, y1, 270, y1 - y0, "West"))
        for sx, sy, winkel, laenge, seite in felder:
            m = matrix(sx, sy, z, winkel)
            mitte = m @ [laenge / 2, 0.1, 0, 1]
            el("BR", f"Brüstung {seite} {sx:g}/{sy:g}", g, m, b.box(laenge, BRUESTUNG, FASSADE),
               mitte[0], mitte[1], Seite=seite)
            el("FB", f"Fensterband {seite} {sx:g}/{sy:g}", g, m @ matrix(0, 0.09, BRUESTUNG),
               b.box(laenge, WH - BRUESTUNG, 0.07), mitte[0], mitte[1], Seite=seite)

        # Cores: four 30 cm walls each
        for kern, ((x0, y0, x1, y1), _ba) in KERNE.items():
            w, h, t = x1 - x0, y1 - y0, 0.30
            for name, m, laenge in (
                ("S", matrix(x0, y0, z, 0), w), ("N", matrix(x1, y1, z, 180), w),
                ("O", matrix(x1, y0 + t, z, 90), h - 2 * t), ("W", matrix(x0, y1 - t, z, 270), h - 2 * t),
            ):
                el("KW", f"Kernwand {kern}-{name}", g, m, b.box(laenge, WH, t), (x0 + x1) / 2, (y0 + y1) / 2)

        # Fit-out and services per section
        for ba, (x0, y0) in BA_RECHTECK.items():
            sued = y0 == 0
            # Corridor wall along the section, offices between corridor and façade
            yf = 11.0 if sued else 21.0 - 0.125
            sx = x0 + (FASSADE if x0 == 0 else 0)
            m_fw = matrix(sx, yf, z)
            fw = el("FW", "Flurwand", g, m_fw, b.box(32 - FASSADE, WH, 0.125), x0 + 16, yf)
            for k in range(4):  # one door per office, in its left half
                xd = x0 + 8 * k + 6.0
                b.opening(fw, m_fw, 0.125, xd - 0.505 - sx, 0.0, 1.01, 2.135, "TI",
                          f"Innentür {bauabschnitt(xd, yf)} {g} {k + 1}", g, Bauabschnitt=bauabschnitt(xd, yf))
            # paint on the corridor face of the corridor wall
            y_ma = yf + 0.125 if sued else yf - 0.005
            el("MA", "Anstrich Flurwand", g, matrix(sx, y_ma, z), b.box(32 - FASSADE, WH, 0.005), x0 + 16, yf)
            # floor build-up and suspended ceiling over the section
            xa = x0 + (FASSADE if x0 == 0 else 0)
            xb = x0 + 32 - (FASSADE if x0 + 32 == L else 0)
            ya = y0 + (FASSADE if y0 == 0 else 0)
            yb = y0 + 16 - (FASSADE if y0 + 16 == B else 0)
            flaeche = [(0.0, 0.0), (xb - xa, 0.0), (xb - xa, yb - ya), (0.0, yb - ya)]
            el("ES", "Estrich", g, matrix(xa, ya, z), b.platte(flaeche, 0.065), x0 + 16, y0 + 8)
            el("BB", "Bodenbelag", g, matrix(xa, ya, z + 0.065), b.platte(flaeche, 0.01), x0 + 16, y0 + 8)
            yo0, yo1 = (FASSADE, 11.0) if sued else (21.0, B - FASSADE)
            buero = [(0.0, 0.0), (xb - xa, 0.0), (xb - xa, yo1 - yo0), (0.0, yo1 - yo0)]
            el("UD", "Rasterdecke Büros", g, matrix(xa, yo0, z + 2.80), b.platte(buero, 0.03), x0 + 16, (yo0 + yo1) / 2)
            for k in range(4):
                x = x0 + 4 + 8 * k
                if _kern_x(x, sued, 0.0):
                    continue
                ya = FASSADE if sued else 21.0
                el("TW", f"Trennwand {x:g}", g, matrix(x + 0.05, ya, z, 90), b.box(10.75, WH, 0.10), x, ya + 5)
                for seite_x in (x + 0.055, x - 0.05):  # paint on both faces
                    el("MA", f"Anstrich Trennwand {x:g}", g, matrix(seite_x, ya, z, 90), b.box(10.75, WH, 0.005),
                       x, ya + 5)

            # Ventilation: main duct in the corridor, branches to the façade, diffusers
            ykanal = 12.0 if sued else 19.2
            hk = el("LU-HK", "Luftkanal Flur", g, matrix(x0 + 0.6, ykanal, z + 2.85),
                    b.box(30.8, 0.40, 0.80), x0 + 16, ykanal)
            b.system("Lüftung", hk)
            for k in range(4):
                x = x0 + 2 + 8 * k
                if _kern_x(x, sued):
                    continue
                if sued:
                    m, auslaesse = matrix(x - 0.2, ykanal, z + 2.95, 270), (8.0, 4.0)
                else:
                    m, auslaesse = matrix(x + 0.2, ykanal + 0.8, z + 2.95, 90), (24.0, 28.0)
                ak = el("LU-AK", f"Luftkanal Abzweig {x:g}", g, m, b.box(10.0, 0.25, 0.40), x, ykanal)
                b.system("Lüftung", ak)
                for ya in auslaesse:
                    da = el("LU-DA", f"Auslass {x:g}/{ya:g}", g, matrix(x - 0.3, ya - 0.3, z + 2.9),
                            b.box(0.6, 0.05, 0.6), x, ya)
                    b.system("Lüftung", da)

            # Heating: supply and return along the façade, one radiator per bay
            yf_rohr = (0.90, 1.05) if sued else (B - 0.98, B - 1.13)
            for name, yr in zip(("Vorlauf", "Rücklauf"), yf_rohr):
                rohr = el("HZ-ROHR", f"Heizung {name}", g, matrix(x0 + 0.7, yr, z + 0.15),
                          b.box(30.6, 0.08, 0.08), x0 + 16, yr)
                b.system("Heizung", rohr)
            for k in range(4):
                xh = x0 + 8 * k + 1.2
                yh = 0.30 if sued else B - 0.40
                hk_ = el("HZ-HK", f"Heizkörper {xh:g}", g, matrix(xh, yh, z + 0.2), b.box(1.6, 0.6, 0.1), xh, yh)
                b.system("Heizung", hk_)

            # Electrical: cable tray in the corridor, two rows of lights in the offices
            ytrasse = 13.2 if sued else 18.5
            kr = el("EL-KR", "Kabelrinne Flur", g, matrix(x0 + 0.6, ytrasse, z + 3.1),
                    b.box(30.8, 0.06, 0.30), x0 + 16, ytrasse)
            b.system("Elektro", kr)
            for k in range(4):
                for yl in ((5.0, 9.0) if sued else (23.0, 27.0)):
                    xl = x0 + 6 + 8 * k
                    if _im_kern(xl, yl, 0.3):
                        continue
                    le = el("EL-LE", f"Leuchte {xl:g}/{yl:g}", g, matrix(xl - 0.3, yl - 0.3, z + 3.2),
                            b.box(0.6, 0.08, 0.6), xl, yl)
                    b.system("Elektro", le)

        # Sanitary in the cores: riser and two WCs per storey
        for kern, ((x0, y0, x1, y1), _ba) in KERNE.items():
            cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
            rohr = el("SA-ROHR", f"Steigleitung Kern {kern}", g, matrix(x0 + 1.0, y0 + 1.0, z),
                      b.box(0.10, GESCHOSSHOEHE, 0.10), cx, cy)
            b.system("Trinkwasser", rohr)
            el("FL", f"Fliesen Kern {kern}", g, matrix(x0 + 0.3, y0 + 0.3, z + 0.065),
               b.platte([(0.0, 0.0), (x1 - x0 - 0.6, 0.0), (x1 - x0 - 0.6, y1 - y0 - 0.6), (0.0, y1 - y0 - 0.6)], 0.02),
               cx, cy)
            for i in range(2):
                wc = el("SA-WC", f"WC {kern}{i + 1}", g, matrix(x0 + 2.0 + 1.2 * i, y0 + 0.4, z),
                        b.box(0.4, 0.4, 0.7), cx, cy)
                b.system("Trinkwasser", wc)

        # Slab above this storey, one pour per section
        oben = s == len(GESCHOSSE) - 1
        for ba, (x0, y0) in BA_RECHTECK.items():
            key = "DA" if oben else "DE"
            b.element(key, f"{'Dachdecke' if oben else 'Decke über ' + g} {ba}", g,
                      matrix(x0, y0, z + WH), b.platte(viertel, DECKE), Bauabschnitt=ba)
            if oben:
                b.element("DA-AUFBAU", f"Flachdachaufbau {ba}", g, matrix(x0, y0, z + WH + DECKE),
                          b.platte(viertel, DACHAUFBAU), Bauabschnitt=ba)

    return b.fertig()
