"""Demo "Werkhof Am Mühlbach": a small two-storey building. Everything is fictional."""

from __future__ import annotations

from datetime import date

from ..modell import Builder, matrix
from ..projekt import Anteil, Los, Position, Vorgang

PROJEKT_NAME = "Werkhof Am Mühlbach (fiktiv)"
BIETER = "Bau Mühlbach GmbH (fiktiv)"
BAUBEGINN = date(2027, 3, 1)  # a Monday
DATEINAME = "Werkhof_Muehlbach"

# --- Geometry (metres) -----------------------------------------------------

LAENGE, BREITE = 12.0, 8.0
AW_DICKE, IW_DICKE = 0.30, 0.115
WANDHOEHE = 3.00
BODENPLATTE, DECKE, DACHDECKE, DACHAUFBAU = 0.30, 0.22, 0.25, 0.22

GESCHOSSE = [("EG", "Erdgeschoss", 0.0), ("OG", "Obergeschoss", WANDHOEHE + DECKE)]

FENSTER = (1.26, 1.385, 0.90)  # width, height, sill
AUSSENTUER = (1.01, 2.135)
INNENTUER = (0.885, 2.01)
FENSTER_JE_WAND = {"Süd": [1.5, 5.37, 9.24], "Nord": [2.5, 8.24], "Ost": [3.07], "West": [4.6]}
AUSSENTUER_WEST = 1.5  # EG only
INNENTUER_IW = 3.26
STUETZEN = [(3.0, 4.0), (9.0, 4.0)]

FARBEN = {
    "Beton": (0.62, 0.63, 0.64),
    "Kalksandstein": (0.90, 0.88, 0.82),
    "Dach": (0.30, 0.31, 0.33),
    "Fenster": (0.55, 0.72, 0.85),
    "Tür": (0.55, 0.40, 0.28),
}

# Bauteilschlüssel → (IFC class, predefined type, description, colour)
BAUTEILE = {
    "BP-C25-30": ("IfcSlab", "BASESLAB", "Bodenplatte C25/30, d=30 cm", "Beton"),
    "AW-KS-30": ("IfcWall", "SOLIDWALL", "Außenwand KS, d=30 cm", "Kalksandstein"),
    "IW-KS-115": ("IfcWall", "PARTITIONING", "Innenwand KS, d=11,5 cm", "Kalksandstein"),
    "ST-C30-30": ("IfcColumn", "COLUMN", "Stütze C30/37, 30/30 cm", "Beton"),
    "DE-C25-22": ("IfcSlab", "FLOOR", "Geschossdecke C25/30, d=22 cm", "Beton"),
    "DA-C25-25": ("IfcSlab", "ROOF", "Dachdecke C25/30, d=25 cm", "Beton"),
    "DA-AUFBAU": ("IfcCovering", "ROOFING", "Flachdachaufbau, Dämmung + Abdichtung", "Dach"),
    "FE-126": ("IfcWindow", "WINDOW", "Fenster Kunststoff 1,26 x 1,385 m", "Fenster"),
    "TA-101": ("IfcDoor", "DOOR", "Außentür Aluminium 1,01 x 2,135 m", "Tür"),
    "TI-0885": ("IfcDoor", "DOOR", "Innentür Holz 0,885 x 2,01 m", "Tür"),
}

# --- LV ----------------------------------------------------------------------

LOSE = {
    "1": Los("Rohbau und Ausbau Werkhof", {
        "01": "Gründung", "02": "Mauerwerk", "03": "Stahlbeton",
        "04": "Dach", "05": "Fenster und Türen", "06": "Innenputz",
    }),
}

