"""Einordnung: what an element of the model is and where it belongs in the schedule and the costs.

One call for the elements of one building, `einordnung(bauteile)`, gives per element
- the trade (`gewerk`, one of the 17 of `bauablauf/gewerke.py`) and the DIN 276 cost group (`kg`), with
  reason (`grund`) and confidence (`sicherheit`): from class, predefined type, names, materials, IsExternal,
  LoadBearing, distribution systems and the position on the building's outline (`einordnen`);
- the cost groups that depend on what an element lies on or against (the position rules, `_nach_lage`):
  a floor on the ground slab, a membrane at the foundation, paint on the inside of an exterior wall —
  this is why the call takes a whole building;
- the catalogue row (`art`), its Vergabeeinheit (`ve`), confidence and reason (`art_sicherheit`,
  `art_grund`): the best matching rule of `bauablauf/katalog.py`, else the trade's fallback row (`art_von`).

`bauablauf/analyse.py` calls it once per building. Needs only ifcopenshell (no geometry: the boxes come in).
"""

from __future__ import annotations

import re

import ifcopenshell
import ifcopenshell.util.element
import ifcopenshell.util.system

from bauablauf import katalog

# Keywords in German, English, Dutch and French: real models come from everywhere
STICHWORTE = [  # (regex on name/description/type/material, trade, cost group) — for coverings, mostly
    # Cost groups after DIN 276:2018-12: floor build-ups and coverings are 353 (Deckenbeläge;
    # 352 is Deckenöffnungen since 2018), on the ground slab 324 (see _nach_lage)
    (r"estrich|screed|dekvloer|chape", "Estrich", "353"),
    (r"linoleum|teppich|parkett|vinyl|kautschuk|bodenbelag|carpet|laminat|tapijt|vloerbedekking|moquette",
     "Bodenbelag", "353"),  # before tiles: "Teppichfliesen"
    (r"fliese|feinsteinzeug|keramik|tegel|\btiles?\b|carrelage|faïence", "Fliesen", None),
    (r"anstrich|dispersion|farbe|maler|tapete|\bpaint|verf\b|peinture|putz|plaster(?!board)|pleister|enduit",
     "Maler", None),
    (r"abhang|abgehängt|unterdecke|rasterdecke|gk-decke|gipskarton.*decke|deckenbekleid|systemdecke|"
     r"suspended|plafond|faux.plafond", "Unterdecken", "354"),
    (r"gründach|begrünung|substrat|abdichtung|dämmung|dachaufbau|bitumen|isolatie|insulation|isolation|"
     r"dakbedekking|membran|étanch|zink|zinc|klempner|flashing", "Dach", "363"),
    (r"cortenstahl|corten|gfb|glasfaserbeton|fassadenband|stirnband|bekleidung|untersicht|cladding|"
     r"gevelbekleding|bardage", "Fassadenbekleidung", None),
    (r"ständerwand|metallständer|trockenbau|gipsplatte|flurwand|\bstud\b|drywall|gypsum|plasterboard|"
     r"partition|metalstud|gipswand|cloison|placo", "Trockenbau", "342"),
]
# Walls: only trades a wall body can belong to (a paint layer in a wall's materials
# does not make the wall a painter's job)
STICHWORTE_WAND = ("Trockenbau", "Fassadenbekleidung")
MASSIV = r"beton|concrete|béton|mauerwerk|masonry|metsel|kalksand|ziegel|brick|\bcmu\b|block|stahlbeton|baksteen"
# Floor finishes modelled as slabs (Revit "Finish Floor", ArchiCAD layers)
STICHWORTE_BODEN = [
    (r"fliese|feinsteinzeug|keramik|ceramic|tegel|\btiles?\b|carrelage", "Fliesen"),
    (r"estrich|screed|dekvloer|chape|fußbodenaufbau|bodenaufbau|\bfb \d", "Estrich"),
    (r"parkett|linoleum|teppich|carpet|vinyl|laminat|wood floor|finish floor|holzboden|bodenbelag|"
     r"tapijt|vloerbedekking|moquette", "Bodenbelag"),
]
BODEN_GEWERKE = ("Estrich", "Fliesen", "Bodenbelag")
# Proxies (IfcBuildingElementProxy) and generic building-services elements without a
# type: what are they, by name? (first match wins)
TEXT_KLASSE = [
    (r"fenster|window|\braam|fenêtre|kozijn", "IfcWindow"),
    (r"\btür|türe|\bdoor|\bdeur|\bporte\b", "IfcDoor"),
    (r"treppe|\bstair|\btrap\b|escalier", "IfcStair"),
    (r"geländer|railing|handrail|leuning|balustrade|garde.corps", "IfcRailing"),
    (r"stütze|column|kolom|poteau", "IfcColumn"),
    (r"träger|unterzug|\bbeam|\bbalk|poutre", "IfcBeam"),
    (r"fundament|footing|fondation|fundering|semelle", "IfcFooting"),
    (r"bord de dalle|\bdalle\b|deckenplatte|\bslab\b", "IfcSlab"),
    (r"\bwand\b|\bwall\b|\bmur\b|voile", "IfcWall"),
    (r"\bdach\b|\broof\b|\bdak\b|toiture", "IfcRoof"),
    (r"lüftung|luftauslass|\bvent\b|vent\.|ventilat|rooster|grille|diffus", "IfcAirTerminal"),
    (r"leuchte|\blight|\blamp|luminaire", "IfcLightFixture"),
    (r"\bwc\b|waschtisch|toilet|\bsink\b|basin|lavabo|urinal|dusche|shower", "IfcSanitaryTerminal"),
    (r"heizkörper|radiator|radiateur", "IfcSpaceHeater"),
    (r"steckdose|outlet|socket|schalter|\bswitch", "IfcOutlet"),
    (r"\brohr\b|\bpipe\b|leiding", "IfcPipeSegment"),
    (r"lüftungskanal|\bduct\b|\bkanal\b|gaine", "IfcDuctSegment"),
]
# IFC2X3: building services elements whose meaning is in the type object
GENERISCH = {"IfcFlowSegment", "IfcFlowFitting", "IfcFlowTerminal", "IfcFlowController", "IfcFlowMovingDevice",
             "IfcFlowStorageDevice", "IfcFlowTreatmentDevice", "IfcEnergyConversionDevice",
             "IfcDistributionFlowElement", "IfcDistributionControlElement", "IfcDistributionElement",
             "IfcDistributionChamberElement", "IfcBuildingElementProxy", "IfcBuildingElementComponent"}
