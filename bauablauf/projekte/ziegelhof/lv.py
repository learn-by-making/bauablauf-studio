"""LV and Kostenberechnung of the demo building "Bürohaus Ziegelhof" (fictional). Data only.

DRAFT FOR AN EXPERT (gate 4). ALL PRICES AND COST VALUES ARE DEMO VALUES: invented, plausible
in size, not taken from any price index or real tender. Correct them here; ``scripts/kosten.py``
writes the page, the CSVs and the X83 files from this file and the model.

- ``LOSE``: one Los per Vergabeeinheit of ``spezifikation.KATALOG`` (24).
- ``POSITIONEN``: every quantity comes from the model via ``Anteil`` (key, base quantity,
  factor); ``bauablauf.lv.positionen`` reads it. Every Bauteilschlüssel feeds at least one
  position. A position has one cost group; keys whose elements carry two cost groups are
  listed in ``GEMISCHT`` (the page shows the share per cost group).
- ``KOSTENBERECHNUNG``: one ``Kennwert`` per cost group of the third level of DIN 276:2018-12,
  with the reference quantity taken from the model.

Derived positions without own elements (site set-up, scaffold, sub-layers, reinforcement) take
their quantity from other keys and say so in the Langtext.
"""

from __future__ import annotations

from dataclasses import dataclass

from ...projekt import Anteil, Los, Position
from . import PROJEKT_NAME  # noqa: F401  (gaeb() reads P.PROJEKT_NAME)
from .termine import GERUEST_WOCHEN as _WOCHEN  # standing time of the façade scaffold, from the schedule

BIETER = "Demo-Bieter (fiktiv)"  # only for X84; the page writes X83 (no prices)

A = Anteil

# --- Lose ----------------------------------------------------------------------

LOSE = {
    "01": Los("Erdarbeiten", {"01": "Baugrube"}),
    "02": Los("Betonarbeiten", {
        "01": "Baustelleneinrichtung", "02": "Gründung", "03": "Wände", "04": "Stützen",
        "05": "Decken und Treppen", "06": "Dach", "07": "Betonstahl"}),
    "03": Los("Mauerarbeiten", {"01": "Mauerwerk"}),
    "04": Los("Abdichtungsarbeiten", {"01": "Bauwerksabdichtung"}),
    "05": Los("Dachabdichtungsarbeiten", {"01": "Flachdach", "02": "Dachöffnungen"}),
    "06": Los("Klempnerarbeiten", {"01": "Abdeckungen und Fensterbänke"}),
    "07": Los("Gerüstarbeiten", {"01": "Fassadengerüst"}),
    "08": Los("Fensterarbeiten", {"01": "Fenster", "02": "Pfosten-Riegel-Fassade"}),
    "09": Los("Rollladenarbeiten", {"01": "Sonnenschutz"}),
    "10": Los("Wärmedämm-Verbundsystem", {"01": "WDVS"}),
    "11": Los("Putzarbeiten", {"01": "Innenputz"}),
    "12": Los("Trockenbauarbeiten", {"01": "Wände", "02": "Decken"}),
    "13": Los("Estricharbeiten", {"01": "Estrich"}),
    "14": Los("Fliesenarbeiten", {"01": "Bodenfliesen", "02": "Wandfliesen"}),
    "15": Los("Betonwerksteinarbeiten", {"01": "Treppen", "02": "Böden"}),
    "16": Los("Bodenbelagarbeiten", {"01": "Bodenbeläge"}),
    "17": Los("Tischlerarbeiten", {"01": "Innentüren", "02": "Einbauten"}),
    "18": Los("Metallbauarbeiten", {"01": "Geländer und Handläufe", "02": "Türen"}),
    "19": Los("Maler- und Lackierarbeiten", {"01": "Wände", "02": "Decken", "03": "Böden"}),
    "20": Los("Heizung", {"01": "Heizflächen und Leitungen"}),
    "21": Los("Sanitär", {"01": "Sanitärobjekte"}),
    "22": Los("Lüftung", {"01": "Kanäle und Auslässe"}),
    "23": Los("Elektro", {"01": "Trassen und Leuchten"}),
    "24": Los("Aufzug", {"01": "Aufzugsanlage"}),
}

# Short names for file names, e.g. Buerohaus_Ziegelhof_LV_02_Beton.X83
LOS_KURZ = {
    "01": "Erdbau", "02": "Beton", "03": "Mauer", "04": "Abdichtung", "05": "Dach", "06": "Klempner",
    "07": "Geruest", "08": "Fenster", "09": "Rollladen", "10": "WDVS", "11": "Putz", "12": "Trockenbau",
    "13": "Estrich", "14": "Fliesen", "15": "Betonwerkstein", "16": "Bodenbelag", "17": "Tischler",
    "18": "Metallbau", "19": "Maler", "20": "Heizung", "21": "Sanitaer", "22": "Lueftung",
    "23": "Elektro", "24": "Aufzug",
}


def _p(oz: str, kurztext: str, langtext: str, einheit: str, anteile, ep: float, kg: str) -> Position:
    los, titel, nr = oz.split(".")
    return Position(los, titel, nr, kurztext, langtext, einheit, tuple(anteile), ep, None, kg)


# --- Positionen ----------------------------------------------------------------
# (OZ, Kurztext, Langtext, Einheit, Anteile, Einheitspreis € netto [DEMO], KG)