POSITIONEN = [
    Position("1", "01", "0010", "Bodenplatte C25/30, d=30 cm",
             "Stahlbetonbodenplatte C25/30, XC2, d = 30 cm, auf Sauberkeitsschicht, "
             "einschließlich Bewehrung nach Statik.",
             "m³", (Anteil("BP-C25-30", "NetVolume"),), 245.00, None, "322"),
    Position("1", "01", "0020", "Randschalung Bodenplatte",
             "Seitliche Schalung der Bodenplatte, Höhe 30 cm, einschließlich Ausschalen.",
             "m", (Anteil("BP-C25-30", "Perimeter"),), 28.00, None, "322"),
    Position("1", "02", "0010", "Außenwand KS, d=30 cm",
             "Mauerwerk aus Kalksandstein KS 20-2,0, Dicke 30 cm, in Dünnbettmörtel. "
             "Menge: Nettowandfläche aus dem Modell, Öffnungen abgezogen.",
             "m²", (Anteil("AW-KS-30", "NetSideArea"),), 118.00, None, "331"),
    Position("1", "02", "0020", "Innenwand KS, d=11,5 cm",
             "Nichttragende Innenwand aus Kalksandstein, Dicke 11,5 cm, in Dünnbettmörtel.",
             "m²", (Anteil("IW-KS-115", "NetSideArea"),), 62.00, None, "342"),
    Position("1", "03", "0010", "Stütze C30/37, 30/30 cm",
             "Stahlbetonstütze C30/37, Querschnitt 30 x 30 cm, Höhe bis 3,0 m, "
             "einschließlich Schalung und Bewehrung.",
             "m³", (Anteil("ST-C30-30", "NetVolume"),), 690.00, None, "343"),
    Position("1", "03", "0020", "Geschossdecke C25/30, d=22 cm",
             "Stahlbetondecke C25/30, d = 22 cm, einschließlich Schalung und Bewehrung.",
             "m³", (Anteil("DE-C25-22", "NetVolume"),), 310.00, None, "351"),
    Position("1", "03", "0030", "Dachdecke C25/30, d=25 cm",
             "Stahlbetondachdecke C25/30, d = 25 cm, einschließlich Schalung und Bewehrung.",
             "m³", (Anteil("DA-C25-25", "NetVolume"),), 320.00, None, "361"),
    Position("1", "04", "0010", "Wärmedämmung Flachdach EPS 200 mm",
             "Gefälledämmung aus EPS DAA dh, mittlere Dicke 200 mm, lose verlegt.",
             "m²", (Anteil("DA-AUFBAU", "NetArea"),), 38.00, None, "363"),
    Position("1", "04", "0020", "Abdichtung Flachdach, zweilagig",
             "Abdichtung aus Polymerbitumenbahnen, zweilagig, vollflächig verschweißt.",
             "m²", (Anteil("DA-AUFBAU", "NetArea"),), 46.00, None, "363"),
    Position("1", "05", "0010", "Fenster Kunststoff 1,26 x 1,385 m",
             "Kunststofffenster, Dreh-Kipp, Dreifachverglasung Ug = 0,6, "
             "Rohbauöffnung 1,26 x 1,385 m, einschließlich Einbau.",
             "St", (Anteil("FE-126", "Anzahl"),), 780.00, None, "334"),
    Position("1", "05", "0020", "Außentür Aluminium 1,01 x 2,135 m",
             "Aluminium-Hauseingangstür, wärmegedämmt, Rohbauöffnung 1,01 x 2,135 m.",
             "St", (Anteil("TA-101", "Anzahl"),), 2350.00, None, "334"),
    Position("1", "05", "0030", "Innentür Holz 0,885 x 2,01 m",
             "Innentür aus Holzwerkstoff mit Stahlzarge, Rohbauöffnung 0,885 x 2,01 m.",
             "St", (Anteil("TI-0885", "Anzahl"),), 640.00, None, "344"),
    Position("1", "06", "0010", "Innenputz Wand, Kalkgips",
             "Einlagiger Kalkgipsputz auf Mauerwerk, d = 15 mm, Oberfläche Q2. "
             "Außenwände innen einseitig, Innenwände beidseitig.",
             "m²", (Anteil("AW-KS-30", "NetSideArea"), Anteil("IW-KS-115", "NetSideArea", 2.0)),
             24.00, "A11", "336"),
]

# --- Schedule ------------------------------------------------------------------

GRUPPEN: dict[str, str] = {}