TYP_IN_KLASSE = {"IfcElectricHeaterType": "IfcSpaceHeater", "IfcGasTerminalType": "IfcBurner",
                 "IfcLightFixtureType": "IfcLightFixture", "IfcLampType": "IfcLamp"}


def ifc_klasse(element) -> str:
    """The element's class as the rules know it: IfcWallStandardCase → IfcWall,
    IFC2X3 IfcFlowSegment with an IfcPipeSegmentType → IfcPipeSegment."""
    cls = element.is_a()
    for endung in ("StandardCase", "ElementedCase"):
        if cls.endswith(endung) and cls != "Ifc" + endung:
            cls = cls[: -len(endung)]
    if cls in GENERISCH:
        typ = ifcopenshell.util.element.get_type(element)
        if typ is not None:
            tcls = typ.is_a()
            if tcls in TYP_IN_KLASSE:
                return TYP_IN_KLASSE[tcls]
            if tcls.endswith("Type") and tcls not in ("IfcBuildingElementProxyType", "IfcDistributionElementType",
                                                       "IfcDistributionControlElementType",
                                                       "IfcDistributionFlowElementType"):
                return tcls[:-4]
    return cls


def vordefiniert(element) -> str:
    """Predefined type of the element, else of its type object (IFC2X3 walls, doors,
    columns … carry it only on the type, if at all). '' if unknown."""
    pt = getattr(element, "PredefinedType", None)
    if pt and pt != "NOTDEFINED":
        return pt
    typ = ifcopenshell.util.element.get_type(element)
    tpt = getattr(typ, "PredefinedType", None) if typ is not None else None
    if tpt and tpt not in ("NOTDEFINED", "USERDEFINED"):
        return tpt
    return pt or ""


_PSETS: dict[int, dict] = {}


def _psets(element) -> dict:
    """Property sets of the element including its type's (cached for one analysis)."""
    try:
        return _PSETS[element.id()]
    except KeyError:
        p = _PSETS[element.id()] = ifcopenshell.util.element.get_psets(element, psets_only=True)
        return p