POSITIONEN = [
    # 01 Erdarbeiten
    _p("01.01.0010", "Baugrube ausheben, Boden abfahren",
       "Boden Homogenbereich 1 lösen, laden und abfahren, Böschungen 60°, einschließlich Annahmegebühr "
       "für Boden ohne Belastung. Menge: Volumen der Baugrube aus dem Modell.",
       "m³", [A("AUS", "NetVolume")], 32.00, "311"),
    _p("01.01.0020", "Arbeitsraum verfüllen",
       "Arbeitsraum mit geliefertem, verdichtungsfähigem Boden lagenweise verfüllen und verdichten, "
       "Dpr ≥ 97 %.",
       "m³", [A("VER", "NetVolume")], 24.00, "311"),

    # 02 Betonarbeiten — 01 Baustelleneinrichtung
    _p("02.01.0010", "Baustelleneinrichtung Rohbau",
       "Baustelle einrichten, vorhalten und räumen für die Rohbauzeit: Kran, Unterkünfte, Bauzaun, "
       "Baustrom und -wasser. Pauschal; die Menge 1 wird über die Bodenplatte (1 Element) gezählt.",
       "psch", [A("BP", "Anzahl")], 85000.00, "391"),
    # 02 — 02 Gründung
    _p("02.02.0010", "Sauberkeitsschicht C12/15, d=5 cm",
       "Unbewehrte Sauberkeitsschicht C12/15, d = 5 cm, unter Bodenplatte und Sohle der Unterfahrt. "
       "Menge abgeleitet: Fläche von Bodenplatte und Sohle (BP, BP-U).",
       "m²", [A("BP", "NetArea"), A("BP-U", "NetArea")], 9.50, "322"),
    _p("02.02.0020", "Streifenfundament C25/30",
       "Streifenfundament Stahlbeton C25/30, XC2, 80 × 50 cm, einschließlich Schalung; Bewehrung "
       "in Titel 07.",
       "m³", [A("FU-S", "NetVolume")], 195.00, "322"),
    _p("02.02.0030", "Einzelfundament C25/30",
       "Einzelfundament Stahlbeton C25/30, XC2, 160 × 160 × 50 cm, einschließlich Schalung; "
       "Bewehrung in Titel 07.",
       "m³", [A("FU-E", "NetVolume")], 205.00, "322"),
    _p("02.02.0040", "Bodenplatte WU-Beton C30/37, d=25 cm",
       "Bodenplatte aus wasserundurchlässigem Beton C30/37, XC4, d = 25 cm, Oberfläche flügelgeglättet.",
       "m³", [A("BP", "NetVolume")], 185.00, "322"),
    _p("02.02.0050", "Sohle Aufzugsunterfahrt WU, d=30 cm",
       "Sohle der Aufzugsunterfahrt aus WU-Beton C30/37, d = 30 cm, abgesenkt.",
       "m³", [A("BP-U", "NetVolume")], 210.00, "322"),
    _p("02.02.0060", "Randschalung Bodenplatte",
       "Seitliche Schalung der Bodenplatte, h = 25 cm, einschließlich Ausschalen. Menge: Umfang "
       "der Bodenplatte aus dem Modell.",
       "m", [A("BP", "Perimeter")], 24.00, "322"),
    # 02 — 03 Wände
    _p("02.03.0010", "Kelleraußenwand WU-Beton, d=30 cm",
       "Wand aus WU-Beton C30/37, XC4, d = 30 cm, mit Fugenblech in der Arbeitsfuge; auch Wände der "
       "Aufzugsunterfahrt (KW-U).",
       "m³", [A("KW", "NetVolume"), A("KW-U", "NetVolume")], 215.00, "331"),
    _p("02.03.0020", "Giebelwand Stahlbeton C30/37, d=24 cm",
       "Tragende Außenwand Stahlbeton C30/37, XC1, d = 24 cm, in den Giebeln EG bis 3. OG.",
       "m³", [A("AW-B", "NetVolume")], 205.00, "331"),
    _p("02.03.0030", "Wand Aufzugsüberfahrt, d=20 cm",
       "Wand der Aufzugsüberfahrt über Dach, Stahlbeton C30/37, d = 20 cm.",
       "m³", [A("AW-UEF", "NetVolume")], 250.00, "331"),
    _p("02.03.0040", "Innenwand Stahlbeton C30/37, d=20 cm",
       "Tragende Wand der Treppenhäuser und des Aufzugsschachts, Stahlbeton C30/37, d = 20 cm.",
       "m³", [A("STB-W", "NetVolume")], 205.00, "341"),
    _p("02.03.0050", "Wandschalung WU-Wände",
       "Wandschalung glatt, beidseitig, für WU-Wände, einschließlich Spannstellen dicht. "
       "Menge: Wandfläche × 2.",
       "m²", [A("KW", "NetSideArea", 2.0), A("KW-U", "NetSideArea", 2.0)], 48.00, "331"),
    _p("02.03.0060", "Wandschalung Außenwände",
       "Wandschalung glatt, beidseitig, Giebelwände und Überfahrt. Menge: Wandfläche × 2.",
       "m²", [A("AW-B", "NetSideArea", 2.0), A("AW-UEF", "NetSideArea", 2.0)], 45.00, "331"),
    _p("02.03.0070", "Wandschalung Innenwände",
       "Wandschalung glatt, beidseitig, Treppenhaus- und Schachtwände. Menge: Wandfläche × 2.",
       "m²", [A("STB-W", "NetSideArea", 2.0)], 45.00, "341"),
    # 02 — 04 Stützen
    _p("02.04.0010", "Fassadenstütze C30/37, 40 × 24 cm",
       "Stahlbetonstütze C30/37, XC1, 40 × 24 cm, Geschosshöhe.",
       "m³", [A("STZ-F", "NetVolume")], 260.00, "333"),
    _p("02.04.0020", "Stützenschalung Fassadenstützen",
       "Stützenschalung glatt, Kanten gefast. Menge: Mantelfläche aus dem Modell.",
       "m²", [A("STZ-F", "OuterSurfaceArea")], 55.00, "333"),
    _p("02.04.0030", "Innenstütze C30/37, 30 × 30 cm",
       "Stahlbetonstütze C30/37, XC1, 30 × 30 cm, Geschosshöhe.",
       "m³", [A("STZ-I", "NetVolume")], 260.00, "343"),
    _p("02.04.0040", "Stützenschalung Innenstützen",
       "Stützenschalung glatt, Kanten gefast. Menge: Mantelfläche aus dem Modell.",
       "m²", [A("STZ-I", "OuterSurfaceArea")], 55.00, "343"),
    # 02 — 05 Decken und Treppen
    _p("02.05.0010", "Geschossdecke C30/37, d=28 cm",
       "Flachdecke Stahlbeton C30/37, XC1, d = 28 cm, Oberfläche abgezogen.",
       "m³", [A("DE", "NetVolume")], 160.00, "351"),
    _p("02.05.0020", "Deckenschalung",
       "Deckenschalung glatt, Untersicht für Anstrich geeignet, Raumhöhe bis 3,50 m. "
       "Menge: Deckenfläche nach Abzug der Aussparungen.",
       "m²", [A("DE", "NetArea")], 36.00, "351"),
    _p("02.05.0030", "Deckenrandschalung",
       "Randschalung der Geschossdecken, h = 28 cm, auch an Aussparungen. Menge: Umfang aus dem Modell.",
       "m", [A("DE", "Perimeter")], 26.00, "351"),
    _p("02.05.0040", "Treppenlauf Stahlbeton, Ortbeton",
       "Treppenlauf Stahlbeton C30/37, Ortbeton, mit angeformten Stufen.",
       "m³", [A("TR-L", "NetVolume")], 290.00, "351"),
    _p("02.05.0050", "Zwischenpodest Stahlbeton, d=20 cm",
       "Zwischenpodest Stahlbeton C30/37, d = 20 cm, auf Konsolen mit Trittschalldämmung.",
       "m³", [A("TR-P", "NetVolume")], 240.00, "351"),
    _p("02.05.0060", "Schalung Geschosstreppe",
       "Schalung einer Geschosstreppe: zwei Läufe mit Stufen und ein Zwischenpodest, "
       "je Geschosstreppe.",
       "St", [A("TR", "Anzahl")], 1450.00, "351"),
    # 02 — 06 Dach
    _p("02.06.0010", "Dachdecke C30/37, d=28 cm",
       "Dachdecke Stahlbeton C30/37, XC1, d = 28 cm, Oberfläche abgezogen.",
       "m³", [A("DA", "NetVolume")], 160.00, "361"),
    _p("02.06.0020", "Schalung Dachdecke",
       "Deckenschalung glatt für die Dachdecke. Menge: Fläche nach Abzug der Aussparungen.",
       "m²", [A("DA", "NetArea")], 36.00, "361"),
    _p("02.06.0030", "Deckel Aufzugsüberfahrt, d=20 cm",
       "Decke über der Aufzugsüberfahrt, Stahlbeton C30/37, d = 20 cm, einschließlich Schalung.",
       "m³", [A("DACH-UEF", "NetVolume")], 260.00, "361"),
    _p("02.06.0040", "Attika Stahlbeton, d=20 cm",
       "Attika Stahlbeton C30/37, d = 20 cm, h ≈ 1,0 m, einschließlich Schalung beidseitig, je m.",
       "m", [A("ATT", "Length")], 210.00, "361"),
    # 02 — 07 Betonstahl (one position per cost group; quantity from the concrete volume)
    _p("02.07.0010", "Betonstahl B500B, Gründung",
       "Betonstahl B500B, Stäbe und Matten, liefern, schneiden, biegen, verlegen. Menge geschätzt aus "
       "dem Betonvolumen: Fundamente 50 kg/m³, Bodenplatte und Sohle 100 kg/m³ (Annahme, Statik fehlt).",
       "t", [A("FU-S", "NetVolume", 0.05), A("FU-E", "NetVolume", 0.05),
             A("BP", "NetVolume", 0.10), A("BP-U", "NetVolume", 0.10)], 2150.00, "322"),
    _p("02.07.0020", "Betonstahl B500B, Außenwände",
       "Wie vor. Menge geschätzt: WU-Wände 80 kg/m³, Giebelwände 70 kg/m³, Überfahrt 80 kg/m³.",
       "t", [A("KW", "NetVolume", 0.08), A("KW-U", "NetVolume", 0.08),
             A("AW-B", "NetVolume", 0.07), A("AW-UEF", "NetVolume", 0.08)], 2150.00, "331"),
    _p("02.07.0030", "Betonstahl B500B, Außenstützen",
       "Wie vor. Menge geschätzt: 220 kg/m³.",
       "t", [A("STZ-F", "NetVolume", 0.22)], 2200.00, "333"),
    _p("02.07.0040", "Betonstahl B500B, Innenwände",
       "Wie vor. Menge geschätzt: 80 kg/m³.",
       "t", [A("STB-W", "NetVolume", 0.08)], 2150.00, "341"),
    _p("02.07.0050", "Betonstahl B500B, Innenstützen",
       "Wie vor. Menge geschätzt: 220 kg/m³.",
       "t", [A("STZ-I", "NetVolume", 0.22)], 2200.00, "343"),
    _p("02.07.0060", "Betonstahl B500B, Decken und Treppen",
       "Wie vor. Menge geschätzt: Decken 120 kg/m³, Läufe und Podeste 100 kg/m³.",
       "t", [A("DE", "NetVolume", 0.12), A("TR-L", "NetVolume", 0.10),
             A("TR-P", "NetVolume", 0.10)], 2150.00, "351"),
    _p("02.07.0070", "Betonstahl B500B, Dach",
       "Wie vor. Menge geschätzt: Dachdecke 120 kg/m³, Deckel Überfahrt 100 kg/m³, Attika 60 kg/m³.",
       "t", [A("DA", "NetVolume", 0.12), A("DACH-UEF", "NetVolume", 0.10),
             A("ATT", "NetVolume", 0.06)], 2150.00, "361"),

    # 03 Mauerarbeiten
    _p("03.01.0010", "Ausfachung Kalksandstein, d=24 cm",
       "Mauerwerk aus Kalksandstein KS 20-2,0 im Dünnbettmörtel, d = 24 cm, zwischen den "
       "Fassadenstützen, mit Ankerschienen an den Stützen.",
       "m²", [A("AW-M", "NetSideArea")], 88.00, "332"),
    _p("03.01.0020", "Innenwand Kalksandstein, d=17,5 cm",
       "Tragende Innenwand im Untergeschoss, Kalksandstein KS 20-2,0 im Dünnbettmörtel, d = 17,5 cm.",
       "m²", [A("MW-K", "NetSideArea")], 68.00, "341"),
    _p("03.01.0030", "Schachtwand Kalksandstein, d=11,5 cm",
       "Nichttragende Schachtwand an den WCs, Kalksandstein im Dünnbettmörtel, d = 11,5 cm.",
       "m²", [A("MW-S", "NetSideArea")], 58.00, "342"),

    # 04 Abdichtungsarbeiten
    _p("04.01.0010", "Abdichtung auf der Bodenplatte",
       "Abdichtung gegen Bodenfeuchte auf der Bodenplatte, Polymerbitumen-Schweißbahn einlagig, "
       "an Wänden 15 cm hochgeführt.",
       "m²", [A("ABD-BP", "NetArea")], 38.00, "325"),
    _p("04.01.0020", "Abdichtung Kelleraußenwand",
       "Kunststoffmodifizierte Bitumendickbeschichtung zweilagig auf der Kelleraußenwand, mit "
       "Hohlkehle am Wandfuß.",
       "m²", [A("ABD-KW", "NetArea")], 32.00, "335"),
    _p("04.01.0030", "Perimeterdämmung XPS, d=12 cm",
       "Perimeterdämmung XPS, d = 12 cm, vollflächig verklebt, mit Schutzlage. Menge: gleiche Fläche "
       "wie die Abdichtung (ABD-KW).",
       "m²", [A("ABD-KW", "NetArea")], 36.00, "335"),

    # 05 Dachabdichtungsarbeiten
    _p("05.01.0010", "Dampfsperre Flachdach",
       "Dampfsperre aus Bitumenbahn mit Alu-Einlage, vollflächig verschweißt, an Aufkantungen "
       "hochgeführt. Menge: Dachfläche (DACH).",
       "m²", [A("DACH", "NetArea")], 14.00, "363"),
    _p("05.01.0020", "Gefälledämmung EPS, im Mittel 24 cm",
       "Gefälledämmung EPS DAA dh, Gefälle 2 %, mittlere Dicke 24 cm, lose verlegt. Menge: Dachfläche.",
       "m²", [A("DACH", "NetArea")], 58.00, "363"),
    _p("05.01.0030", "Dachabdichtung zweilagig",
       "Abdichtung aus Polymerbitumenbahnen, zweilagig, obere Lage beschiefert. Menge: Dachfläche.",
       "m²", [A("DACH", "NetArea")], 46.00, "363"),
    _p("05.01.0040", "Aufkantung an Attika und Überfahrt",
       "Abdichtung der Aufkantungen mit Dämmkeil und Wärmedämmung, Höhe bis 50 cm, je m.",
       "m", [A("DACH-AK", "Length")], 68.00, "363"),
    _p("05.02.0010", "Dachausstieg 1,00 × 1,00 m",
       "Dachausstieg mit gedämmtem Aufsetzkranz und Deckel, 1,00 × 1,00 m, eingebunden in die Abdichtung.",
       "St", [A("DACH-A", "Anzahl")], 2900.00, "362"),

    # 06 Klempnerarbeiten
    _p("06.01.0010", "Attikaabdeckung Aluminium",
       "Attikaabdeckung Aluminium 2 mm, pulverbeschichtet, Zuschnitt ca. 50 cm, mit Haltern und "
       "Stoßverbindern.",
       "m", [A("KL-AT", "Length")], 78.00, "363"),
    _p("06.01.0020", "Außenfensterbank Aluminium",
       "Außenfensterbank Aluminium, pulverbeschichtet, mit Tropfkante und Bordprofilen. "
       "Menge: Fensterbreite + 4 cm je Fenster.",
       "m", [A("FB-A", "Length")], 52.00, "334"),

    # 07 Gerüstarbeiten (no elements of its own). Billed in three parts, each with the Abschlagsrechnung of
    # its month: erecting, standing per week (evenly over the weeks it stands), dismantling. ANNAHME: prices.
    _p("07.01.0010", "Fassadengerüst aufbauen",
       "Fassadengerüst Lastklasse 3, Breitenklasse W09, liefern und aufbauen. Menge abgeleitet: "
       "Bruttofläche des WDVS (Ansichtsfläche ohne Öffnungsabzug). ANNAHME: Preis.",
       "m²", [A("WDVS", "GrossArea")], 6.50, "392"),
    _p("07.01.0020", "Fassadengerüst vorhalten, je Woche",
       "Fassadengerüst vorhalten, je m² und Woche, vom Ende des Aufbaus bis zum Beginn des Abbaus. "
       f"Menge abgeleitet: Bruttofläche des WDVS × {_WOCHEN:.1f} Wochen Standzeit aus dem Terminplan "
       "(Vorgang GE-VOR). ANNAHME: Preis.",
       "m²Wo", [A("WDVS", "GrossArea", _WOCHEN)], 0.35, "392"),
    _p("07.01.0030", "Fassadengerüst abbauen",
       "Fassadengerüst abbauen und abfahren. Menge abgeleitet: Bruttofläche des WDVS. ANNAHME: Preis.",
       "m²", [A("WDVS", "GrossArea")], 3.50, "392"),

    # 08 Fensterarbeiten
    _p("08.01.0010", "Bürofenster F1, 2,00 × 1,60 m",
       "Holz-Aluminium-Fenster, zweiflüglig, Dreh-Kipp und Dreh, Dreifachverglasung Ug = 0,6, "
       "Uw ≤ 0,9, Rohbauöffnung 2,00 × 1,60 m, einschließlich Montage und Anschlussbänder.",
       "St", [A("F1", "Anzahl")], 1650.00, "334"),
    _p("08.01.0020", "WC-Fenster F2, 1,00 × 1,00 m",
       "Wie F1, einflüglig Dreh-Kipp, Ornamentglas innen, Rohbauöffnung 1,00 × 1,00 m.",
       "St", [A("F2", "Anzahl")], 720.00, "334"),
    _p("08.01.0030", "Festverglasung F3, 1,00 × 1,60 m",
       "Festverglasung im Holz-Aluminium-Rahmen, Dreifachverglasung, Rohbauöffnung 1,00 × 1,60 m.",
       "St", [A("F3", "Anzahl")], 820.00, "334"),
    _p("08.01.0040", "Innenfensterbank Kunststein, d=2,5 cm",
       "Innenfensterbank aus Kunststein, d = 2,5 cm, Kanten gefast, Überstand 2 cm. "
       "Menge: Fensterbreite + 6 cm je Fenster.",
       "m", [A("FB-I", "Length")], 58.00, "334"),
    _p("08.02.0010", "Pfosten-Riegel-Fassade, Grundposition",
       "Pfosten-Riegel-Fassade Aluminium, wärmegedämmt: Anschlüsse an den Baukörper, Dichtungen, "
       "Pressleisten, Deckschalen. Menge: Ansichtsfläche der Fassade.",
       "m²", [A("PR", "GrossSideArea")], 210.00, "337"),
    _p("08.02.0020", "Pfosten Aluminium 60/150",
       "Pfostenprofil Aluminium 60/150 mm, pulverbeschichtet, liefern und montieren.",
       "m", [A("PR-P", "Length")], 145.00, "337"),
    _p("08.02.0030", "Riegel Aluminium 60/150",
       "Riegelprofil Aluminium 60/150 mm, pulverbeschichtet, liefern und montieren.",
       "m", [A("PR-R", "Length")], 120.00, "337"),
    _p("08.02.0040", "Isolierverglasung in der Pfosten-Riegel-Fassade",
       "Dreifach-Isolierverglasung, VSG innen, Ug = 0,6, in die Pfosten-Riegel-Fassade eingesetzt.",
       "m²", [A("PR-G", "NetArea")], 240.00, "337"),
    _p("08.02.0050", "Eingangstür in der Pfosten-Riegel-Fassade",
       "Eingangstür Aluminium, einflüglig, verglast, mit Türschließer und Panikschloss, in die "
       "Fassade eingebaut.",
       "St", [A("PR-T", "Anzahl")], 6800.00, "334"),

    # 09 Rollladenarbeiten
    _p("09.01.0010", "Raffstore mit Kasten und Führungsschienen",
       "Außenraffstore, Lamelle 80 mm, Aluminium, mit Unterputzkasten, Führungsschienen und Motor, "
       "für Fenster 2,00 × 1,60 m.",
       "St", [A("RAF", "Anzahl")], 980.00, "338"),

    # 10 Wärmedämm-Verbundsystem
    _p("10.01.0010", "WDVS Mineralwolle, d=16 cm, Oberputz",
       "Wärmedämm-Verbundsystem mit Mineralwolle-Lamellen WLS 035, d = 16 cm, geklebt und gedübelt, "
       "Armierung, Oberputz mineralisch 2 mm. Menge: Fläche nach Abzug der Öffnungen.",
       "m²", [A("WDVS", "NetArea")], 118.00, "335"),
    _p("10.01.0020", "WDVS Laibung, Dämmung 3 cm",
       "Laibung und Sturz der Öffnungen mit Dämmung 3 cm, Armierung und Oberputz, mit Anputzleiste.",
       "m", [A("WDVS-L", "Length")], 34.00, "335"),
    _p("10.01.0030", "WDVS Sockel, Perimeterdämmung 16 cm",
       "Sockelausbildung mit Perimeterdämmung d = 16 cm, Sockelputz, Höhe ca. 65 cm, je m.",
       "m", [A("WDVS-S", "Length")], 92.00, "335"),

    # 11 Putzarbeiten
    _p("11.01.0010", "Innenputz Kalkgips auf Außenwand",
       "Einlagiger Kalkgipsputz, d = 15 mm, Qualität Q2, auf der Innenseite der Außenwände, "
       "mit Kantenprofilen.",
       "m²", [A("PU-A", "NetArea")], 26.00, "336"),
    _p("11.01.0020", "Innenputz Kalkgips auf Innenwand",
       "Einlagiger Kalkgipsputz, d = 15 mm, Qualität Q2, auf Innenwänden aus Mauerwerk und Beton.",
       "m²", [A("PU-I", "NetArea")], 26.00, "345"),

    # 12 Trockenbauarbeiten
    _p("12.01.0010", "Trennwand CW 75, d=10 cm",
       "Metallständerwand CW 75, beidseitig einlagig 12,5 mm Gipskarton, Mineralwolle 60 mm, "
       "Q2, d = 10 cm.",
       "m²", [A("TB-TW100", "NetSideArea")], 62.00, "342"),
    _p("12.01.0020", "Flurwand CW 100, d=15 cm, EI 30",
       "Metallständerwand CW 100, beidseitig zweilagig 12,5 mm Gipskarton, Mineralwolle 80 mm, "
       "EI 30, Q2, d = 15 cm.",
       "m²", [A("TB-TW150", "NetSideArea")], 92.00, "342"),
    _p("12.01.0030", "Installationsvorwand, h=1,20 m",
       "Installationsvorwand Metallständer, zweilagig 12,5 mm imprägnierter Gipskarton, d = 20 cm, "
       "h = 1,20 m, für Vorwandelemente.",
       "m²", [A("TB-VW", "NetSideArea")], 120.00, "342"),
    _p("12.02.0010", "Akustikdecke Mineralfaser 600 × 600 mm",
       "Abgehängte Mineralfaserdecke 600 × 600 mm, Einlegemontage, αw ≥ 0,90, Abhängehöhe bis 50 cm.",
       "m²", [A("UD-MF", "NetArea")], 58.00, "354"),
    _p("12.02.0020", "Unterdecke Gipskarton, Feuchtraum",
       "Abgehängte Decke aus imprägniertem Gipskarton 12,5 mm, gespachtelt Q2, in den WCs.",
       "m²", [A("UD-GK", "NetArea")], 52.00, "354"),
    _p("12.02.0030", "Akustiksegel 2,40 × 1,20 m",
       "Deckensegel 2,40 × 1,20 m, Mineralwolle mit Vlies, abgehängt unter der Rohdecke.",
       "St", [A("AKS", "Anzahl")], 470.00, "354"),

    # 13 Estricharbeiten
    _p("13.01.0010", "Zementestrich schwimmend, CT-C25-F4",
       "Zementestrich CT-C25-F4 auf Trittschall- und Wärmedämmung, Gesamtaufbau 15 cm abzüglich Belag, "
       "mit Randstreifen. Auch im Untergeschoss (dort KG 324).",
       "m²", [A("EST", "NetArea")], 34.00, "353"),

    # 14 Fliesenarbeiten
    _p("14.01.0010", "Bodenfliesen Feinsteinzeug 30 × 60 cm",
       "Bodenfliesen Feinsteinzeug 30 × 60 cm, R10, im Dünnbett, mit Verbundabdichtung, verfugt.",
       "m²", [A("FL-B", "NetArea")], 92.00, "353"),
    _p("14.02.0010", "Wandfliesen Steingut 30 × 60 cm",
       "Wandfliesen Steingut 30 × 60 cm im Dünnbett bis Unterkante Unterdecke, mit Verbundabdichtung "
       "im Spritzwasserbereich. Auch auf Außenwänden (dort KG 336).",
       "m²", [A("FL-W", "NetArea")], 88.00, "345"),

    # 15 Betonwerksteinarbeiten
    _p("15.01.0010", "Stufenbelag Betonwerkstein",
       "Trittstufe 3 cm und Setzstufe 2 cm aus Betonwerkstein, geschliffen, im Mörtelbett, "
       "Stufenlänge 1,20 m. Menge: Stufenlänge aus dem Modell.",
       "m", [A("BWS-L", "Length")], 165.00, "353"),
    _p("15.01.0020", "Podestbelag Betonwerkstein",
       "Platten Betonwerkstein 3 cm im Mörtelbett auf den Zwischenpodesten.",
       "m²", [A("BWS-P", "NetArea")], 145.00, "353"),
    _p("15.02.0010", "Bodenbelag Betonwerkstein-Platten",
       "Platten Betonwerkstein 40 × 40 × 3 cm im Mörtelbett, geschliffen, in Halle und Treppenräumen. "
       "Auch im Untergeschoss (dort KG 324).",
       "m²", [A("BWS", "NetArea")], 135.00, "353"),
    _p("15.02.0020", "Sockel Betonwerkstein, h=8 cm",
       "Sockel aus Betonwerkstein, h = 8 cm, im Dünnbett. Auch im Untergeschoss (dort KG 324).",
       "m", [A("SO-BWS", "Length")], 32.00, "353"),

    # 16 Bodenbelagarbeiten
    _p("16.01.0010", "Linoleum 2,5 mm",
       "Bodenbelag Linoleum 2,5 mm, Bahnenware, vollflächig verklebt, Nähte verschweißt, "
       "einschließlich Spachtelung.",
       "m²", [A("BL-LIN", "NetArea")], 42.00, "353"),
    _p("16.01.0020", "Teppichboden, Bahnenware",
       "Textiler Bodenbelag, Tufting-Velours, Bahnenware, vollflächig verklebt, für Stuhlrollen geeignet.",
       "m²", [A("BL-TEP", "NetArea")], 38.00, "353"),
    _p("16.01.0030", "Sauberlaufmatte im Mattenrahmen",
       "Sauberlaufmatte Aluminium mit Rips-Einlage, im Mattenrahmen bündig im Belag.",
       "m²", [A("SLM", "NetArea")], 420.00, "353"),
    _p("16.01.0040", "Sockelleiste h=6 cm",
       "Sockelleiste Holz furniert, h = 6 cm, geklebt, an Türen unterbrochen.",
       "m", [A("SO-BL", "Length")], 9.50, "353"),

    # 17 Tischlerarbeiten
    _p("17.01.0010", "Bürotür T1, 1,01 × 2,135 m",
       "Innentür Holz, Röhrenspan, CPL-beschichtet, Stahlumfassungszarge, Rohbauöffnung 1,01 × 2,135 m, "
       "mit Drückergarnitur.",
       "St", [A("TI-T1", "Anzahl")], 1150.00, "344"),
    _p("17.01.0020", "Tür WC / Nebenraum T2, 0,885 × 2,135 m",
       "Innentür Holz, Röhrenspan, CPL, Stahlzarge, Rohbauöffnung 0,885 × 2,135 m; WC-Türen mit "
       "WC-Garnitur.",
       "St", [A("TI-T2", "Anzahl")], 890.00, "344"),
    _p("17.01.0030", "Besprechungstür T3 mit Glasseitenteil",
       "Innentür Holz mit verglastem Seitenteil (ESG), Rw ≥ 32 dB, Holzzarge.",
       "St", [A("TI-T3", "Anzahl")], 2450.00, "344"),
    _p("17.02.0010", "Küchenzeile, Länge ca. 3,60 m",
       "Küchenzeile mit Unter- und Oberschränken, Arbeitsplatte, Spüle, ohne Elektrogeräte.",
       "St", [A("EB-KUE", "Anzahl")], 6800.00, "381"),
    _p("17.02.0020", "Wandschrank raumhoch",
       "Einbauschrank raumhoch, Breite ca. 2,50 m, Fronten melaminbeschichtet, am Aufzug.",
       "St", [A("EB-WS", "Anzahl")], 2900.00, "381"),
    _p("17.02.0030", "Empfangstresen",
       "Empfangstresen mit erhöhter Front und abgesenktem Teil, Länge ca. 3,00 m.",
       "St", [A("EB-TRE", "Anzahl")], 9500.00, "381"),
    _p("17.02.0040", "Garderobe",
       "Garderobe mit Stange und Hutablage, Länge ca. 3,00 m.",
       "St", [A("EB-GAR", "Anzahl")], 1800.00, "381"),

    # 18 Metallbauarbeiten
    _p("18.01.0010", "Treppengeländer Stahl, h=1,00 m",
       "Treppengeländer Stahl, Füllstäbe, h = 1,00 m, verzinkt und beschichtet, seitlich am Lauf "
       "befestigt. Menge: Länge der Geländerlinie.",
       "m", [A("GEL", "Length")], 340.00, "359"),
    _p("18.01.0020", "Wandhandlauf Stahl Ø 42 mm",
       "Handlauf Stahlrohr Ø 42 mm auf Wandhaltern, h = 0,90 m, beschichtet.",
       "m", [A("HL", "Length")], 115.00, "359"),
    _p("18.02.0010", "Rohrrahmentür T30-RS",
       "Stahl-Rohrrahmentür T30-RS, einflüglig, verglast, mit Obentürschließer und Feststellanlage, "
       "zum Treppenraum.",
       "St", [A("TS-T30", "Anzahl")], 3200.00, "344"),
    _p("18.02.0020", "Stahltür T30, Untergeschoss",
       "Stahltür T30-1, einflüglig, mit Eckzarge und Türschließer, im Untergeschoss.",
       "St", [A("TS-ST", "Anzahl")], 1350.00, "344"),
    _p("18.02.0030", "Außentür Stahl, wärmegedämmt",
       "Außentür Stahl, wärmegedämmt, einflüglig, mit Panikschloss und Türschließer.",
       "St", [A("AT", "Anzahl")], 4800.00, "334"),

    # 19 Maler- und Lackierarbeiten
    _p("19.01.0010", "Dispersionsanstrich Außenwand innen",
       "Dispersionsanstrich, Nassabriebklasse 2, zweifach, auf Putz der Außenwände innen.",
       "m²", [A("MAL-A", "NetArea")], 7.80, "336"),
    _p("19.01.0020", "Dispersionsanstrich Innenwand",
       "Dispersionsanstrich, Nassabriebklasse 2, zweifach, auf Putz und Gipskarton der Innenwände.",
       "m²", [A("MAL-I", "NetArea")], 7.80, "345"),
    _p("19.02.0010", "Dispersionsanstrich Deckenuntersicht",
       "Dispersionsanstrich zweifach auf der Betondecke, einschließlich Spachteln der Stöße.",
       "m²", [A("MAL-D", "NetArea")], 9.20, "354"),
    _p("19.03.0010", "Bodenbeschichtung Epoxidharz",
       "Bodenbeschichtung Epoxidharz, zweifach, auf Estrich, Untergrund kugelgestrahlt. "
       "Im Untergeschoss; ein Raum im EG (dort KG 353).",
       "m²", [A("BES", "NetArea")], 32.00, "324"),

    # 20 Heizung
    _p("20.01.0010", "Flachheizkörper Typ 22, 1,60 × 0,60 m",
       "Flachheizkörper Typ 22, 1,60 × 0,60 m, mit Thermostatventil und Anschlussverschraubung.",
       "St", [A("HK", "Anzahl")], 620.00, "423"),
    _p("20.01.0020", "Verteilleitung Stahl DN 20, gedämmt",
       "Heizungsleitung C-Stahl DN 20, Pressfittings, Dämmung nach GEG, in der Flurdecke.",
       "m", [A("HZ-V", "Length")], 68.00, "422"),
    _p("20.01.0030", "Steigleitung Stahl DN 20, gedämmt",
       "Heizungssteigleitung C-Stahl DN 20, Pressfittings, Dämmung nach GEG, im WC-Schacht.",
       "m", [A("HZ-S", "Length")], 72.00, "422"),

    # 21 Sanitär
    _p("21.01.0010", "WC wandhängend mit Vorwandelement",
       "Wand-WC Keramik, spülrandlos, mit Vorwandelement, Betätigungsplatte und WC-Sitz.",
       "St", [A("SAN-WC", "Anzahl")], 1150.00, "412"),
    _p("21.01.0020", "Waschtisch 600 mm",
       "Waschtisch Keramik 600 mm mit Einhebelmischer, Siphon und Eckventilen.",
       "St", [A("SAN-WT", "Anzahl")], 680.00, "412"),
    _p("21.01.0030", "Urinal mit Spülautomatik",
       "Urinal Keramik mit elektronischer Spülautomatik, Vorwandelement.",
       "St", [A("SAN-UR", "Anzahl")], 980.00, "412"),

    # 22 Lüftung
    _p("22.01.0010", "Lüftungskanal verzinkt 400 × 200 mm",
       "Luftkanal Stahlblech verzinkt, 400 × 200 mm, mit Formteilen und Abhängungen, in der Flurdecke.",
       "m", [A("LU-K", "Length")], 145.00, "431"),
    _p("22.01.0020", "Wickelfalzrohr DN 160",
       "Wickelfalzrohr verzinkt DN 160 mit Formteilen, Anbindung an die Auslässe.",
       "m", [A("LU-R", "Length")], 62.00, "431"),
    _p("22.01.0030", "Lüftungskanal 240 × 200 mm, Anbindung Schacht",
       "Luftkanal verzinkt 240 × 200 mm, Anbindung an Schacht und Steigstrang, mit Brandschutzklappe.",
       "m", [A("LU-S", "Length")], 120.00, "431"),
    _p("22.01.0040", "Deckenluftauslass 600 × 600 mm",
       "Dralldurchlass 600 × 600 mm mit Anschlusskasten und Regelklappe, in Rasterdecke oder Rohdecke.",
       "St", [A("LU-A", "Anzahl")], 290.00, "431"),

    # 23 Elektro
    _p("23.01.0010", "Kabelrinne Stahl verzinkt 300 × 60 mm",
       "Kabelrinne Stahlblech verzinkt 300 × 60 mm, gelocht, mit Abhängungen, in der Flurdecke.",
       "m", [A("KT", "Length")], 48.00, "444"),
    _p("23.01.0020", "LED-Leuchte 625 × 625 mm",
       "LED-Einbau- bzw. Anbauleuchte 625 × 625 mm, UGR < 19, 3.600 lm, einschließlich Anschluss.",
       "St", [A("LE", "Anzahl")], 240.00, "445"),

    # 24 Aufzug
    _p("24.01.0010", "Personenaufzug 1000 kg, 5 Haltestellen",
       "Seilaufzug ohne Triebwerksraum, 1000 kg / 13 Personen, 1,0 m/s, 5 Haltestellen, "
       "barrierefrei nach EN 81-70, mit Schachttüren.",
       "St", [A("AZ", "Anzahl")], 72000.00, "461"),
]

