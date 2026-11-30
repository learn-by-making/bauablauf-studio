"""Catalogue: for every Vergabeeinheit (trade of VOB/C) the building element types, and the
rule that finds each type in an IFC without a bill of quantities.

Data only; `bauablauf.analyse.art_von` applies the rules.

One row (`ARTEN`) per building element type:
- `id`       stable id, e.g. "putz.innen" (stored in the analysis as `art`)
- `ve`       key into VERGABEEINHEITEN (ATV number and name)
- `name`     German, as a Bauleiter says it
- `kg`       DIN 276:2018-12, 3rd level; where it depends on inside/outside or load-bearing,
             both with their condition. Documentation only: the element's own `kg` still comes
             from `einordnen` (its cost group logic is unchanged).
- `einheit`  unit of the main quantity the analysis measures for this type
- `stufe`    work step for sequencing (see STUFEN)
- `leistung` default output per crew and working day in `einheit` (demo assumption)
             Rates of a crew of 2–3 people.
- `regel`    how to find it (all given conditions must hold):
    klassen  IFC classes (as `ifc_klasse` gives them, or the class a proxy's name points to)
    typen    predefined types
    worte    regex on name, description, type name and materials (lower case)
    namen    regex on name, description and type name only (no materials)
    ohne     regex on the same text that rules the row out
    gewerke  the trade `einordnen` proposed (one of the 18 of today)
    kostengruppen  the cost group `einordnen` (and the position rules) gave
    aussen   True / False: IsExternal or the position on the outline
  A row with words beats one with classes only; among equals the first row wins.
  An element no row matches gets the fallback row of its trade (ERSATZ), confidence low.

Rows, rates and Vergabeeinheiten marked ANNAHME were set from memory or as demo values:
they are to be checked and corrected.
"""

# --- Vergabeeinheiten: key → (ATV, name) ------------------------------------------------
# ATV numbers of VOB/C as of 2019/2023, written from memory. ANNAHME where the split of one
# ATV into two Vergabeeinheiten (Fenster / Metallbau, Fertigteile) follows the demo LVs.
VERGABEEINHEITEN = {
    "erd": ("DIN 18300", "Erdarbeiten"),
    "spezialtiefbau": ("DIN 18301, 18304", "Bohr-, Ramm- und Pressarbeiten (Pfähle)"),  # ANNAHME
    "pflaster": ("DIN 18318", "Pflasterdecken und Plattenbeläge"),
    "landschaft": ("DIN 18320", "Landschaftsbauarbeiten, Dachbegrünung"),
    "mauer": ("DIN 18330", "Mauerarbeiten"),
    "beton": ("DIN 18331", "Betonarbeiten"),
    "fertigteil": ("DIN 18331", "Betonarbeiten, Fertigteile"),  # ANNAHME: own Vergabeeinheit as in the Kastanienhof
    "naturstein": ("DIN 18332", "Naturwerksteinarbeiten"),
    "betonwerkstein": ("DIN 18333", "Betonwerksteinarbeiten"),
    "zimmer": ("DIN 18334", "Zimmer- und Holzbauarbeiten"),
    "stahlbau": ("DIN 18335", "Stahlbauarbeiten"),
    "abdichtung": ("DIN 18336", "Abdichtungsarbeiten"),
    "dach": ("DIN 18338", "Dachdeckungs- und Dachabdichtungsarbeiten"),
    "klempner": ("DIN 18339", "Klempnerarbeiten"),
    "trockenbau": ("DIN 18340", "Trockenbauarbeiten"),
    "wdvs": ("DIN 18345", "Wärmedämm-Verbundsysteme"),
    "putz": ("DIN 18350", "Putz- und Stuckarbeiten"),
    "vhf": ("DIN 18351", "Vorgehängte hinterlüftete Fassaden"),
    "fassade_fertigteil": ("DIN 18331 / 18351", "Betonfertigteile Fassade"),  # ANNAHME
    "fliesen": ("DIN 18352", "Fliesen- und Plattenarbeiten"),
    "estrich": ("DIN 18353", "Estricharbeiten"),
    "gussasphalt": ("DIN 18354", "Gussasphaltarbeiten"),
    "tischler": ("DIN 18355", "Tischlerarbeiten"),
    "parkett": ("DIN 18356", "Parkett- und Holzpflasterarbeiten"),
    "rollladen": ("DIN 18358", "Rollladenarbeiten, Sonnenschutz"),
    "fenster": ("DIN 18360, 18361", "Fensterarbeiten"),  # ANNAHME: windows and post-and-rail glazing, as Los 08 Ziegelhof
    "fassade": ("DIN 18360, 18361", "Fassade, Metallbau"),  # element façades, as the Kastanienhof
    "metallbau": ("DIN 18360", "Metallbauarbeiten"),
    "glastrenn": ("DIN 18360, 18361", "Glastrennwände"),  # ANNAHME
    "maler": ("DIN 18363", "Maler- und Lackierarbeiten"),
    "bodenbelag": ("DIN 18365", "Bodenbelagarbeiten"),
    "tapezier": ("DIN 18366", "Tapezierarbeiten"),
    "lueftung": ("DIN 18379", "Raumlufttechnische Anlagen"),
    "heizung": ("DIN 18380", "Heizanlagen"),
    "sanitaer": ("DIN 18381", "Gas-, Wasser- und Entwässerungsanlagen"),
    "elektro": ("DIN 18382", "Elektrische Anlagen"),
    "blitzschutz": ("DIN 18384", "Blitzschutzanlagen"),
    "aufzug": ("DIN 18385", "Förderanlagen, Aufzugsanlagen"),
    "ga": ("DIN 18386", "Gebäudeautomation"),
    "daemmung_tga": ("DIN 18421", "Dämm- und Brandschutzarbeiten an technischen Anlagen"),
    "geruest": ("DIN 18451", "Gerüstarbeiten"),
    "tga": ("DIN 18379–18386", "Technische Gebäudeausrüstung, Art unbekannt"),  # fallback only
}


def ve_text(schluessel: str) -> str:
    """'DIN 18350 Putz- und Stuckarbeiten'."""
    din, name = VERGABEEINHEITEN[schluessel]
    return f"{din} {name}"