def _text(element, materialien: bool = True) -> str:
    teile = [element.Name or "", getattr(element, "Description", None) or "", getattr(element, "ObjectType", None) or ""]
    typ = ifcopenshell.util.element.get_type(element)
    if typ is not None:
        teile += [typ.Name or "", getattr(typ, "Description", None) or ""]
    if materialien:
        for material in ifcopenshell.util.element.get_materials(element) or []:
            teile.append(getattr(material, "Name", "") or "")
    return " ".join(teile).lower()


def _bool(wert):
    if isinstance(wert, bool) or wert is None:
        return wert
    s = str(wert).strip().strip(".").lower()
    if s in ("true", "t", "1", "yes", "ja", "wahr", "y"):
        return True
    if s in ("false", "f", "0", "no", "nein", "falsch", "n"):
        return False
    return None


def _common(element, name):
    for pset, werte in _psets(element).items():
        if pset.startswith("Pset_") and pset.endswith("Common") and name in werte:
            return _bool(werte[name])
    return None


def _system(element) -> str:
    try:
        return " ".join((s.Name or "") for s in ifcopenshell.util.system.get_element_systems(element)).lower()
    except Exception:  # noqa: BLE001 — older files without systems
        return ""


def einordnen(element, aussen_geom: bool | None, kontext: dict | None = None) -> dict:
    """Trade and DIN 276 cost group proposal for one element, with reason and confidence.
    `aussen_geom`: whether the element lies on the building's outline (geometry).
    `kontext`: {"eltern": class of the assembly it belongs to, "senkrecht": bool}."""
    kontext = kontext or {}
    cls = kontext.get("klasse") or ifc_klasse(element)
    pt = vordefiniert(element)
    text = _text(element)
    name_text = _text(element, materialien=False)
    eltern = kontext.get("eltern") or ""
    proxy = ""
    if cls in GENERISCH:  # proxy or a services element without type: read the name
        for muster, klasse in TEXT_KLASSE:
            if m := re.search(muster, name_text):
                proxy, cls = f"{element.is_a()} „{m.group(0).strip()}“ → ", klasse
                break
    aussen = _common(element, "IsExternal")
    tragend = _common(element, "LoadBearing")
    quelle_aussen = "Pset IsExternal"
    if aussen is None and aussen_geom is not None:
        aussen, quelle_aussen = aussen_geom, "Lage am Gebäuderand"
    elif aussen is None:
        quelle_aussen = "unbekannt"
    sicher = "niedrig" if proxy else "hoch"

    def r(gewerk, kg, grund, conf=None):
        if proxy:
            conf = "niedrig"
        return {"gewerk": gewerk, "kg": kg, "grund": proxy + grund, "sicherheit": conf or sicher,
                "_aussen": quelle_aussen,
                "_merkmale": {"klasse": cls, "typ": pt, "text": text, "name_text": name_text, "aussen": aussen}}

    if cls in ("IfcCovering", "IfcPlate", "IfcWall"):
        for muster, gewerk, kg in STICHWORTE:
            if cls == "IfcWall" and gewerk not in STICHWORTE_WAND:
                continue
            if gewerk == "Trockenbau" and (cls != "IfcWall" or tragend or re.search(MASSIV, text)):
                continue
            if not (m := re.search(muster, text)):
                continue
            if gewerk == "Dach" and kontext.get("senkrecht") and re.search(r"dämm|isol|insul", m.group(0)):
                gewerk, kg = "Fassadenbekleidung", "335"  # insulation on a wall: ETICS/facade
            if kg is None:  # depends on inside/outside and on the face it is on
                liegend = kontext.get("senkrecht") is False  # horizontal; None = not known
                maler = ("353" if pt == "FLOORING"  # floor coating
                         else "354" if pt == "CEILING" or (liegend and not aussen)  # paint on a ceiling
                         else "345" if not aussen else "335")
                # 345 on the inside face of an exterior wall becomes 336 in _innen_an_aussenwand
                kg = {"Fliesen": "353" if pt == "FLOORING" else "345",
                      "Maler": maler,
                      "Fassadenbekleidung": "354" if pt == "CEILING" else "335"}[gewerk]
            return r(gewerk, kg, f"{cls}{'.' + pt if pt else ''}, Stichwort „{m.group(0)}“")

    if cls in ("IfcFooting", "IfcPile") or (cls == "IfcSlab" and pt == "BASESLAB"):
        return r("Gründung", "323" if cls == "IfcPile" else "322", f"{cls}{'.' + pt if pt else ''}")
    if cls == "IfcWall":
        if pt == "PARTITIONING" and not tragend:
            return r("Trockenbau", "342", "IfcWall.PARTITIONING, nicht tragend")
        if pt == "PARAPET":
            return r("Rohbau Wände und Stützen", "332", "IfcWall.PARAPET (Brüstung)")
        if aussen is None:
            return r("Rohbau Wände und Stützen", "331", "IfcWall, innen/außen unbekannt", "niedrig")
        if aussen:
            return r("Rohbau Wände und Stützen", "331" if tragend is not False else "332",
                     f"Außenwand ({quelle_aussen})", "hoch" if quelle_aussen.startswith("Pset") else "mittel")
        return r("Rohbau Wände und Stützen", "341" if (tragend or pt == "SHEAR") else "342",
                 f"Innenwand ({quelle_aussen}{', aussteifend' if pt == 'SHEAR' else ''})",
                 "hoch" if quelle_aussen.startswith("Pset") else "mittel")
    if cls == "IfcColumn":
        return r("Rohbau Wände und Stützen", "333" if aussen else "343",
                 f"Stütze {'in der Fassade' if aussen else 'innen'} ({quelle_aussen})", "mittel")
    if cls == "IfcSlab":
        if pt == "ROOF" or eltern == "IfcRoof":
            return r("Rohbau Decken", "361", "IfcSlab.ROOF" if pt == "ROOF" else "IfcSlab im IfcRoof")
        for muster, gewerk in STICHWORTE_BODEN:
            if m := re.search(muster, name_text):
                return r(gewerk, "353", f"IfcSlab{'.' + pt if pt else ''} als Bodenaufbau, Stichwort „{m.group(0)}“",
                         "mittel")
        return r("Rohbau Decken", "351", f"IfcSlab{'.' + pt if pt else ''}")
    if cls in ("IfcBeam",):
        if re.search(r"sparren|pfette|rafter|purlin|kehlbalken|chevron", name_text):
            return r("Dach", "361", "IfcBeam, Dachtragwerk (Stichwort)", "mittel")
        return r("Rohbau Decken", "351", cls)
    if cls in ("IfcStair", "IfcStairFlight", "IfcRamp", "IfcRampFlight"):
        return r("Rohbau Decken", "351", cls)
    if cls in ("IfcRoof",):
        return r("Dach", "361", cls)
    if cls == "IfcCovering":
        if pt == "ROOFING":
            return r("Dach", "363", "IfcCovering.ROOFING")
        if pt == "FLOORING":
            return r("Bodenbelag", "353", "IfcCovering.FLOORING", "mittel")
        if pt == "CEILING":
            return r("Unterdecken", "354", "IfcCovering.CEILING", "mittel")
        if pt == "MEMBRANE":
            return r("Dach", "363", "IfcCovering.MEMBRANE (Abdichtung)", "mittel")
        if pt == "INSULATION":
            if kontext.get("senkrecht"):
                return r("Fassadenbekleidung", "335", "IfcCovering.INSULATION an der Wand", "niedrig")
            # inside: impact-sound/thermal insulation under the screed, part of the floor build-up
            return r("Dach" if aussen else "Estrich", "363" if aussen else "353",
                     f"IfcCovering.INSULATION {'außen' if aussen else 'innen'} ({quelle_aussen})", "niedrig")
        return r("Maler" if not aussen else "Fassadenbekleidung", "345" if not aussen else "335",
                 f"IfcCovering{'.' + pt if pt else ''}", "niedrig")
    if cls in ("IfcCurtainWall",) or (cls == "IfcPlate" and pt == "CURTAIN_PANEL") or eltern == "IfcCurtainWall":
        grund = cls if eltern != "IfcCurtainWall" else f"{cls} in IfcCurtainWall"
        # ANNAHME: an inner glazed partition (346, Elementierte Innenwandkonstruktionen) is
        # recognised only by IsExternal = false; the plan box is too coarse to tell
        if aussen is False and quelle_aussen.startswith("Pset"):
            return r("Fassade und Fenster", "346", f"{grund}, innen ({quelle_aussen}): Glastrennwand")
        return r("Fassade und Fenster", "337", grund)
    # Roof openings (362, Dachöffnungen): hatch or roof window, by predefined type, by
    # lying flat, by belonging to a roof, or by name
    if cls in ("IfcDoor", "IfcWindow") and (
            pt in ("TRAPDOOR", "SKYLIGHT", "LIGHTDOME") or eltern == "IfcRoof"
            or kontext.get("senkrecht") is False
            or re.search(r"dachausstieg|dachluke|dachfenster|lichtkuppel|roof.?hatch|skylight|rookluik|lanterneau",
                         name_text)):
        return r("Dach", "362", f"{cls}{'.' + pt if pt else ''}, Dachöffnung", "mittel")
    if cls == "IfcWindow":
        return r("Fassade und Fenster", "337" if re.search(r"pfosten|riegel|glasfassade", text) else "334",
                 "IfcWindow" + (", Pfosten-Riegel" if re.search(r"pfosten|riegel|glasfassade", text) else ""))
    if cls == "IfcDoor":
        if aussen:
            return r("Fassade und Fenster", "334", f"Außentür ({quelle_aussen})", "mittel")
        return r("Innentüren", "344", f"Innentür ({quelle_aussen})", "mittel")
    if cls == "IfcMember" and pt in ("MULLION", "PLATE", "STUD") or (cls == "IfcMember" and re.search(r"pfosten|riegel", text)):
        return r("Fassade und Fenster", "337", f"IfcMember{'.' + pt if pt else ''} (Fassade)")
    if cls == "IfcMember":
        if pt in ("RAFTER", "PURLIN") or eltern == "IfcRoof" or re.search(r"sparren|pfette|rafter|purlin|kehlbalken|chevron", name_text):
            return r("Dach", "361", f"IfcMember{'.' + pt if pt else ''}, Dachtragwerk", "mittel")
        if pt == "STRINGER" or re.search(r"wange|stringer", name_text):
            return r("Rohbau Decken", "351", "IfcMember, Treppenwange", "mittel")
        return r("Rohbau Wände und Stützen", "333" if aussen else "343",
                 f"IfcMember{'.' + pt if pt else ''}, Stab (Tragwerk angenommen)", "niedrig")
    if cls == "IfcFireSuppressionTerminal":
        return r("Haustechnik Endmontage", "474", "IfcFireSuppressionTerminal (Sprinklerkopf)")
    if cls == "IfcPlate":
        return r("Fassadenbekleidung", "335" if aussen is not False else "345", "IfcPlate", "niedrig")
    if cls in ("IfcDuctSegment", "IfcDuctFitting", "IfcDamper", "IfcFan", "IfcDuctSilencer", "IfcAirTerminalBox",
               "IfcUnitaryEquipment", "IfcAirToAirHeatRecovery", "IfcFilter"):
        return r("Lüftung", "431", cls)
    if cls == "IfcAirTerminal":
        return r("Haustechnik Endmontage", "431", "IfcAirTerminal (Endmontage)")
    if cls in ("IfcPipeSegment", "IfcPipeFitting", "IfcValve", "IfcPump", "IfcTank", "IfcFlowMeter"):
        sys_text = _system(element) + " " + text
        if re.search(r"heiz|vorlauf|rücklauf|heating|hydronic|chauffage|verwarming|cv-", sys_text):
            return r("Heizung/Sanitär Rohinstallation", "422", f"{cls}, System Heizung")
        if re.search(r"abwasser|schmutz|regen|sanitary|waste|\bvent|soil|drain|sewer|afvoer|riool|évacuation|eaux usées",
                     sys_text):
            return r("Heizung/Sanitär Rohinstallation", "411", f"{cls}, System Abwasser")
        if re.search(r"sprinkler|lösch|fire|incendie|blus", sys_text):
            return r("Heizung/Sanitär Rohinstallation", "474", f"{cls}, System Löschwasser")
        return r("Heizung/Sanitär Rohinstallation", "412", f"{cls}, System Wasser (angenommen)", "mittel")
    if cls in ("IfcBoiler", "IfcHeatExchanger", "IfcBurner", "IfcChiller", "IfcCoolingTower", "IfcCoil",
               "IfcCondenser", "IfcEvaporator", "IfcHumidifier"):
        return r("Heizung/Sanitär Rohinstallation", "434" if cls in ("IfcChiller", "IfcCoolingTower") else "421",
                 f"{cls} (Erzeuger)", "mittel")
    if cls in ("IfcSpaceHeater", "IfcRadiator"):
        return r("Haustechnik Endmontage", "423", cls)
    if cls in ("IfcSanitaryTerminal", "IfcWasteTerminal", "IfcStackTerminal"):
        return r("Haustechnik Endmontage", "412", cls)
    if cls in ("IfcCableCarrierSegment", "IfcCableSegment", "IfcCableCarrierFitting", "IfcCableFitting",
               "IfcJunctionBox"):
        return r("Elektro Rohinstallation", "444", cls)
    if cls in ("IfcLightFixture", "IfcLamp"):
        return r("Haustechnik Endmontage", "445", cls)
    if cls in ("IfcOutlet", "IfcSwitchingDevice", "IfcElectricDistributionBoard", "IfcProtectiveDevice",
               "IfcElectricAppliance", "IfcElectricMotor", "IfcTransformer", "IfcElectricGenerator"):
        return r("Haustechnik Endmontage", "444", cls)
    if cls in ("IfcController", "IfcSensor", "IfcActuator", "IfcAlarm", "IfcUnitaryControlElement",
               "IfcFlowInstrument", "IfcCommunicationsAppliance", "IfcAudioVisualAppliance"):
        return r("Haustechnik Endmontage", "480" if cls not in ("IfcCommunicationsAppliance",
                                                                 "IfcAudioVisualAppliance") else "450", cls, "mittel")
    if cls == "IfcTransportElement":
        return r("Haustechnik Endmontage", "461", "IfcTransportElement (Aufzug/Förderanlage)", "mittel")
    if cls == "IfcShadingDevice":
        return r("Fassade und Fenster", "338", "IfcShadingDevice (Sonnenschutz)", "mittel")
    if cls == "IfcChimney":
        # Kept at 331. DIN 276:2018-12 (from memory, to be checked): a chimney built with
        # the walls stays in 331/341; a flue system (Abgasanlage) belongs to 421 (Wärmeerzeugungsanlagen)
        return r("Rohbau Wände und Stützen", "331", "IfcChimney", "mittel")
    if cls == "IfcRailing":
        return r("Fassadenbekleidung", "359", cls, "niedrig")
    if cls in ("IfcFlowSegment", "IfcFlowFitting", "IfcFlowController", "IfcFlowMovingDevice"):
        return r("Heizung/Sanitär Rohinstallation", "410", f"{cls} ohne Typ: Rohrleitung angenommen", "niedrig")
    if element.is_a("IfcDistributionElement"):
        return r("Haustechnik Endmontage", "400", f"{cls}: Haustechnik, Art unbekannt", "niedrig")
    return r("Rohbau Wände und Stützen", "300", f"{cls}: keine Regel, bitte prüfen", "niedrig")