VORGAENGE = [
    Vorgang("A0", "Baustelleneinrichtung", 5, gewerk="Rohbau"),
    Vorgang("A1", "Bodenplatte", 8, ("A0",), ("BP-C25-30",), gewerk="Rohbau"),
    Vorgang("A2", "Mauerwerk EG", 10, ("A1",), ("AW-KS-30", "IW-KS-115"), "EG", gewerk="Rohbau"),
    Vorgang("A3", "Stützen EG", 3, ("A1",), ("ST-C30-30",), "EG", gewerk="Rohbau"),
    Vorgang("A4", "Decke über EG", 8, ("A2", "A3"), ("DE-C25-22",), gewerk="Rohbau"),
    Vorgang("A5", "Mauerwerk OG", 10, ("A4",), ("AW-KS-30", "IW-KS-115"), "OG", gewerk="Rohbau"),
    Vorgang("A6", "Stützen OG", 3, ("A4",), ("ST-C30-30",), "OG", gewerk="Rohbau"),
    Vorgang("A7", "Dachdecke", 8, ("A5", "A6"), ("DA-C25-25",), gewerk="Rohbau"),
    Vorgang("A8", "Dachabdichtung", 5, ("A7",), ("DA-AUFBAU",), gewerk="Dach"),
    Vorgang("A9", "Fenster einbauen", 6, ("A8",), ("FE-126",), gewerk="Fenster"),
    Vorgang("A10", "Türen einbauen", 4, ("A9",), ("TA-101", "TI-0885"), gewerk="Türen"),
    Vorgang("A11", "Innenputz", 10, ("A9",), (), gewerk="Putz"),
]

# --- Model -----------------------------------------------------------------------


def build():
    b = Builder(PROJEKT_NAME, "Werkhof", GESCHOSSE, BAUTEILE, FARBEN)
    L, B, t = LAENGE, BREITE, AW_DICKE
    rect = [(0.0, 0.0), (L, 0.0), (L, B), (0.0, B)]

    b.element("BP-C25-30", "Bodenplatte", "EG", matrix(0, 0, -BODENPLATTE), b.platte(rect, BODENPLATTE))

    n_fenster = 0
    for key, _name, z in GESCHOSSE:
        walls = {
            "Süd": (matrix(0, 0, z, 0), L),
            "Ost": (matrix(L, t, z, 90), B - 2 * t),
            "Nord": (matrix(L, B, z, 180), L),
            "West": (matrix(0, B - t, z, 270), B - 2 * t),
        }
        for side, (m, length) in walls.items():
            wall = b.element("AW-KS-30", f"Außenwand {side} {key}", key, m, b.box(length, WANDHOEHE, t), Seite=side)
            for offset in FENSTER_JE_WAND[side]:
                n_fenster += 1
                w, h, sill = FENSTER
                b.opening(wall, m, t, offset, sill, w, h, "FE-126", f"Fenster F{n_fenster:02d}", key, Seite=side)
            if side == "West" and key == "EG":
                w, h = AUSSENTUER
                b.opening(wall, m, t, AUSSENTUER_WEST, 0.0, w, h, "TA-101", "Außentür T01", key, Seite=side)

        m = matrix(L / 2 + IW_DICKE / 2, t, z, 90)
        iw = b.element("IW-KS-115", f"Innenwand {key}", key, m, b.box(B - 2 * t, WANDHOEHE, IW_DICKE))
        w, h = INNENTUER
        b.opening(iw, m, IW_DICKE, INNENTUER_IW, 0.0, w, h, "TI-0885", f"Innentür {key}", key)

        for i, (cx, cy) in enumerate(STUETZEN, start=1):
            b.element("ST-C30-30", f"Stütze S{i} {key}", key, matrix(cx - 0.15, cy - 0.15, z), b.box(0.30, WANDHOEHE, 0.30))

        top = z + WANDHOEHE
        if key == "EG":
            b.element("DE-C25-22", "Decke über EG", key, matrix(0, 0, top), b.platte(rect, DECKE))
        else:
            b.element("DA-C25-25", "Dachdecke", key, matrix(0, 0, top), b.platte(rect, DACHDECKE))
            b.element("DA-AUFBAU", "Flachdachaufbau", key, matrix(0, 0, top + DACHDECKE), b.platte(rect, DACHAUFBAU))

    return b.fertig()