# --- Work steps: (name, predecessors on the same section and storey) --------------------
# The 17 trades of today keep their names and predecessors (app/engine.js NACH), so stored
# rules and rates still apply. New steps and every predecessor added to an old step are
# ANNAHME: to be confirmed.
STUFEN = [
    ("Erdarbeiten", []),                                                      # ANNAHME new
    ("Gründung", ["Erdarbeiten"]),                                            # ANNAHME + Erdarbeiten
    ("Rohbau Wände und Stützen", ["Gründung"]),
    ("Rohbau Decken", ["Rohbau Wände und Stützen"]),
    ("Abdichtung (Bauwerk)", ["Rohbau Wände und Stützen"]),                   # ANNAHME new
    ("Verfüllung", ["Abdichtung (Bauwerk)"]),                                 # ANNAHME new
    ("Mauerwerk (nichttragend)", ["Rohbau Wände und Stützen", "Rohbau Decken"]),  # ANNAHME new
    ("Dach", ["Rohbau Decken"]),
    ("Dachabdichtung", ["Rohbau Decken", "Dach"]),                            # ANNAHME new
    ("Dachbegrünung", ["Dachabdichtung"]),                                    # ANNAHME new
    ("Fassade und Fenster", ["Rohbau Decken", "Mauerwerk (nichttragend)"]),  # ANNAHME + Mauerwerk
    ("Klempner", ["Dachabdichtung", "Fassade und Fenster"]),                  # ANNAHME new
    ("WDVS / Außenputz", ["Fassade und Fenster"]),                            # ANNAHME new
    ("Fassadenbekleidung", ["Fassade und Fenster"]),
    ("Sonnenschutz", ["WDVS / Außenputz", "Fassadenbekleidung"]),             # ANNAHME new
    ("Lüftung", ["Fassade und Fenster"]),
    ("Heizung/Sanitär Rohinstallation", ["Fassade und Fenster"]),
    ("Elektro Rohinstallation", ["Fassade und Fenster"]),
    ("Aufzug", ["Fassade und Fenster", "Elektro Rohinstallation"]),           # ANNAHME new
    ("Innenputz", ["Lüftung", "Heizung/Sanitär Rohinstallation", "Elektro Rohinstallation"]),  # ANNAHME new
    ("Trockenbau", ["Lüftung", "Heizung/Sanitär Rohinstallation", "Elektro Rohinstallation"]),
    ("Estrich", ["Trockenbau", "Innenputz", "Abdichtung (Bauwerk)"]),         # ANNAHME + Innenputz, Abdichtung
    ("Fliesen", ["Estrich"]),
    ("Unterdecken", ["Estrich"]),
    ("Betonwerkstein", ["Estrich"]),                                          # ANNAHME new
    ("Metallbau (Geländer)", ["Betonwerkstein"]),                             # ANNAHME new
    ("Maler", ["Unterdecken", "Fliesen", "Trockenbau", "Innenputz"]),           # + Innenputz (T7, drying gap)
    ("Glastrennwände", ["Maler"]),                                            # ANNAHME new
    ("Bodenbelag", ["Maler", "Estrich"]),                                     # + Estrich (T7, drying gap)
    ("Innentüren", ["Bodenbelag"]),
    ("Einbauten", ["Bodenbelag", "Maler"]),                                   # ANNAHME new
    ("Haustechnik Endmontage", ["Maler"]),
    ("Außenanlagen", ["Sonnenschutz", "Klempner"]),                           # ANNAHME new: after the façade and the roof edge (scaffold gone)
]
ALTE_STUFEN = ("Gründung", "Rohbau Wände und Stützen", "Rohbau Decken", "Dach", "Fassade und Fenster",
               "Fassadenbekleidung", "Lüftung", "Heizung/Sanitär Rohinstallation", "Elektro Rohinstallation",
               "Trockenbau", "Estrich", "Fliesen", "Unterdecken", "Maler", "Bodenbelag", "Innentüren",
               "Haustechnik Endmontage")

# --- Words (German, English, Dutch, French, as STICHWORTE in analyse.py) ----------------
FERTIGTEIL = r"fertigteil|precast|prefab|préfabriqu|geprefabriceerd|\bft-"
MAUERWERK = (r"mauerwerk|masonry|metsel|kalksand|\bks\b|ziegel|brick|baksteen|\bcmu\b|porenbeton|gasbeton|poroton|"
             r"hochlochziegel|parpaing|brique|kalkzandsteen|\bblock")
HOLZ = r"holz|\bwood|timber|\bbois\b|\bhout|\bbsh\b|\bkvh\b|glulam|brettschicht|brettsperr|\bclt\b|lärche|fichte"
STAHL = r"\bstahl\b|stahlträger|stahlstütze|\bsteel\b|\bacier\b|\bstaal\b|\bhe[abm]\b|\bipe\b|\bhea\d|\bheb\d|\bipe\d"
WDVS = r"wdvs|wärmedämm-?verbund|\betics\b|\beifs\b|buitengevelisolatie|\bite\b|isolation thermique par l"
ANSTRICH = r"anstrich|dispersion|farbe|maler|\bpaint|\bverf\b|peinture|lasur|\black\b|lackier|silikatfarbe"
FLIESE = r"fliese|feinsteinzeug|steingut|keramik|ceramic|\btegel|\btiles?\b|carrelage|faïence"
BETONWERKSTEIN = r"betonwerkstein|kunststein|terrazzo|cast stone|pierre reconstitu|\bbws\b"
PUTZRAUM = r"putzmittel|putzraum|putzkammer|putzräum"  # rooms for cleaning, not plaster
AUSSENBELAG = r"pflaster|plattenstreifen|splittbett|\bsplitt\b|paving|bestrating|pavage|dallage ext"
KELLER = r"keller|perimeter|erdberühr|basement|kelder|sous-sol|enterré"
NATURSTEIN = r"naturstein|naturwerkstein|granit|marmor|kalkstein|\bsandstein|travertin|basalt|natural stone|marble|natuursteen|pierre naturelle"