_SICHERHEIT = ("niedrig", "mittel", "hoch")


def _passt(regel: dict, el: dict, m: dict) -> tuple[int, str] | None:
    """(score, reason) if every condition of a catalogue rule holds for the element, else None."""
    punkte, gruende = 0, []
    if "klassen" in regel:
        if el["klasse"] not in regel["klassen"] and m["klasse"] not in regel["klassen"]:
            return None
        punkte += 1
        gruende.append(m["klasse"] if m["klasse"] in regel["klassen"] else el["klasse"])
    if "typen" in regel:
        if (el.get("typ") or m["typ"]) not in regel["typen"]:
            return None
        punkte += 1
        gruende[-1:] = [f"{gruende[-1] if gruende else ''}.{el.get('typ') or m['typ']}"]
    for schluessel, feld in (("worte", "text"), ("namen", "name_text")):
        if schluessel in regel:
            if not (treffer := re.search(regel[schluessel], m[feld])):
                return None
            punkte += 3
            wort = treffer.group(0).strip() or next((g for g in treffer.groups() if g), "")
            gruende.append(f"Wort „{wort[:40]}“")
    if "ohne" in regel and re.search(regel["ohne"], m["text"]):
        return None
    if "gewerke" in regel:
        if el["gewerk"] not in regel["gewerke"]:
            return None
        punkte += 1
    if "kostengruppen" in regel:
        if el["kg"] not in regel["kostengruppen"]:
            return None
        punkte += 1
        gruende.append(f"KG {el['kg']}")
    if "aussen" in regel:
        if m["aussen"] is not regel["aussen"]:
            return None
        punkte += 1
    return (punkte, ", ".join(g for g in gruende if g)) if punkte else None