# Keys whose elements carry two cost groups. The position keeps its own cost group; the page shows the
# share of each. To split, the model needs separate keys (e.g. EST-UG) — not done here.
GEMISCHT = {
    "EST": "324 im UG, 353 darüber",
    "BWS": "324 im UG, 353 darüber",
    "SO-BWS": "324 im UG, 353 darüber",
    "BES": "324 im UG, ein Raum im EG 353",
    "FL-W": "345 auf Innenwänden, 336 auf der Innenseite der Außenwände",
}


# --- Kostenberechnung ----------------------------------------------------------


@dataclass(frozen=True)
class Kennwert:
    """One line of the Kostenberechnung: a cost group of the third level of DIN 276."""

    kg: str
    einheit: str  # Bezugseinheit
    bezug: tuple[Anteil, ...]  # reference quantity from the model
    ermittlung: str  # how the reference quantity is taken, in words
    kennwert: float  # DEMO cost value, € net per unit


def _k(kg, einheit, bezug, ermittlung, kennwert) -> Kennwert:
    return Kennwert(kg, einheit, tuple(bezug), ermittlung, kennwert)


# Rule for the reference quantity (scripts/kosten.py): of a key whose elements carry this
# cost group, only those elements count (EST with KG 324 = screed in the UG); a key whose
# elements carry another cost group (e.g. F1 for 338) counts whole.
KOSTENBERECHNUNG = [
    _k("311", "m³", [A("AUS", "NetVolume")], "Baugrubeninhalt (AUS); Verfüllung im Kennwert", 38.00),
    _k("322", "m²", [A("BP", "NetArea"), A("BP-U", "NetArea")], "Fläche Bodenplatte und Sohle Unterfahrt", 165.00),
    _k("324", "m²", [A("EST", "NetArea")], "Fläche Estrich im UG (EST mit KG 324)", 70.00),
    _k("325", "m²", [A("ABD-BP", "NetArea")], "Fläche Abdichtung auf der Bodenplatte", 40.00),
    _k("331", "m²", [A("KW", "NetSideArea"), A("KW-U", "NetSideArea"), A("AW-B", "NetSideArea"),
                     A("AW-UEF", "NetSideArea")], "Wandfläche netto (eine Seite)", 210.00),
    _k("332", "m²", [A("AW-M", "NetSideArea")], "Wandfläche netto (eine Seite)", 95.00),
    _k("333", "m", [A("STZ-F", "Length")], "Stützenlänge", 150.00),
    _k("334", "m²", [A("F1", "Area"), A("F2", "Area"), A("F3", "Area"), A("AT", "Area"), A("PR-T", "Area")],
       "Öffnungsfläche der Fenster und Außentüren", 680.00),
    _k("335", "m²", [A("WDVS", "NetArea"), A("ABD-KW", "NetArea")], "Fläche WDVS und Kellerwandabdichtung", 130.00),
    _k("336", "m²", [A("PU-A", "NetArea"), A("FL-W", "NetArea")],
       "Innenfläche der Außenwände: Putz (PU-A) und Fliesen mit KG 336", 36.00),
    _k("337", "m²", [A("PR", "GrossSideArea")], "Ansichtsfläche Pfosten-Riegel-Fassade", 650.00),
    _k("338", "m²", [A("F1", "Area")], "Fensterfläche mit Raffstore (F1)", 330.00),
    _k("341", "m²", [A("STB-W", "NetSideArea"), A("MW-K", "NetSideArea")], "Wandfläche netto (eine Seite)", 135.00),
    _k("342", "m²", [A("TB-TW100", "NetSideArea"), A("TB-TW150", "NetSideArea"), A("TB-VW", "NetSideArea"),
                     A("MW-S", "NetSideArea")], "Wandfläche netto (eine Seite)", 85.00),
    _k("343", "m", [A("STZ-I", "Length")], "Stützenlänge", 150.00),
    _k("344", "m²", [A("TI-T1", "Area"), A("TI-T2", "Area"), A("TI-T3", "Area"), A("TS-T30", "Area"),
                     A("TS-ST", "Area")], "Öffnungsfläche der Innentüren", 650.00),
    _k("345", "m²", [A("MAL-I", "NetArea"), A("FL-W", "NetArea")],
       "Bekleidete Innenwandfläche: Anstrich (MAL-I) und Fliesen mit KG 345", 25.00),
    _k("351", "m²", [A("DE", "NetArea"), A("TR-P", "NetArea")], "Deckenfläche netto und Podeste; Läufe im Kennwert", 165.00),
    _k("353", "m²", [A("EST", "NetArea"), A("BWS-P", "NetArea")],
       "Fläche Estrich mit KG 353 und Podestbeläge; Stufen im Kennwert", 105.00),
    _k("354", "m²", [A("UD-MF", "NetArea"), A("UD-GK", "NetArea"), A("MAL-D", "NetArea")],
       "Deckenuntersicht: Unterdecken und gestrichene Rohdecke; Segel im Kennwert", 52.00),
    _k("359", "m", [A("GEL", "Length"), A("HL", "Length")], "Länge Geländer und Handläufe", 260.00),
    _k("361", "m²", [A("DA", "NetArea"), A("DACH-UEF", "NetArea")], "Dachdeckenfläche netto; Attika im Kennwert", 190.00),
    _k("362", "m²", [A("DACH-A", "Area")], "Öffnungsfläche Dachausstieg", 3200.00),
    _k("363", "m²", [A("DACH", "NetArea")], "Dachfläche; Aufkantung und Attikaabdeckung im Kennwert", 155.00),
    _k("381", "St", [A("EB-KUE", "Anzahl"), A("EB-WS", "Anzahl"), A("EB-TRE", "Anzahl"), A("EB-GAR", "Anzahl")],
       "Anzahl Einbauten", 4800.00),
    _k("391", "m² BGF", [A("BP", "GrossArea"), A("DE", "GrossArea")],
       "BGF näherungsweise: Bruttofläche Bodenplatte (UG) und Geschossdecken (EG–3. OG)", 35.00),
    _k("392", "m²", [A("WDVS", "GrossArea")], "Gerüstfläche = Bruttofläche WDVS", 14.00),
    _k("412", "St", [A("SAN-WC", "Anzahl"), A("SAN-WT", "Anzahl"), A("SAN-UR", "Anzahl")],
       "Anzahl Sanitärobjekte; Leitungen im Kennwert", 2400.00),
    _k("422", "m", [A("HZ-V", "Length"), A("HZ-S", "Length")], "Länge der Heizungsleitungen", 80.00),
    _k("423", "St", [A("HK", "Anzahl")], "Anzahl Heizkörper", 650.00),
    _k("431", "m", [A("LU-K", "Length"), A("LU-R", "Length"), A("LU-S", "Length")],
       "Kanallänge; Auslässe und Zentralgerät im Kennwert", 260.00),
    _k("444", "m² BGF", [A("BP", "GrossArea"), A("DE", "GrossArea")], "BGF näherungsweise wie 391", 55.00),
    _k("445", "St", [A("LE", "Anzahl")], "Anzahl Leuchten", 260.00),
    _k("461", "St", [A("AZ", "Anzahl")], "Anzahl Aufzüge", 78000.00),
]