def _art(id, ve, name, kg, einheit, stufe, leistung, **regel):  # noqa: A002 — the catalogue's column name
    return {"id": id, "ve": ve, "name": name, "kg": kg, "einheit": einheit, "stufe": stufe,
            "leistung": leistung, "regel": regel}


ARTEN = [
    # ---------------------------------------------------------------- Erdarbeiten, Gründung
    _art("erd.baugrube", "erd", "Baugrube ausheben", "311", "St", "Erdarbeiten", 0.1,  # ANNAHME 10 Tage je Baugrube
         namen=r"baugrube|aushub|excavation|uitgraving|ontgraving|fouille|déblai"),
    _art("erd.verfuellung", "erd", "Arbeitsraum verfüllen", "311", "St", "Verfüllung", 0.2,  # ANNAHME
         namen=r"verfüll|hinterfüll|backfill|aanvull|remblai"),
    _art("pfahl", "spezialtiefbau", "Gründungspfähle", "323", "m³", "Gründung", 20,  # ANNAHME
         klassen=("IfcPile",)),
    _art("beton.fundament", "beton", "Fundamente (Einzel-, Streifenfundamente)", "322", "m³", "Gründung", 40,
         klassen=("IfcFooting",)),
    _art("beton.bodenplatte", "beton", "Bodenplatte, Sohle", "322", "m³", "Gründung", 40,
         klassen=("IfcSlab",), typen=("BASESLAB",)),
    _art("sanitaer.grundleitung", "sanitaer", "Grundleitungen", "411", "m", "Gründung", 25,  # ANNAHME
         klassen=("IfcPipeSegment", "IfcPipeFitting"), worte=r"grundleitung|unter der bodenplatte|underground|riool|sous dallage"),
    # ---------------------------------------------------------------- Mauerwerk
    _art("mauer.tragend", "mauer", "Tragendes Mauerwerk", "331 (außen) / 341 (innen)", "m²",
         "Rohbau Wände und Stützen", 15,  # ANNAHME
         klassen=("IfcWall",), worte=MAUERWERK, kostengruppen=("331", "341")),
    _art("mauer.ausfachung", "mauer", "Ausfachung der Außenwände (nichttragend)", "332", "m²",
         "Mauerwerk (nichttragend)", 15,  # ANNAHME
         klassen=("IfcWall",), worte=MAUERWERK, kostengruppen=("332",)),
    _art("mauer.innen", "mauer", "Nichttragende Innenwände, Schachtwände (Mauerwerk)", "342", "m²",
         "Mauerwerk (nichttragend)", 18,  # ANNAHME
         klassen=("IfcWall",), worte=MAUERWERK, kostengruppen=("342",)),
    _art("mauer.kamin", "mauer", "Schornstein", "331 / 341 (mit den Wänden); Abgasanlage 421", "St",
         "Rohbau Wände und Stützen", 1,  # ANNAHME
         klassen=("IfcChimney",)),
    # ---------------------------------------------------------------- Beton (Ortbeton)
    _art("beton.attika", "beton", "Attika, Brüstung (Ortbeton)", "332", "m²", "Rohbau Wände und Stützen", 30,
         klassen=("IfcWall",), typen=("PARAPET",)),
    _art("beton.wand", "beton", "Stahlbetonwände", "331 (außen, tragend) / 341 (innen, tragend) / 332, 342 (nichttragend)",
         "m²", "Rohbau Wände und Stützen", 30,
         klassen=("IfcWall",), gewerke=("Rohbau Wände und Stützen",)),
    _art("beton.stuetze", "beton", "Stützen (Ortbeton)", "333 (in der Fassade) / 343 (innen)", "m³",
         "Rohbau Wände und Stützen", 4,
         klassen=("IfcColumn",)),
    _art("beton.dach", "beton", "Dachdecke (Ortbeton)", "361", "m³", "Rohbau Decken", 25,
         klassen=("IfcSlab",), kostengruppen=("361",)),
    _art("beton.decke", "beton", "Geschossdecken (Ortbeton)", "351", "m³", "Rohbau Decken", 25,
         klassen=("IfcSlab",), gewerke=("Rohbau Decken",)),
    _art("beton.unterzug", "beton", "Unterzüge, Träger (Ortbeton)", "351", "m³", "Rohbau Decken", 25,
         klassen=("IfcBeam",), gewerke=("Rohbau Decken",)),
    _art("beton.konsole", "beton", "Konsolen (Ortbeton)", "351", "St", "Rohbau Decken", 6,  # ANNAHME
         namen=r"konsole|corbel|console|kraagstuk"),
    _art("beton.treppe", "beton", "Treppen, Podeste (Ortbeton)", "351", "St", "Rohbau Decken", 2,
         klassen=("IfcStair", "IfcStairFlight", "IfcRamp", "IfcRampFlight")),
    # ---------------------------------------------------------------- Fertigteile
    _art("fertigteil.stuetze", "fertigteil", "Fertigteilstützen", "333 (in der Fassade) / 343 (innen)", "m³",
         "Rohbau Wände und Stützen", 6,  # ANNAHME
         klassen=("IfcColumn",), worte=FERTIGTEIL),
    _art("fertigteil.attika", "fertigteil", "Attika-Fertigteile", "332", "m²", "Rohbau Wände und Stützen", 40,  # ANNAHME
         klassen=("IfcWall",), typen=("PARAPET",), worte=FERTIGTEIL),
    _art("fertigteil.wand", "fertigteil", "Fertigteilwände", "331 / 341", "m²", "Rohbau Wände und Stützen", 60,  # ANNAHME
         klassen=("IfcWall",), worte=FERTIGTEIL, gewerke=("Rohbau Wände und Stützen",)),
    _art("fertigteil.unterzug", "fertigteil", "Fertigteil-Unterzüge", "351", "m³", "Rohbau Decken", 12,  # ANNAHME
         klassen=("IfcBeam",), worte=FERTIGTEIL),
    _art("fertigteil.dach", "fertigteil", "Fertigteil-Dachplatten", "361", "m³", "Rohbau Decken", 40,  # ANNAHME
         klassen=("IfcSlab",), worte=FERTIGTEIL, kostengruppen=("361",)),
    _art("fertigteil.decke", "fertigteil", "Fertigteil-Deckenplatten", "351", "m³", "Rohbau Decken", 40,  # ANNAHME
         klassen=("IfcSlab",), worte=FERTIGTEIL, gewerke=("Rohbau Decken",)),
    _art("fertigteil.treppe", "fertigteil", "Fertigteil-Treppenläufe", "351", "St", "Rohbau Decken", 4,  # ANNAHME
         klassen=("IfcStair", "IfcStairFlight"), worte=FERTIGTEIL),
    # ---------------------------------------------------------------- Holz, Stahl
    _art("holz.dachtragwerk", "zimmer", "Dachtragwerk aus Holz (Sparren, Pfetten)", "361", "m³", "Dach", 3,  # ANNAHME
         klassen=("IfcBeam", "IfcMember"), gewerke=("Dach",)),
    _art("holz.balken", "zimmer", "Holzbalken, Holzträger", "351", "m³", "Rohbau Decken", 3,  # ANNAHME
         klassen=("IfcBeam",), worte=HOLZ),
    _art("holz.stuetze", "zimmer", "Holzstützen, Holzstäbe", "333 / 343", "m³", "Rohbau Wände und Stützen", 3,  # ANNAHME
         klassen=("IfcColumn", "IfcMember"), worte=HOLZ),
    _art("holz.wand", "zimmer", "Holzwände (Holzrahmen, Brettsperrholz)", "331 / 341", "m²",
         "Rohbau Wände und Stützen", 40,  # ANNAHME
         klassen=("IfcWall",), worte=HOLZ, ohne=MAUERWERK + r"|beton|concrete|gips|plaster", gewerke=("Rohbau Wände und Stützen",)),
    _art("stahl.traeger", "stahlbau", "Stahlträger", "351", "m³", "Rohbau Decken", 2,  # ANNAHME
         klassen=("IfcBeam",), worte=STAHL, ohne=r"beton|concrete|béton"),
    _art("stahl.stuetze", "stahlbau", "Stahlstützen, Stahlstäbe", "333 / 343", "m³", "Rohbau Wände und Stützen", 2,  # ANNAHME
         klassen=("IfcColumn", "IfcMember"), worte=STAHL, ohne=r"beton|concrete|béton"),
    _art("stahl.stab", "stahlbau", "Stäbe, Tragwerk unbekannt", "333 / 343", "St", "Rohbau Wände und Stützen", 6,  # ANNAHME
         klassen=("IfcMember",), gewerke=("Rohbau Wände und Stützen",)),
    # ---------------------------------------------------------------- Abdichtung (Bauwerk)
    _art("abdichtung.bodenplatte", "abdichtung", "Abdichtung auf / unter der Bodenplatte", "325", "m²",
         "Abdichtung (Bauwerk)", 60,  # ANNAHME
         klassen=("IfcCovering",), kostengruppen=("325",)),
    _art("abdichtung.kellerwand", "abdichtung", "Abdichtung und Perimeterdämmung der Kelleraußenwände",
         "335 (KG 325, wenn als Gründung gezählt)", "m²", "Abdichtung (Bauwerk)", 50,  # ANNAHME
         klassen=("IfcCovering",), worte=KELLER + r"|bodenplatte",
         ohne=WDVS + r"|sockel"),
    # ---------------------------------------------------------------- Dach
    _art("dach.oeffnung", "dach", "Dachausstieg, Rauchabzug, Lichtkuppel", "362", "St", "Dachabdichtung", 2,  # ANNAHME
         klassen=("IfcDoor", "IfcWindow"), gewerke=("Dach",)),
    _art("dach.aufkantung", "dach", "Aufkantungen an Attika und Überfahrt", "363", "m²", "Dachabdichtung", 30,  # ANNAHME
         klassen=("IfcCovering",), worte=r"aufkantung|upstand|opstand|relevé"),
    _art("dach.abdichtung", "dach", "Dachabdichtung (Flachdach, Hofdecke)", "363", "m²", "Dachabdichtung", 150,
         klassen=("IfcCovering",), worte=r"abdichtung|bitumen|membran|dampfsperre|kunststoffbahn|waterproof|vapour|"
                                         r"\bvapor|dakbedekking|étanch|pare-vapeur|\bepdm\b|\bfpo\b", ohne=KELLER),
    _art("dach.daemmung", "dach", "Dachdämmung, Gefälledämmung", "363", "m²", "Dachabdichtung", 150,
         klassen=("IfcCovering",), worte=r"dämm|insulation|isolatie|isolant|xps|\beps\b|gefälle", ohne=KELLER, gewerke=("Dach",)),
    _art("dach.deckung", "dach", "Dachdeckung (Ziegel, Schiefer, Blech)", "363", "m²", "Dach", 80,  # ANNAHME
         klassen=("IfcCovering", "IfcRoof"), worte=r"dachziegel|dachstein|schiefer|\bslate|roof tile|dakpan|ardoise|tuile|"
                                                    r"stehfalz|trapezblech"),
    _art("dach.dach", "dach", "Dach (als ein Bauteil)", "361", "m²", "Dach", 150,
         klassen=("IfcRoof",)),
    _art("begruenung", "landschaft", "Dachbegrünung, Hofbegrünung (Wurzelschutz, Dränage, Substrat)", "363", "m²",
         "Dachbegrünung", 100,  # ANNAHME
         klassen=("IfcCovering",), worte=r"substrat|wurzelschutz|begrünung|gründach|drän|green roof|vegetat|sedum|"
                                         r"groendak|végétalis|drainage|bepflanz|planting|beplanting|plantation"),
    # ---------------------------------------------------------------- Klempner
    _art("klempner.attika", "klempner", "Attika-Abdeckung, Mauerabdeckung", "363", "m²", "Klempner", 40,  # ANNAHME
         klassen=("IfcCovering", "IfcPlate"), worte=r"attika-?abdeckung|mauerabdeckung|coping|muurafdekking|couvertine"),
    _art("klempner.fensterbank", "klempner", "Außenfensterbänke", "334", "m²", "Klempner", 40,  # ANNAHME
         klassen=("IfcCovering", "IfcPlate"), worte=r"außenfensterbank|fensterbank,? au(ß|ss)en|sohlbank|external sill|"
                                                    r"waterslag|appui de fenêtre|bavette"),
    _art("klempner.rinne", "klempner", "Dachrinnen, Fallrohre", "363", "m", "Klempner", 40,  # ANNAHME
         worte=r"dachrinne|regenrinne|fallrohr|gutter|downpipe|regenpijp|dakgoot|gouttière|descente"),
    # ---------------------------------------------------------------- Fenster, Fassade
    _art("fenster.fenster", "fenster", "Fenster", "334", "St", "Fassade und Fenster", 8,
         klassen=("IfcWindow",)),
    _art("fenster.pfosten_riegel", "fenster", "Pfosten-Riegel-Fassade", "337", "m²", "Fassade und Fenster", 40,
         klassen=("IfcCurtainWall", "IfcWindow", "IfcMember", "IfcPlate"), worte=r"pfosten|riegel|glasfassade|mullion|stick|"
                                                                                r"vliesgevel|mur rideau"),
    _art("fenster.aussentuer", "fenster", "Außentüren (im Fensterlos)", "334", "St", "Fassade und Fenster", 8,
         klassen=("IfcDoor",), gewerke=("Fassade und Fenster",)),
    _art("fenster.fensterbank_innen", "fenster", "Innenfensterbänke", "345 (336 an der Außenwand)", "m²",
         "Innenputz", 30,  # ANNAHME: set after the plaster, before the paint
         klassen=("IfcCovering", "IfcPlate"), worte=r"innenfensterbank|fensterbank,? innen|window ?board|binnenvensterbank|"
                                                    r"tablette"),
    _art("fassade.element", "fassade", "Elementfassade (Fassadenelemente)", "337", "m²", "Fassade und Fenster", 40,
         klassen=("IfcCurtainWall", "IfcPlate", "IfcMember"), worte=r"fassadenelement|elementfassade|unitized|element"),
    _art("fassade.vorhang", "fassade", "Vorhangfassade, Bauart unbekannt", "337", "m²", "Fassade und Fenster", 40,
         klassen=("IfcCurtainWall", "IfcMember", "IfcPlate"), gewerke=("Fassade und Fenster",)),
    _art("glastrenn.wand", "glastrenn", "Glastrennwände", "346", "m²", "Glastrennwände", 20,  # ANNAHME
         klassen=("IfcCurtainWall", "IfcWall", "IfcPlate"), kostengruppen=("346",)),
    _art("glastrenn.wand_wort", "glastrenn", "Glastrennwände (nach Name)", "346", "m²", "Glastrennwände", 20,  # ANNAHME
         klassen=("IfcCurtainWall", "IfcWall"), worte=r"glastrenn|glass partition|glazen wand|cloison vitrée"),
    _art("glastrenn.tuer", "glastrenn", "Ganzglastüren", "344", "St", "Glastrennwände", 6,  # ANNAHME
         klassen=("IfcDoor",), worte=r"ganzglas|glastür|glass door|glazen deur|porte vitrée"),
    _art("rollladen.sonnenschutz", "rollladen", "Raffstore, Rollladen, Sonnenschutz", "338", "St", "Sonnenschutz", 10,  # ANNAHME
         klassen=("IfcShadingDevice",)),
    # ---------------------------------------------------------------- Fassadenbekleidung, WDVS, Putz
    _art("wdvs.laibung", "wdvs", "WDVS Laibungen", "335", "m²", "WDVS / Außenputz", 15,  # ANNAHME
         klassen=("IfcCovering",), worte=r"(?=.*(" + WDVS + r"))(?=.*(laibung|reveal|dagkant|tableau))"),
    _art("wdvs.sockel", "wdvs", "WDVS Sockel (Perimeterdämmung, Sockelputz)", "335", "m²", "WDVS / Außenputz", 20,  # ANNAHME
         klassen=("IfcCovering",), worte=r"(?=.*(" + WDVS + r"))(?=.*(sockel|plinth|plint|soubassement))"),
    _art("wdvs.flaeche", "wdvs", "Wärmedämm-Verbundsystem (Fläche)", "335", "m²", "WDVS / Außenputz", 25,  # ANNAHME
         klassen=("IfcCovering",), worte=WDVS),
    _art("wdvs.daemmung", "wdvs", "Außendämmung der Wand (WDVS angenommen)", "335", "m²", "WDVS / Außenputz", 25,  # ANNAHME
         klassen=("IfcCovering",), typen=("INSULATION",), gewerke=("Fassadenbekleidung",)),
    _art("putz.aussen", "putz", "Außenputz", "335", "m²", "WDVS / Außenputz", 40,  # ANNAHME
         klassen=("IfcCovering",), worte=r"außenputz|aussenputz|fassadenputz|exterior render|buitenpleister|enduit extérieur",
         ohne=WDVS + "|" + PUTZRAUM),
    _art("putz.innen", "putz", "Innenputz", "345 (Innenwand) / 336 (Innenseite Außenwand)", "m²", "Innenputz", 35,  # rate as termine.py (T7)
         klassen=("IfcCovering",), worte=r"putz|plaster(?!board)|pleister|enduit|kalkgips|gipsputz",
         ohne=WDVS + r"|außenputz|aussenputz|oberputz|sockelputz|laibung|" + PUTZRAUM),
    _art("putz.decke", "putz", "Deckenputz", "354", "m²", "Innenputz", 35,  # rate as termine.py (T7)
         klassen=("IfcCovering",), typen=("CEILING",), worte=r"putz|plaster(?!board)|pleister|enduit",
         ohne=WDVS + r"|abgehängt|suspended|" + PUTZRAUM),
    _art("fassade_fertigteil.platte", "fassade_fertigteil", "Betonfertigteile vor der Fassade (Brüstungsbänder)", "335", "m²",
         "Fassadenbekleidung", 30,  # ANNAHME
         klassen=("IfcCovering", "IfcPlate"), worte=FERTIGTEIL, gewerke=("Fassadenbekleidung",)),
    _art("vhf.bekleidung", "vhf", "Vorgehängte Fassadenbekleidung", "335 (außen) / 354 (Untersicht)", "m²",
         "Fassadenbekleidung", 35,
         klassen=("IfcCovering", "IfcPlate"), worte=r"bekleidung|cladding|hinterlüftet|vorgehängt|gevelbekleding|bardage|"
                                                    r"cortenstahl|corten|glasfaserbeton|\bgfb\b|untersicht",
         ohne=FERTIGTEIL + "|" + WDVS),
    # ---------------------------------------------------------------- Trockenbau
    _art("trockenbau.vorwand", "trockenbau", "Installationswände, Vorsatzschalen, Schachtbekleidungen",
         "345 (Bekleidung) / 342 (frei stehend)", "m²", "Trockenbau", 25,  # rate as termine.py (T7)
         klassen=("IfcWall", "IfcCovering"), worte=r"vorwand|vorsatzschale|installationswand|schachtbekleidung|lining|"
                                                   r"voorzetwand|doublage", ohne=FLIESE, gewerke=("Trockenbau",)),
    _art("trockenbau.wand", "trockenbau", "Ständerwände (Flur- und Trennwände)", "342", "m²", "Trockenbau", 25,  # rate as termine.py (T7)
         klassen=("IfcWall",), gewerke=("Trockenbau",)),
    _art("trockenbau.segel", "trockenbau", "Akustiksegel", "354", "m²", "Unterdecken", 30,  # rate as termine.py (T7)
         klassen=("IfcCovering",), worte=r"akustiksegel|\bsegel\b|baffle|acoustic (island|panel)|eiland|îlot"),
    _art("trockenbau.unterdecke", "trockenbau", "Abgehängte Unterdecken", "354", "m²", "Unterdecken", 30,  # rate as termine.py (T7)
         klassen=("IfcCovering",), gewerke=("Unterdecken",)),
    # ---------------------------------------------------------------- Estrich, Beläge
    _art("estrich.estrich", "estrich", "Estrich (schwimmend, Verbund)", "353 / 324 (auf der Bodenplatte)", "m²", "Estrich", 90,  # rate as termine.py (T7)
         klassen=("IfcCovering", "IfcSlab"), worte=r"estrich|screed|dekvloer|chape|anhydrit|fußbodenaufbau|bodenaufbau",
         ohne=r"beschichtung|epoxid|coating"),
    _art("estrich.daemmung", "estrich", "Trittschall- und Wärmedämmung unter dem Estrich", "353 / 324", "m²", "Estrich", 90,  # rate as termine.py (T7)
         klassen=("IfcCovering",), typen=("INSULATION",), gewerke=("Estrich",)),
    _art("gussasphalt", "gussasphalt", "Gussasphaltestrich", "353 / 324", "m²", "Estrich", 90,  # rate as termine.py (T7)
         klassen=("IfcCovering", "IfcSlab"), worte=r"gussasphalt|mastic asphalt|gietasfalt|asphalte coulé"),
    _art("fliesen.wand", "fliesen", "Wandfliesen", "345 (Innenwand) / 336 (Innenseite Außenwand)", "m²", "Fliesen", 20,  # rate as termine.py (T7)
         klassen=("IfcCovering",), worte=FLIESE, ohne=r"teppich|carpet|tapijt|bodenfliese|floor tile", typen=("CLADDING",)),
    _art("fliesen.boden", "fliesen", "Bodenfliesen", "353 / 324", "m²", "Fliesen", 20,  # rate as termine.py (T7)
         klassen=("IfcCovering", "IfcSlab"), worte=FLIESE, ohne=r"teppich|carpet|tapijt|moquette|wandfliese"),
    _art("fliesen.sockel", "fliesen", "Fliesensockel", "353", "m²", "Fliesen", 20,  # rate as termine.py (T7)
         klassen=("IfcCovering",), typen=("SKIRTINGBOARD",), worte=FLIESE),
    _art("betonwerkstein.treppe", "betonwerkstein", "Stufen- und Podestbeläge (Betonwerkstein)", "353 / 324", "m²",
         "Betonwerkstein", 15,  # ANNAHME
         klassen=("IfcCovering",), worte=r"(?=.*(" + BETONWERKSTEIN + r"))(?=.*(stufe|podest|tritt|stair|tread|trede|marche))",
         ohne=r"fensterbank|window ?board"),
    _art("betonwerkstein.boden", "betonwerkstein", "Bodenbelag Betonwerkstein", "353 / 324", "m²", "Betonwerkstein", 25,  # ANNAHME
         klassen=("IfcCovering", "IfcSlab"), worte=BETONWERKSTEIN, ohne=r"fensterbank|window ?board"),
    _art("betonwerkstein.sockel", "betonwerkstein", "Sockel Betonwerkstein", "353 / 324", "m²", "Betonwerkstein", 25,  # ANNAHME
         klassen=("IfcCovering",), typen=("SKIRTINGBOARD",), worte=BETONWERKSTEIN),
    _art("naturstein.belag", "naturstein", "Naturwerksteinbeläge", "353 / 324", "m²", "Betonwerkstein", 20,  # ANNAHME
         klassen=("IfcCovering", "IfcSlab"), worte=NATURSTEIN),
    _art("bodenbelag.sockel", "bodenbelag", "Sockelleisten", "353", "m²", "Bodenbelag", 25,  # rate as termine.py (T7)
         klassen=("IfcCovering",), typen=("SKIRTINGBOARD",), worte=r"sockel|skirting|plint|plinthe",
         ohne=BETONWERKSTEIN + "|" + FLIESE + "|" + NATURSTEIN),
    _art("bodenbelag.textil", "bodenbelag", "Teppichboden", "353", "m²", "Bodenbelag", 25,  # rate as termine.py (T7)
         klassen=("IfcCovering", "IfcSlab"), worte=r"^(?!.*linoleum).*(teppich|carpet|tapijt|moquette|velours|nadelvlies)"),
    _art("bodenbelag.matte", "bodenbelag", "Sauberlaufmatten", "353", "m²", "Bodenbelag", 60,  # ANNAHME
         klassen=("IfcCovering",), worte=r"sauberlauf|fußmatte|entrance mat|schoonloopmat|paillasson|tapis d'entrée"),
    _art("bodenbelag.elastisch", "bodenbelag", "Elastische Beläge (Linoleum, Kautschuk, Vinyl)", "353", "m²", "Bodenbelag", 25,  # rate as termine.py (T7)
         klassen=("IfcCovering", "IfcSlab"), worte=r"linoleum|kautschuk|vinyl|\bpvc\b|\blvt\b|rubber|marmoleum|bodenbelag|"
                                                   r"laminat|vloerbedekking|finish floor", ohne=AUSSENBELAG),
    _art("parkett", "parkett", "Parkett, Holzdielen", "353", "m²", "Bodenbelag", 40,  # ANNAHME
         klassen=("IfcCovering", "IfcSlab"), worte=r"parkett|parquet|holzdiele|holzboden|wood floor|houten vloer"),
    # ---------------------------------------------------------------- Maler, Tapezierer
    _art("maler.boden", "maler", "Bodenbeschichtung", "353 / 324 (auf der Bodenplatte)", "m²", "Maler", 50,  # rate as termine.py (T7)
         klassen=("IfcCovering",), worte=r"bodenbeschichtung|epoxid|floor coating|vloercoating|résine de sol|beschichtung"),
    _art("maler.decke", "maler", "Deckenanstrich (Untersichten, Unterzüge)", "354", "m²", "Maler", 50,  # rate as termine.py (T7)
         klassen=("IfcCovering",), typen=("CEILING",), worte=ANSTRICH),
    _art("maler.wand", "maler", "Wandanstrich", "345 (Innenwand) / 336 (Innenseite Außenwand)", "m²", "Maler", 50,  # rate as termine.py (T7)
         klassen=("IfcCovering",), worte=ANSTRICH),
    _art("tapezier.wand", "tapezier", "Tapeten, Wandbekleidung aus Vlies", "345 / 336", "m²", "Maler", 80,  # ANNAHME
         klassen=("IfcCovering",), worte=r"tapete|tapezier|wallpaper|\bbehang|papier peint|raufaser"),
    # ---------------------------------------------------------------- Tischler, Metallbau
    _art("metallbau.tuer", "metallbau", "Stahltüren, Rohrrahmentüren (T30, RS)", "344 (innen) / 334 (außen)", "St",
         "Innentüren", 6,  # ANNAHME
         klassen=("IfcDoor",), worte=r"\bstahl\b|stahltür|rohrrahmen|\bt30|\bt90|rauchschutz|-rs\b|\bsteel\b|\bacier\b|"
                                     r"\bstaal\b|stalen|brandschutztür|fire ?door"),
    _art("metallbau.aussentuer", "metallbau", "Außentüren aus Stahl", "334", "St", "Fassade und Fenster", 6,  # ANNAHME
         klassen=("IfcDoor",), worte=r"\bstahl\b|stahltür|\bsteel\b|\bacier\b|\bstaal\b|stalen", gewerke=("Fassade und Fenster",)),
    _art("metallbau.gelaender", "metallbau", "Geländer", "359", "St", "Metallbau (Geländer)", 6,  # ANNAHME
         klassen=("IfcRailing",)),
    _art("metallbau.handlauf", "metallbau", "Handläufe", "359", "St", "Metallbau (Geländer)", 10,  # ANNAHME
         klassen=("IfcRailing",), typen=("HANDRAIL",)),
    _art("tischler.innentuer", "tischler", "Innentüren mit Zargen", "344", "St", "Innentüren", 5,  # rate as termine.py (T7)
         klassen=("IfcDoor",), gewerke=("Innentüren",)),
    _art("tischler.holztuer", "tischler", "Holztüren", "344", "St", "Innentüren", 5,  # rate as termine.py (T7)
         klassen=("IfcDoor",), worte=r"holz|\bwood|houten|\bbois\b", gewerke=("Innentüren",)),
    _art("tischler.einbau", "tischler", "Einbauten (Teeküchen, Tresen, Garderoben)", "381", "St", "Einbauten", 2,  # ANNAHME
         klassen=("IfcBuildingElementProxy", "IfcFurniture", "IfcFurnishingElement", "IfcSystemFurnitureElement"),
         namen=r"einbauschrank|teeküche|küchenzeile|tresen|garderobe|built-in|kitchenette|inbouwkast|placard"),
    # ---------------------------------------------------------------- Heizung, Sanitär
    _art("heizung.leitung", "heizung", "Heizungsleitungen", "422", "m", "Heizung/Sanitär Rohinstallation", 60,
         klassen=("IfcPipeSegment", "IfcPipeFitting", "IfcValve", "IfcPump"), kostengruppen=("422",)),
    _art("heizung.erzeuger", "heizung", "Wärmeerzeuger", "421", "St", "Heizung/Sanitär Rohinstallation", 1,  # ANNAHME
         kostengruppen=("421",)),
    _art("heizung.heizkoerper", "heizung", "Heizkörper", "423", "St", "Haustechnik Endmontage", 30,
         klassen=("IfcSpaceHeater", "IfcRadiator")),
    _art("sanitaer.abwasser", "sanitaer", "Abwasserleitungen", "411", "m", "Heizung/Sanitär Rohinstallation", 60,
         klassen=("IfcPipeSegment", "IfcPipeFitting", "IfcValve", "IfcPump", "IfcTank", "IfcFlowSegment", "IfcFlowFitting"),
         kostengruppen=("411", "410")),
    _art("sanitaer.wasser", "sanitaer", "Trinkwasserleitungen", "412", "m", "Heizung/Sanitär Rohinstallation", 60,
         klassen=("IfcPipeSegment", "IfcPipeFitting", "IfcValve", "IfcPump", "IfcTank", "IfcFlowMeter"), kostengruppen=("412",)),
    _art("sanitaer.loeschwasser", "sanitaer", "Löschwasserleitungen, Sprinkler", "474", "m", "Heizung/Sanitär Rohinstallation", 60,  # ANNAHME
         kostengruppen=("474",)),
    _art("sanitaer.objekt", "sanitaer", "Sanitärobjekte (WC, Waschtisch, Urinal)", "412", "St", "Haustechnik Endmontage", 30,
         klassen=("IfcSanitaryTerminal",)),
    _art("sanitaer.ablauf", "sanitaer", "Abläufe (Dach, Hof, Boden)", "411 / 412", "St", "Haustechnik Endmontage", 30,
         klassen=("IfcWasteTerminal", "IfcStackTerminal")),
    # ---------------------------------------------------------------- Lüftung
    _art("lueftung.kanal", "lueftung", "Lüftungskanäle und -rohre", "431", "m", "Lüftung", 35,
         klassen=("IfcDuctSegment", "IfcDuctFitting", "IfcDamper", "IfcDuctSilencer")),
    _art("lueftung.geraet", "lueftung", "Lüftungsgeräte, Ventilatoren", "431", "St", "Lüftung", 1,  # ANNAHME
         klassen=("IfcFan", "IfcUnitaryEquipment", "IfcAirToAirHeatRecovery", "IfcAirTerminalBox", "IfcFilter")),
    _art("lueftung.kaelte", "lueftung", "Kälteanlagen", "434", "St", "Heizung/Sanitär Rohinstallation", 1,  # ANNAHME
         kostengruppen=("434",)),
    _art("lueftung.auslass", "lueftung", "Luftauslässe", "431", "St", "Haustechnik Endmontage", 20,
         klassen=("IfcAirTerminal",)),
    # ---------------------------------------------------------------- Elektro, GA, Blitzschutz
    _art("elektro.trasse", "elektro", "Kabeltrassen, Kabel", "444", "m", "Elektro Rohinstallation", 80,
         klassen=("IfcCableCarrierSegment", "IfcCableSegment", "IfcCableCarrierFitting", "IfcCableFitting",
                  "IfcJunctionBox")),
    _art("elektro.leuchte", "elektro", "Leuchten", "445", "St", "Haustechnik Endmontage", 30,
         klassen=("IfcLightFixture", "IfcLamp")),
    _art("elektro.geraet", "elektro", "Schalter, Steckdosen, Verteiler", "444", "St", "Haustechnik Endmontage", 30,
         klassen=("IfcOutlet", "IfcSwitchingDevice", "IfcElectricDistributionBoard", "IfcProtectiveDevice",
                  "IfcElectricAppliance", "IfcElectricMotor", "IfcTransformer", "IfcElectricGenerator",
                  "IfcCommunicationsAppliance", "IfcAudioVisualAppliance")),
    _art("ga.feldgeraet", "ga", "Fühler, Regler, Stellantriebe", "480", "St", "Haustechnik Endmontage", 30,  # ANNAHME
         klassen=("IfcController", "IfcSensor", "IfcActuator", "IfcAlarm", "IfcUnitaryControlElement", "IfcFlowInstrument")),
    _art("blitzschutz", "blitzschutz", "Blitzschutz, Erdung", "446", "m", "Elektro Rohinstallation", 60,  # ANNAHME
         worte=r"blitzschutz|fangleitung|erdung|lightning|bliksem|paratonnerre"),
    _art("daemmung_tga.rohr", "daemmung_tga", "Dämmung von Rohren und Kanälen", "420 / 430", "m²",
         "Heizung/Sanitär Rohinstallation", 40,  # ANNAHME
         klassen=("IfcCovering",), typen=("WRAPPING",)),
    _art("sanitaer.sprinkler", "sanitaer", "Sprinklerköpfe", "474", "St", "Haustechnik Endmontage", 30,  # ANNAHME
         klassen=("IfcFireSuppressionTerminal",)),
    _art("aufzug", "aufzug", "Aufzüge", "461", "St", "Aufzug", round(1 / 45, 4),  # rate as termine.py (T7): 45 Arbeitstage je Aufzug mit TÜV-Abnahme
         klassen=("IfcTransportElement",)),
    _art("tga.sonstiges", "tga", "Haustechnik, Art unbekannt", "400", "St", "Haustechnik Endmontage", 30,
         gewerke=("Haustechnik Endmontage",)),
    # ---------------------------------------------------------------- without elements
    _art("geruest.fassade", "geruest", "Fassadengerüst (aus der Fassadenfläche, kein Element)", "392", "m²", "Fassade und Fenster",
         300),  # ANNAHME; no rule: the scaffold is a Zusatzvorgang
    _art("pflaster.belag", "pflaster", "Pflaster und Plattenbeläge außen", "520", "m²", "Außenanlagen", 40,  # ANNAHME
         klassen=("IfcCovering", "IfcSlab"), worte=AUSSENBELAG),
]