def art_von(el: dict, m: dict) -> dict:
    """Catalogue row (building element type) for an analysed element: {art, ve, art_sicherheit, art_grund}.
    `el` is the element as the analysis writes it (after the cost group rules by position), `m` its
    features from `einordnen` (class as the rules read it, predefined type, texts, IsExternal).
    The row whose conditions all hold with the highest score wins (words count most); without one,
    the fallback row of the element's trade (katalog.ERSATZ), confidence low."""
    beste, punkte_max, grund = None, 0, ""
    for art in katalog.ARTEN:
        if not art["regel"]:
            continue
        if (t := _passt(art["regel"], el, m)) and t[0] > punkte_max:
            beste, punkte_max, grund = art, t[0], t[1]
    if beste is None:
        beste = katalog.ART[katalog.ERSATZ.get(el["gewerk"], "beton.wand")]
        sicherheit, grund = "niedrig", f"keine Zeile passt, Ersatz für das Gewerk {el['gewerk']}"
    else:
        # as sure as the trade proposal; a row with words, or one that does not lean on that proposal
        # (no `gewerke`), has evidence of its own, so it is at least "mittel" — e.g. a railing, whose
        # trade today is a guess, or a proxy whose name says what it is
        sicherheit = el["sicherheit"]
        eigene = "gewerke" not in beste["regel"] or "worte" in beste["regel"] or "namen" in beste["regel"]
        if eigene and sicherheit == "niedrig":
            sicherheit = "mittel"
    if not grund:
        grund = f"über das Gewerk {el['gewerk']}"
    return {"art": beste["id"], "ve": katalog.ve_text(beste["ve"]), "art_sicherheit": sicherheit,
            "art_grund": grund}