# DIN 276:2018-12, the cost groups used here
KG_NAMEN = {
    "300": "Bauwerk – Baukonstruktionen", "400": "Bauwerk – Technische Anlagen",
    "310": "Baugrube/Erdbau", "311": "Herstellung",
    "320": "Gründung, Unterbau", "322": "Flachgründungen und Bodenplatten", "324": "Gründungsbeläge",
    "325": "Abdichtungen und Bekleidungen",
    "330": "Außenwände/Vertikale Baukonstruktionen, außen", "331": "Tragende Außenwände",
    "332": "Nichttragende Außenwände", "333": "Außenstützen", "334": "Außenwandöffnungen",
    "335": "Außenwandbekleidungen, außen", "336": "Außenwandbekleidungen, innen",
    "337": "Elementierte Außenwandkonstruktionen", "338": "Lichtschutz zur KG 330",
    "340": "Innenwände/Vertikale Baukonstruktionen, innen", "341": "Tragende Innenwände",
    "342": "Nichttragende Innenwände", "343": "Innenstützen", "344": "Innenwandöffnungen",
    "345": "Innenwandbekleidungen",
    "350": "Decken/Horizontale Baukonstruktionen", "351": "Deckenkonstruktionen", "353": "Deckenbeläge",
    "354": "Deckenbekleidungen", "359": "Sonstiges zur KG 350",
    "360": "Dächer", "361": "Dachkonstruktionen", "362": "Dachöffnungen", "363": "Dachbeläge",
    "380": "Baukonstruktive Einbauten", "381": "Allgemeine Einbauten",
    "390": "Sonstige Maßnahmen für Baukonstruktionen", "391": "Baustelleneinrichtung", "392": "Gerüste",
    "410": "Abwasser-, Wasser-, Gasanlagen", "412": "Wasseranlagen",
    "420": "Wärmeversorgungsanlagen", "422": "Wärmeverteilnetze", "423": "Raumheizflächen",
    "430": "Raumlufttechnische Anlagen", "431": "Lüftungsanlagen",
    "440": "Elektrische Anlagen", "444": "Niederspannungsinstallationsanlagen", "445": "Beleuchtungsanlagen",
    "460": "Förderanlagen", "461": "Aufzugsanlagen",
}