# Fallback row per trade of today: an element no row matches gets this one (confidence low)
ERSATZ = {
    "Gründung": "beton.fundament",
    "Rohbau Wände und Stützen": "beton.wand",
    "Rohbau Decken": "beton.decke",
    "Dach": "dach.abdichtung",
    "Fassade und Fenster": "fenster.fenster",
    "Fassadenbekleidung": "vhf.bekleidung",
    "Lüftung": "lueftung.kanal",
    "Heizung/Sanitär Rohinstallation": "sanitaer.wasser",
    "Elektro Rohinstallation": "elektro.trasse",
    "Trockenbau": "trockenbau.wand",
    "Estrich": "estrich.estrich",
    "Fliesen": "fliesen.wand",
    "Unterdecken": "trockenbau.unterdecke",
    "Maler": "maler.wand",
    "Bodenbelag": "bodenbelag.elastisch",
    "Innentüren": "tischler.innentuer",
    "Haustechnik Endmontage": "tga.sonstiges",
}

ART = {a["id"]: a for a in ARTEN}


def zeile_ohne_regel(art: dict) -> dict:
    """A row as the analysis JSON carries it (no IFC rule)."""
    din, name = VERGABEEINHEITEN[art["ve"]]
    return {"id": art["id"], "ve": f"{din} {name}", "name": art["name"], "kg": art["kg"], "einheit": art["einheit"],
            "stufe": art["stufe"], "leistung": art["leistung"]}


def stufen_json() -> list[dict]:
    """The ordered work steps with their predecessors, for the analysis JSON."""
    return [{"name": n, "nach": list(v), **({} if n in ALTE_STUFEN else {"neu": True})} for n, v in STUFEN]