BODENPLATTE_SPALT = 0.30  # m: a floor build-up starts at most this far above the ground slab's top
BODENPLATTE_DECKUNG = 0.5  # share of the floor element's plan area that must lie over ground slabs


def _auf_bodenplatte(eintraege: list[dict]) -> None:
    """DIN 276:2018-12 puts floor build-ups and coverings on the ground slab in 324
    (Gründungsbeläge), those on suspended slabs in 353. Storey names cannot tell which
    floor rests on the ground (a basement may lie under part of the ground floor only),
    so this goes by geometry, for the elements of one building: a floor element (353)
    becomes 324 if at least half of its plan area lies over ground slabs or foundations
    (322) and its bottom is at most BODENPLATTE_SPALT above their top.
    ANNAHME: only a model that carries the ground slab as IfcSlab.BASESLAB or IfcFooting
    (both 322) is recognised; a ground slab modelled as an ordinary IfcSlab is not, and
    its floor build-up stays 353."""
    platten = [e for e in eintraege if e["kg"] == "322"]
    if not platten:
        return
    for e in eintraege:
        if e["kg"] != "353":
            continue
        (x0, y0, z0), (x1, y1) = e["min"], e["max"][:2]
        flaeche = max(x1 - x0, 0.0) * max(y1 - y0, 0.0)
        if flaeche <= 0:
            continue
        gedeckt = 0.0
        for p in platten:
            if not -0.05 <= z0 - p["max"][2] <= BODENPLATTE_SPALT:
                continue
            gedeckt += (max(0.0, min(x1, p["max"][0]) - max(x0, p["min"][0]))
                        * max(0.0, min(y1, p["max"][1]) - max(y0, p["min"][1])))
        if gedeckt >= BODENPLATTE_DECKUNG * flaeche:
            e["kg"] = "324"
            e["grund"] += ", liegt auf der Bodenplatte (Gründungsbelag)"


def _ueberdeckung(e: dict, andere: list[dict]) -> float:
    """Plan area of e's box that lies over the boxes of `andere` (summed)."""
    (x0, y0), (x1, y1) = e["min"][:2], e["max"][:2]
    return sum(max(0.0, min(x1, p["max"][0]) - max(x0, p["min"][0]))
               * max(0.0, min(y1, p["max"][1]) - max(y0, p["min"][1])) for p in andere)


def _an_gruendung(eintraege: list[dict]) -> None:
    """A membrane or waterproofing (363 by its keyword or IfcCovering.MEMBRANE) that lies
    flat at the ground slab, under it or on it, is 325 (Abdichtungen und Bekleidungen
    der Gründung), not a roof covering: at least half of its plan area over 322
    elements, its top at most BODENPLATTE_SPALT above their top and its bottom at most
    0.5 m below their bottom.
    ANNAHME: vertical waterproofing on basement walls is not moved (no terrain level in
    the model to tell what is below ground); it stays where the keyword puts it."""
    platten = [e for e in eintraege if e["kg"] == "322"]
    for e in eintraege:
        if e["kg"] != "363" or not platten:
            continue
        d = [hi - lo for lo, hi in zip(e["min"], e["max"])]
        if d[2] > min(d[0], d[1]):  # not lying flat
            continue
        nah = [p for p in platten
               if e["max"][2] <= p["max"][2] + BODENPLATTE_SPALT and e["min"][2] >= p["min"][2] - 0.5]
        flaeche = d[0] * d[1]
        if flaeche > 0 and _ueberdeckung(e, nah) >= BODENPLATTE_DECKUNG * flaeche:
            e["kg"] = "325"
            e["grund"] += ", an der Bodenplatte (Abdichtung der Gründung)"


def _innen_an_aussenwand(eintraege: list[dict]) -> None:
    """Paint or tiles (345) on the inside face of an exterior wall (331/332) are 336
    (Außenwandbekleidungen innen): a thin vertical covering parallel to the wall, at
    most 3 cm from its face, beside it along at least half of its length, at the same
    height. Uses boxes, so it holds for straight walls."""
    waende = [w for w in eintraege if w["klasse"] == "IfcWall" and w["kg"] in ("331", "332")]
    for e in eintraege:
        if e["kg"] != "345" or e["gewerk"] not in ("Maler", "Fliesen") or not waende:
            continue
        d = [hi - lo for lo, hi in zip(e["min"], e["max"])]
        a = 0 if d[0] <= d[1] else 1  # thin axis in plan
        b = 1 - a
        if d[a] > 0.05 or d[2] <= d[a]:
            continue
        for w in waende:
            dw = [hi - lo for lo, hi in zip(w["min"], w["max"])]
            if (0 if dw[0] <= dw[1] else 1) != a:
                continue
            spalt = max(w["min"][a] - e["max"][a], e["min"][a] - w["max"][a])
            neben = min(e["max"][b], w["max"][b]) - max(e["min"][b], w["min"][b])
            hoch = min(e["max"][2], w["max"][2]) - max(e["min"][2], w["min"][2])
            if -0.01 <= spalt <= 0.03 and neben >= 0.5 * d[b] and hoch > 0:
                e["kg"] = "336"
                e["grund"] += ", innen an einer Außenwand"
                break


def _nach_lage(eintraege: list[dict]) -> None:
    """Cost groups that depend on what an element lies on or against (one building)."""
    _auf_bodenplatte(eintraege)
    _an_gruendung(eintraege)
    _innen_an_aussenwand(eintraege)


def einordnung(bauteile: list[dict]) -> list[dict]:
    """Trade, cost group and catalogue row of the elements of one building, one result per element in the same order.

    Each bauteil: {"element": the IFC element, "klasse": its class as the rules read it (`ifc_klasse`), "typ": its
    predefined type ("" for NOTDEFINED), "min", "max": its box in local coordinates (rounded as the analysis writes it),
    "aussen_geom": whether it lies on the building's outline (or None), "kontext": {"eltern", "senkrecht"}}.
    Result: {"gewerk", "kg", "grund", "sicherheit", "art", "ve", "art_sicherheit", "art_grund", "aussen_quelle"}
    ("aussen_quelle": where IsExternal came from, for the model check)."""
    eintraege, merkmale, quellen = [], [], []
    for b in bauteile:
        vorschlag = einordnen(b["element"], b["aussen_geom"], {**b["kontext"], "klasse": b["klasse"]})
        quellen.append(vorschlag.pop("_aussen"))
        merkmale.append(vorschlag.pop("_merkmale"))
        eintraege.append({"klasse": b["klasse"], "typ": b["typ"], "min": b["min"], "max": b["max"], **vorschlag})
    _nach_lage(eintraege)  # the cost groups by position, before the catalogue row
    out = []
    for el, m, quelle in zip(eintraege, merkmale, quellen):
        out.append({k: el[k] for k in ("gewerk", "kg", "grund", "sicherheit")} | art_von(el, m) | {"aussen_quelle": quelle})
    return out
