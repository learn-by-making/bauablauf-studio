"""Model analysis: what is in an IFC, and how could it be built?

Works on any IFC (IFC2X3 and IFC4, from any authoring tool). It reads only what a
model carries anyway — class, predefined type, type object, names and descriptions,
materials, the standard Pset_*Common properties (IsExternal, LoadBearing),
distribution systems, the spatial structure and the geometry. The demo-only
property sets (LVS_*) are deliberately NOT used.

For every element it proposes:
- a DIN 276 cost group (3 digits) and a trade, each with the reason and a confidence
- its main quantity (from the model's Qto sets, converted to m/m²/m³; without Qto
  sets measured from the geometry)

For every building it proposes construction sections (Bauabschnitte): straight
cuts across the main axis (1–4 sections) or quarters, placed where few walls and
columns are cut and the work is evenly split. One proposal is recommended.

Real models (see `modellpruefung` in the result):
- Units: lengths, areas and volumes come out in m, m², m³ whatever the project
  units are (millimetres, feet, …). Geometry is always in metres.
- Far from the origin (georeferenced, e.g. Gauß-Krüger/UTM/Lambert coordinates):
  all coordinates in the result are local; `ursprung` is the point of the model's
  coordinate system that became (0, 0, 0). Models near the origin keep their
  coordinates (ursprung = [0, 0, 0]).
- IFC2X3: IfcWallStandardCase & co. count as their base class, the generic
  IfcFlowSegment/IfcFlowTerminal/… get their meaning from the type object
  (IfcPipeSegmentType → IfcPipeSegment), the predefined type comes from the type
  object when the element has none, and proxies are read by their names.
- Assemblies: curtain walls, stairs, ramps, railings and multi-layer elements
  (IfcBuildingElementPart) become ONE element with the geometry of all parts;
  other assemblies (roofs, element assemblies) are split into their parts.
- Not scheduled (counted in `modellpruefung`): furniture, virtual elements,
  terrain, reinforcement and fasteners, site furniture/planting found by name.
- Elements without storey get the storey by their height.
- The model's own work schedules (IfcWorkSchedule: tasks, dates, links, elements) come out as
  `terminplaene`, their elements mapped to the analysis' (see `terminplaene`).

The result is plain JSON (see `analysieren`). With geometrie=True it also carries
triangle meshes in local coordinates for the web app.
"""

from __future__ import annotations

import base64
import os
import re
import time
from collections import Counter, defaultdict

import ifcopenshell
import ifcopenshell.geom
import ifcopenshell.util.element
import ifcopenshell.util.placement
import ifcopenshell.util.system
import ifcopenshell.util.unit
import numpy as np

from bauablauf import katalog

# --- Trades: name, group, unit of the main quantity, sequence -----------------------
# The order is the order of work on one storey; the schedule engine uses it.
GEWERKE = [
    ("Gründung", "Rohbau"),
    ("Rohbau Wände und Stützen", "Rohbau"),
    ("Rohbau Decken", "Rohbau"),
    ("Dach", "Hülle"),
    ("Fassade und Fenster", "Hülle"),
    ("Fassadenbekleidung", "Hülle"),
    ("Lüftung", "TGA"),
    ("Heizung/Sanitär Rohinstallation", "TGA"),
    ("Elektro Rohinstallation", "TGA"),
    ("Trockenbau", "Innenausbau"),
    ("Estrich", "Innenausbau"),
    ("Fliesen", "Innenausbau"),
    ("Unterdecken", "Innenausbau"),
    ("Maler", "Innenausbau"),
    ("Bodenbelag", "Innenausbau"),
    ("Innentüren", "Innenausbau"),
    ("Haustechnik Endmontage", "TGA"),
]
GEWERK_GRUPPE = dict(GEWERKE)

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
# Outdoor works and helper objects among proxies: not part of the building's schedule
AUSSENANLAGE = (r"baum|\btree|parkplatz|parking|markierung|marking|anfahrschutz|radständer|fahrradständer|"
                r"\bbike|ladestation|oberfläche|topograph|gelände|terrain|unterregion|richtungspfeil|pflanze|"
                r"\bplant|bepflanzung|rasen|nulpunt|nullpunkt|\borigin\b|vermessung|"
                r"verkehrsinsel|schranke|\bpkw\b")

# Classes that are not building work for this schedule: (class, reason)
NICHT_EINGEPLANT = [
    ("IfcOpeningElement", None),  # not counted at all
    ("IfcVirtualElement", "Hilfsobjekt (IfcVirtualElement)"),
    ("IfcFurnishingElement", "Ausstattung/Möblierung (KG 610)"),
    ("IfcFurniture", "Ausstattung/Möblierung (KG 610)"),
    ("IfcSystemFurnitureElement", "Ausstattung/Möblierung (KG 610)"),
    ("IfcGeographicElement", "Gelände/Außenanlage (KG 500)"),
    ("IfcCivilElement", "Gelände/Außenanlage (KG 500)"),
    ("IfcReinforcingElement", "Bewehrung (in Beton/Mengen der Bauteile enthalten)"),
    ("IfcFastener", "Befestigungsmittel"),
    ("IfcMechanicalFastener", "Befestigungsmittel"),
    ("IfcDiscreteAccessory", "Zubehör/Kleinteil"),
    ("IfcFeatureElement", None),
]
# Assemblies whose parts are built as one: one element with the geometry of all parts
ZUSAMMENFASSEN = ("IfcCurtainWall", "IfcStair", "IfcRamp", "IfcRailing", "IfcWall", "IfcSlab", "IfcCovering",
                  "IfcBeam", "IfcColumn", "IfcMember", "IfcPlate", "IfcDoor", "IfcWindow", "IfcFooting",
                  "IfcChimney", "IfcShadingDevice")
# IFC2X3: building services elements whose meaning is in the type object
GENERISCH = {"IfcFlowSegment", "IfcFlowFitting", "IfcFlowTerminal", "IfcFlowController", "IfcFlowMovingDevice",
             "IfcFlowStorageDevice", "IfcFlowTreatmentDevice", "IfcEnergyConversionDevice",
             "IfcDistributionFlowElement", "IfcDistributionControlElement", "IfcDistributionElement",
             "IfcDistributionChamberElement", "IfcBuildingElementProxy", "IfcBuildingElementComponent"}
TYP_IN_KLASSE = {"IfcElectricHeaterType": "IfcSpaceHeater", "IfcGasTerminalType": "IfcBurner",
                 "IfcLightFixtureType": "IfcLightFixture", "IfcLampType": "IfcLamp"}
UMRISS_KLASSEN = ("IfcWall", "IfcColumn", "IfcCurtainWall", "IfcWindow", "IfcDoor")  # define the outline
WEIT_WEG = 1000.0  # m: models farther than this from their origin are moved to a local origin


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


def nicht_eingeplant(element) -> str | None:
    """Why an element is left out of the schedule, or None."""
    for cls, grund in NICHT_EINGEPLANT:
        try:
            if element.is_a(cls):
                return grund or "Öffnung"
        except Exception:  # noqa: BLE001 — class not in this schema
            continue
    if element.is_a("IfcBuildingElementProxy") or element.is_a("IfcBuildingElementComponent"):
        if re.search(AUSSENANLAGE, _text(element, materialien=False)):
            return "Außenanlage/Hilfsobjekt (nach Name)"
    return None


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


# --- Units and quantities ----------------------------------------------------------------


def einheitsfaktoren(f: ifcopenshell.file) -> dict[str, float]:
    """Factors from project units to m, m², m³. An area or volume unit that is not
    assigned follows the length unit (mm → mm², mm³)."""
    laenge = ifcopenshell.util.unit.calculate_unit_scale(f, "LENGTHUNIT")
    vorhanden = set()
    for project in f.by_type("IfcProject")[:1]:
        if project.UnitsInContext:
            vorhanden = {getattr(u, "UnitType", None) for u in project.UnitsInContext.Units}
    flaeche = ifcopenshell.util.unit.calculate_unit_scale(f, "AREAUNIT") if "AREAUNIT" in vorhanden else laenge ** 2
    volumen = ifcopenshell.util.unit.calculate_unit_scale(f, "VOLUMEUNIT") if "VOLUMEUNIT" in vorhanden else laenge ** 3
    return {"IfcQuantityLength": laenge, "IfcQuantityArea": flaeche, "IfcQuantityVolume": volumen,
            "IfcQuantityCount": 1.0, "IfcQuantityWeight": 1.0, "IfcQuantityTime": 1.0}


def _einheit_name(faktor: float, basis: str) -> str:
    for f, vorsilbe in ((1.0, ""), (1e-3, "m"), (1e-2, "c"), (1e-1, "d"), (0.3048, "ft"), (0.0254, "in")):
        if abs(faktor - f) < 1e-9 * max(1, f):
            return basis if not vorsilbe else (vorsilbe + basis if vorsilbe in "mcd" else vorsilbe)
    return f"{faktor:g} {basis}"


HAUPTMENGE = [  # (classes, quantity names in order of preference, unit)
    (("IfcWall", "IfcPlate", "IfcCurtainWall"), ("NetSideArea", "NetArea", "GrossSideArea", "GrossArea"), "m²"),
    (("IfcCovering",), ("NetArea", "GrossArea"), "m²"),
    (("IfcRoof",), ("NetArea", "GrossArea", "ProjectedArea"), "m²"),
    (("IfcSlab", "IfcColumn", "IfcBeam", "IfcFooting", "IfcPile"), ("NetVolume", "GrossVolume"), "m³"),
    (("IfcDuctSegment", "IfcPipeSegment", "IfcCableCarrierSegment", "IfcCableSegment"), ("Length",), "m"),
    (("IfcWindow", "IfcDoor"), (), "St"),
]
_WERT = {"IfcQuantityLength": "LengthValue", "IfcQuantityArea": "AreaValue", "IfcQuantityVolume": "VolumeValue",
         "IfcQuantityCount": "CountValue", "IfcQuantityWeight": "WeightValue", "IfcQuantityTime": "TimeValue"}
_EINHEIT_ART = {"m": "IfcQuantityLength", "m²": "IfcQuantityArea", "m³": "IfcQuantityVolume"}


def _qto_werte(f, element, faktoren) -> dict[str, list]:
    """{quantity name: [(value in SI units, quantity class, Qto set name)]} of the element."""
    out: dict[str, list] = defaultdict(list)
    for name, werte in ifcopenshell.util.element.get_psets(element, qtos_only=True).items():
        qto = f.by_id(werte["id"]) if "id" in werte else None
        if qto is None or not qto.is_a("IfcElementQuantity"):
            continue
        for q in qto.Quantities or []:
            art = q.is_a()
            if art not in _WERT:
                continue
            wert = getattr(q, _WERT[art], None)
            if wert is None:
                continue
            faktor = faktoren.get(art, 1.0)
            if getattr(q, "Unit", None) is not None:
                try:
                    faktor = ifcopenshell.util.unit.get_unit_scale(q.Unit)
                except Exception:  # noqa: BLE001 — unusual unit definition: keep the project unit
                    pass
            out[q.Name].append((float(wert) * faktor, art, name))
    return out


def hauptmenge(element, klasse: str | None = None, faktoren: dict | None = None,
               geo: dict | None = None, f: ifcopenshell.file | None = None) -> tuple[float, str, str]:
    """Main quantity (value, unit, source). From the Qto sets (in SI units); without
    one, or if it is off from the geometry by more than a factor 10, measured from
    the geometry ("Geometrie: …")."""
    cls = klasse or ifc_klasse(element)
    faktoren = faktoren or {}
    qtos = _qto_werte(f, element, faktoren) if faktoren and f is not None else None
    for klassen, namen, einheit in HAUPTMENGE:
        if cls not in klassen:
            continue
        if einheit == "St":
            return 1.0, "St", "Anzahl"
        geo_wert, geo_name = _geo_menge(cls, einheit, element, geo) if geo else (None, "")
        for name in namen:
            if qtos is None:  # no unit information: the model's raw values (old behaviour)
                for qto_name, werte in ifcopenshell.util.element.get_psets(element, qtos_only=True).items():
                    if name in werte and werte[name]:
                        return float(werte[name]), einheit, f"{qto_name}.{name}"
                continue
            for wert, art, qto_name in qtos.get(name, []):
                if not wert or art != _EINHEIT_ART[einheit]:
                    continue
                if geo_wert and not (0.1 < wert / geo_wert < 10):
                    return geo_wert, einheit, f"Geometrie: {geo_name} (Qto {qto_name}.{name} = {wert:.4g} unplausibel)"
                return wert, einheit, f"{qto_name}.{name}"
        if geo_wert:
            return geo_wert, einheit, f"Geometrie: {geo_name}"
        return 1.0, "St", "Anzahl"
    return 1.0, "St", "Anzahl"


def _geo_menge(cls, einheit, element, g) -> tuple[float | None, str]:
    """Quantity from the triangle mesh: area facing sideways (both faces → half),
    area facing up, enclosed volume (closed meshes only), length along the main axis."""
    if einheit == "m³":
        return (round(g["volumen"], 4), "Volumen") if g.get("volumen") else (None, "")
    if einheit == "m":
        return (round(g["laenge"], 3), "Länge") if g.get("laenge") else (None, "")
    if cls == "IfcCurtainWall":  # mullions' sides would count: length in plan × height
        d = g["max"] - g["min"]
        return round(float(np.hypot(d[0], d[1]) * d[2]), 3), "Ansichtsfläche (Hüllquader)"
    if cls == "IfcCovering" and vordefiniert(element) in ("FLOORING", "CEILING", "ROOFING"):
        return (round(g["flaeche_oben"], 3), "Fläche oben") if g["flaeche_oben"] else (None, "")
    if cls == "IfcRoof":
        return (round(g["flaeche_oben"], 3), "Fläche oben") if g["flaeche_oben"] else (None, "")
    wert = max(g["flaeche_seite"], g["flaeche_oben"])
    return (round(wert, 3), "Ansichtsfläche") if wert else (None, "")


# --- Geometry, outline, sections ---------------------------------------------------------


def _messen(verts: np.ndarray, faces: np.ndarray) -> dict:
    """Areas, volume and length of one triangle mesh (metres)."""
    out = {"flaeche_oben": 0.0, "flaeche_seite": 0.0, "volumen": None, "laenge": None}
    if not len(faces):
        return out
    v = verts - verts.min(axis=0)  # near zero: no precision loss far from the origin
    tri = v[faces.reshape(-1, 3)]
    kreuz = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    betrag = np.linalg.norm(kreuz, axis=1)
    flaeche = betrag / 2
    with np.errstate(invalid="ignore", divide="ignore"):
        nz = np.where(betrag > 0, kreuz[:, 2] / betrag, 0)
    out["flaeche_oben"] = float(flaeche[nz > 0.5].sum())
    out["flaeche_seite"] = float(flaeche[np.abs(nz) <= 0.5].sum() / 2)
    # Closed? Weld by position first (meshes split vertices at sharp edges for normals)
    _, neu = np.unique(np.round(v / 1e-4).astype(np.int64), axis=0, return_inverse=True)
    kanten = np.sort(neu.reshape(-1)[faces.reshape(-1, 3)][:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2), axis=1)
    _, anzahl = np.unique(kanten, axis=0, return_counts=True)
    if len(anzahl) and np.all(anzahl == 2):  # closed: the volume is meaningful
        out["volumen"] = float(abs(np.einsum("ij,ij->i", tri[:, 0], kreuz).sum()) / 6)
    zentriert = v - v.mean(axis=0)
    if len(zentriert) >= 2:
        try:
            achse = np.linalg.svd(zentriert, full_matrices=False)[2][0]
            projektion = zentriert @ achse
            out["laenge"] = float(projektion.max() - projektion.min())
        except np.linalg.LinAlgError:
            pass
    return out


def _geometrie(f: ifcopenshell.file, elemente: list) -> dict[int, dict]:
    """Triangle mesh (world coordinates, metres, float64) of every element, with
    bounding box, colour and measured areas/volume."""
    settings = ifcopenshell.geom.settings()
    settings.set("use-world-coords", True)
    result = {}
    if not elemente:
        return result
    it = ifcopenshell.geom.iterator(settings, f, max(1, min(8, (os.cpu_count() or 2) - 1)), include=elemente)
    if it.initialize():
        while True:
            shape = it.get()
            verts = np.array(shape.geometry.verts, dtype=np.float64).reshape(-1, 3)
            if len(verts):
                faces = np.array(shape.geometry.faces, dtype=np.uint32)
                farbe = (0.75, 0.75, 0.75)
                mats = shape.geometry.materials
                if mats:
                    d = mats[0].diffuse
                    farbe = (float(d.r()), float(d.g()), float(d.b())) if hasattr(d, "r") else tuple(d)[:3]
                result[shape.id] = {"min": verts.min(axis=0), "max": verts.max(axis=0), "verts": verts,
                                    "faces": faces, "farbe": farbe, **_messen(verts, faces)}
            if not it.next():
                break
    return result


def _vereinen(teile: list[dict]) -> dict:
    """One mesh from several (an assembly and its parts): sums of areas and volumes."""
    if len(teile) == 1:
        return teile[0]
    verts, faces, n = [], [], 0
    for t in teile:
        verts.append(t["verts"])
        faces.append(t["faces"] + n)
        n += len(t["verts"])
    v = np.concatenate(verts)
    out = {"min": v.min(axis=0), "max": v.max(axis=0), "verts": v, "faces": np.concatenate(faces),
           "farbe": teile[0]["farbe"],
           "flaeche_oben": sum(t["flaeche_oben"] for t in teile),
           "flaeche_seite": sum(t["flaeche_seite"] for t in teile),
           "volumen": sum(t["volumen"] for t in teile) if all(t["volumen"] for t in teile) else None}
    zentriert = v - v.mean(axis=0)
    try:
        achse = np.linalg.svd(zentriert[:: max(1, len(zentriert) // 5000)], full_matrices=False)[2][0]
        p = zentriert @ achse
        out["laenge"] = float(p.max() - p.min())
    except np.linalg.LinAlgError:
        out["laenge"] = None
    return out


def _gebaeude(element):
    container = ifcopenshell.util.element.get_container(element)
    while container is not None and not container.is_a("IfcBuilding"):
        container = ifcopenshell.util.element.get_aggregate(container)
    return container


def _schnitte_bewerten(stuetzend, a0, a1, achse, k, gewichte):
    """Best k-1 cut positions along `achse` (0 = x, 1 = y) between a0 and a1:
    near equal shares of the work, preferring positions that cut few walls/columns."""
    if k == 1:
        return [], 0
    positionen = np.array([p for p, _ in gewichte])
    werte = np.array([w for _, w in gewichte])
    reihenfolge = np.argsort(positionen)
    kum = np.cumsum(werte[reihenfolge]) / max(werte.sum(), 1e-9)
    lo_a = np.array([lo[achse] for lo, _ in stuetzend]) if stuetzend else np.zeros(0)
    hi_a = np.array([hi[achse] for _, hi in stuetzend]) if stuetzend else np.zeros(0)
    schnitte, geschnitten = [], 0
    for i in range(1, k):
        ideal = positionen[reihenfolge][min(len(kum) - 1, np.searchsorted(kum, i / k))]
        best, best_score = ideal, None
        spanne = (a1 - a0) / k * 0.3
        for c in np.arange(max(a0 + 1, ideal - spanne), min(a1 - 1, ideal + spanne) + 0.01, 0.25):
            n = int(np.count_nonzero((lo_a + 0.05 < c) & (c < hi_a - 0.05)))
            score = n * 10 + abs(c - ideal) / (a1 - a0) * 100
            if best_score is None or score < best_score:
                best, best_score = float(c), score
        schnitte.append(round(best, 2))
        geschnitten += int(np.count_nonzero((lo_a + 0.05 < best) & (best < hi_a - 0.05)))
    return schnitte, geschnitten


def _am_rand(e, emin, emax, lo, hi, cls: str | None = None) -> bool | None:
    """Exterior by position: the element runs ALONG the building outline and lies
    close to it (outer coverings within 5 cm of the outer face, walls, windows and
    doors within 60 cm). A partition that only touches the outline with its end,
    or paint on the inside of an exterior wall, stays interior. Columns: close to
    the outline in either direction. Uses the plan bounding box, so it is only
    reliable for roughly rectangular buildings; Pset_*Common.IsExternal wins."""
    cls = cls or ifc_klasse(e)
    if cls == "IfcColumn":
        return bool(min(emin[0] - lo[0], hi[0] - emax[0], emin[1] - lo[1], hi[1] - emax[1]) < 0.8)
    if cls not in ("IfcWall", "IfcDoor", "IfcWindow", "IfcCovering", "IfcPlate"):
        return None
    if cls == "IfcCovering" and vordefiniert(e) in ("FLOORING", "CEILING", "ROOFING"):
        return None
    grenze = 0.05 if cls in ("IfcCovering", "IfcPlate") else 0.6
    dx, dy = emax[0] - emin[0], emax[1] - emin[1]
    if dx >= dy:  # runs along x: compare with the south and north outline
        return bool(min(emin[1] - lo[1], hi[1] - emax[1]) < grenze)
    return bool(min(emin[0] - lo[0], hi[0] - emax[0]) < grenze)


EINHEIT_VON_MENGE = {"IfcQuantityArea": "m²", "IfcQuantityVolume": "m³", "IfcQuantityLength": "m",
                     "IfcQuantityCount": "St", "IfcQuantityWeight": "kg", "IfcQuantityTime": "h"}


def lv_positionen(f: ifcopenshell.file, faktoren: dict | None = None) -> list[dict]:
    """Bill-of-quantities positions from the model's cost schedules (IfcCostSchedule /
    IfcCostItem), with quantity, unit, unit price and the elements they are linked to.
    Items without linked elements are matched through a property OZ on the elements
    (e.g. LVS_Zuordnung.OZ), if the model has one."""
    if not f.by_type("IfcCostSchedule"):
        return []
    faktoren = faktoren or {}
    oz_elemente: dict[str, list[str]] = defaultdict(list)
    for e in f.by_type("IfcElement"):
        for pset in ifcopenshell.util.element.get_psets(e, psets_only=True).values():
            if "OZ" in pset and pset["OZ"]:
                for oz in str(pset["OZ"]).split(";"):
                    oz_elemente[oz.strip()].append(e.GlobalId)
    out = []
    for schedule in f.by_type("IfcCostSchedule"):
        for rel in schedule.Controls or []:
            for item in rel.RelatedObjects:
                if not item.is_a("IfcCostItem"):
                    continue
                stapel = [item]
                while stapel:
                    it = stapel.pop()
                    for nest in it.IsNestedBy or []:
                        stapel.extend(nest.RelatedObjects)
                    oz = it.Identification or ""
                    if not re.fullmatch(r"\d+\.\d+\.\d+", oz):
                        continue  # a lot or title, not a position
                    menge, einheit = 0.0, ""
                    for q in it.CostQuantities or []:
                        menge += float(q[3] or 0) * faktoren.get(q.is_a(), 1.0)
                        einheit = einheit or EINHEIT_VON_MENGE.get(q.is_a(), "")
                    elemente = [o.GlobalId for c in it.Controls or [] for o in c.RelatedObjects
                                if o.is_a("IfcElement")]
                    if not elemente:
                        elemente = oz_elemente.get(oz, [])
                    ep = None
                    for value in it.CostValues or []:
                        if value.AppliedValue is not None:
                            ep = float(getattr(value.AppliedValue, "wrappedValue", value.AppliedValue))
                            break
                    out.append({"oz": oz, "kurztext": it.Name or "", "langtext": it.Description or "",
                                "einheit": einheit, "menge": round(menge, 3), "ep": ep,
                                "los": schedule.Name or "", "elemente": elemente})
    return sorted(out, key=lambda p: [int(x) for x in p["oz"].split(".")])


# --- Model structure: assemblies, buildings, storeys ------------------------------------


def _teile(element) -> list:
    """Direct parts of an assembly (IfcRelAggregates; nested parts too)."""
    out = []
    for rel in list(getattr(element, "IsDecomposedBy", None) or []) + list(getattr(element, "IsNestedBy", None) or []):
        out += [o for o in rel.RelatedObjects if o.is_a("IfcElement")]
    return out


def _alle_teile(element) -> list:
    out, stapel = [], _teile(element)
    while stapel:
        t = stapel.pop()
        out.append(t)
        stapel += _teile(t)
    return out


def _welt_z(produkt, laenge: float) -> float | None:
    if getattr(produkt, "ObjectPlacement", None) is None:
        return None
    try:
        return float(ifcopenshell.util.placement.get_local_placement(produkt.ObjectPlacement)[2, 3]) * laenge
    except Exception:  # noqa: BLE001 — broken placement
        return None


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


# --- The model's own work schedules (IfcWorkSchedule) ---------------------------------
# IfcRelSequence.SequenceType → the engine's link types (Ende-Anfang, Anfang-Anfang, …)
FOLGE_TYP = {"FINISH_START": "EA", "START_START": "AA", "FINISH_FINISH": "EE", "START_FINISH": "AE"}
STUNDEN_JE_TAG = 8  # a duration given in hours (PT16H) counts 8 hours per working day


def _tage(dauer) -> float | None:
    """Days of an IfcDuration ("P12D", "PT16H", "P1W"), hours as working hours; None if unreadable."""
    m = re.fullmatch(r"P(?:(\d+(?:\.\d+)?)Y)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)W)?(?:(\d+(?:\.\d+)?)D)?"
                     r"(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?", str(dauer or "").strip())
    if not m or not any(m.groups()):
        return None
    j, mo, w, d, h, mi, s = (float(x) if x else 0.0 for x in m.groups())
    return j * 260 + mo * 21 + w * 5 + d + (h + mi / 60 + s / 3600) / STUNDEN_JE_TAG


def _arbeitstage_zwischen(a: str, e: str) -> int:
    """Working days Mon–Fri from a to e (both counted), at least 1."""
    from datetime import date, timedelta
    d0, d1 = date.fromisoformat(a), date.fromisoformat(e)
    n, d = 0, d0
    while d <= d1:
        n += d.weekday() < 5
        d += timedelta(days=1)
    return max(1, n)


def _kalender(tasks: list) -> dict | None:
    """The work calendar most tasks use (IfcWorkCalendar by IfcRelAssignsToControl): working weekdays (1 = Monday) and
    its exception times as closures; None without a calendar."""
    zaehler: Counter = Counter()
    for t in tasks:
        for rel in t.HasAssignments or []:
            if rel.is_a("IfcRelAssignsToControl") and rel.RelatingControl.is_a("IfcWorkCalendar"):
                zaehler[rel.RelatingControl] += 1
    if not zaehler:
        return None
    kal = zaehler.most_common(1)[0][0]
    tage = sorted({d for wt in (kal.WorkingTimes or []) if wt.RecurrencePattern
                   for d in (wt.RecurrencePattern.WeekdayComponent or [])})
    ausnahmen = []
    for wt in kal.ExceptionTimes or []:
        von, bis = str(getattr(wt, "StartDate", None) or "")[:10], str(getattr(wt, "FinishDate", None) or "")[:10]
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", von):
            ausnahmen.append({"von": von, "bis": bis if re.fullmatch(r"\d{4}-\d{2}-\d{2}", bis) else von, "name": (wt.Name or "").strip()})
    return {"name": (kal.Name or "").strip(), "wochentage": tage or [1, 2, 3, 4, 5], "ausnahmen": ausnahmen}


def terminplaene(f: ifcopenshell.file, ids_von: dict[int, list[str]], grund_von) -> tuple[list[dict], dict]:
    """The model's work schedules with their tasks, links and elements (IFC4: IfcWorkSchedule › IfcRelAssignsToControl
    › IfcTask › IfcRelNests; IfcRelSequence; elements by IfcRelAssignsToProduct, as Bauablauf-Studio writes them, or by
    IfcRelAssignsToProcess, as some tools do). ids_von: IFC entity id → the analysis element ids it stands for (a part
    merged into an assembly → the assembly; a split assembly → its parts); other elements are dropped and counted by
    grund_von(entity). An element in more than one task stays in the first (outline order) and is counted.
    → (schedules, check figures for modellpruefung)."""
    plaene, verworfen, zahlen = [], Counter(), Counter()
    if f.schema == "IFC2X3":
        return plaene, {}
    for ws in f.by_type("IfcWorkSchedule"):
        wurzeln = [o for rel in (ws.Controls or []) for o in rel.RelatedObjects if o.is_a("IfcTask")]
        reihe = []  # (task, parent task or None), depth first in the file's order

        def gehen(task, eltern):
            reihe.append((task, eltern))
            kinder = [o for rel in (task.IsNestedBy or []) for o in rel.RelatedObjects if o.is_a("IfcTask")]
            for k in kinder:
                gehen(k, task)

        for w in wurzeln:
            gehen(w, None)
        if not reihe:
            continue
        kennungen = [(t.Identification or "").strip() for t, _ in reihe]
        eindeutig = all(kennungen) and len(set(kennungen)) == len(kennungen)
        id_von = {t.id(): (k if eindeutig else t.GlobalId) for (t, _), k in zip(reihe, kennungen)}
        vergeben: dict[str, str] = {}
        vorgaenge = []
        for t, eltern in reihe:
            sammel = any(o.is_a("IfcTask") for rel in (t.IsNestedBy or []) for o in rel.RelatedObjects)
            tt = t.TaskTime
            start = str(tt.ScheduleStart or "")[:10] if tt else ""
            ende = str(tt.ScheduleFinish or "")[:10] if tt else ""
            tage = _tage(tt.ScheduleDuration) if tt and tt.ScheduleDuration else None
            if tage is None and re.fullmatch(r"\d{4}-\d{2}-\d{2}", start) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", ende):
                tage = _arbeitstage_zwischen(start, ende)
            vor = []
            for rel in t.IsSuccessorFrom or []:
                p = rel.RelatingProcess
                if not p or p.id() not in id_von:
                    continue
                abstand, einheit = 0, "AT"
                lag = getattr(rel, "TimeLag", None)
                if lag is not None and lag.is_a("IfcLagTime"):
                    wert = lag.LagValue.wrappedValue if lag.LagValue is not None else None
                    d = _tage(wert) if isinstance(wert, str) else None
                    if d is not None:
                        abstand = round(d)
                        einheit = "KT" if lag.DurationType == "ELAPSEDTIME" else "AT"
                vor.append({"von": id_von[p.id()], "typ": FOLGE_TYP.get(rel.SequenceType, "EA"), "abstand": abstand, "einheit": einheit})
            produkte = [rel.RelatingProduct for rel in (t.HasAssignments or []) if rel.is_a("IfcRelAssignsToProduct")]
            produkte += [o for rel in (getattr(t, "OperatesOn", None) or []) for o in rel.RelatedObjects]
            elemente = []
            for p in produkte:
                if not p.is_a("IfcElement"):
                    continue
                ids = ids_von.get(p.id())
                if ids is None:
                    verworfen[grund_von(p)] += 1
                    continue
                for gid in ids:
                    if gid in vergeben and vergeben[gid] != id_von[t.id()]:
                        verworfen["in mehreren Vorgängen (der erste zählt)"] += 1
                    elif gid not in vergeben:
                        vergeben[gid] = id_von[t.id()]
                        elemente.append(gid)
            vorgaenge.append({
                "id": id_von[t.id()], "nr": (t.Identification or "").strip(), "name": (t.Name or "").strip(),
                "start": start, "ende": ende, "dauer": max(0, round(tage)) if tage is not None else None,
                "eltern": id_von[eltern.id()] if eltern is not None else None, "sammel": sammel,
                "gewerk": (t.Description or "").strip(), "vor": vor, "elemente": elemente,
            })
        plaene.append({"name": (ws.Name or "").strip() or "Terminplan",
                       "start": str(ws.StartTime or "")[:10] or None, "kalender": _kalender([t for t, _ in reihe]),
                       "vorgaenge": vorgaenge})
        zahlen["vorgaenge"] += sum(1 for v in vorgaenge if not v["sammel"])
        zahlen["elemente_verknuepft"] += len(vergeben)
    return plaene, ({**zahlen, "verworfen": dict(verworfen)} if plaene else {})


def _gebaeude_name(gebaeude, n: int) -> str:
    name = (gebaeude.Name or getattr(gebaeude, "LongName", None) or "").strip() if gebaeude else ""
    return name or ("Gebäude" if n <= 1 else f"Gebäude {gebaeude.id() if gebaeude else ''}".strip())


def analysieren(f: ifcopenshell.file, geometrie: bool = False) -> dict:
    t0 = time.time()
    _PSETS.clear()
    faktoren = einheitsfaktoren(f)
    laenge = faktoren["IfcQuantityLength"]
    pruefung: dict = {"schema": f.schema,
                      "programm": ", ".join(sorted({a.ApplicationFullName or "" for a in f.by_type("IfcApplication")})),
                      "einheiten": {"laenge": _einheit_name(laenge, "m"),
                                    "flaeche": _einheit_name(faktoren["IfcQuantityArea"] ** 0.5, "m") + "²",
                                    "volumen": _einheit_name(faktoren["IfcQuantityVolume"] ** (1 / 3), "m") + "³",
                                    "faktor_laenge": laenge}}
    if f.schema != "IFC2X3":
        for mc in f.by_type("IfcMapConversion")[:1]:
            pruefung["georeferenz"] = {"ostwert": mc.Eastings, "nordwert": mc.Northings,
                                       "hoehe": mc.OrthogonalHeight,
                                       "crs": getattr(mc.TargetCRS, "Name", None) if mc.TargetCRS else None}

    # 1. Which elements are building work, and which form one element with their parts
    alle = [e for e in f.by_type("IfcElement") if not e.is_a("IfcOpeningElement")]
    raus: Counter = Counter()
    kandidaten = []
    for e in alle:
        grund = nicht_eingeplant(e)
        if grund:
            raus[grund] += 1
        else:
            kandidaten.append(e)
    kandidaten_ids = {e.id() for e in kandidaten}
    geo = _geometrie(f, kandidaten)

    gruppe_von: dict[int, int] = {}  # part id → assembly id (the assembly counts, the part not)
    eltern_von: dict[int, str] = {}  # part id → class of a split assembly (kept as context)
    aufgeloest: dict[int, list] = {}  # split assembly id → its direct parts
    baugruppen = Counter()

    def zuordnen(e):
        teile = [t for t in _teile(e) if t.id() in kandidaten_ids]
        if not teile:
            return
        cls = ifc_klasse(e)
        if cls in ZUSAMMENFASSEN or all(t.is_a("IfcBuildingElementPart") for t in teile):
            for t in _alle_teile(e):
                if t.id() in kandidaten_ids:
                    gruppe_von[t.id()] = e.id()
            baugruppen[f"{cls} (zusammengefasst)"] += 1
        else:
            aufgeloest[e.id()] = teile
            baugruppen[f"{cls} (in Teile aufgelöst)"] += 1
            for t in teile:
                eltern_von[t.id()] = cls
                zuordnen(t)

    for e in kandidaten:
        eltern = ifcopenshell.util.element.get_aggregate(e)
        if eltern is None or eltern.id() not in kandidaten_ids:
            zuordnen(e)  # from the top of each assembly
    zusammen: dict[int, list] = defaultdict(list)
    for e in kandidaten:
        if e.id() in gruppe_von and e.id() in geo:
            zusammen[gruppe_von[e.id()]].append(geo[e.id()])
    n_teile = Counter(gruppe_von.values())
    ohne_geometrie = Counter()
    bauteile = []
    for e in kandidaten:
        if e.id() in gruppe_von:
            continue
        if e.id() in aufgeloest and any(t.id() in geo or zusammen.get(t.id()) or t.id() in aufgeloest
                                        for t in aufgeloest[e.id()]):
            if e.id() in geo:  # e.g. an IfcRoof with a body of its own and slabs: the slabs count
                raus["Baugruppe mit eigener Geometrie, Teile gezählt"] += 1
            continue
        teile = ([geo[e.id()]] if e.id() in geo else []) + zusammen.get(e.id(), [])
        if not teile:
            ohne_geometrie[ifc_klasse(e)] += 1
            continue
        bauteile.append((e, _vereinen(teile), n_teile[e.id()]))

    # 2. Local origin: far from the origin, float32 in the browser is too coarse
    if bauteile:
        lo_all = np.min([g["min"] for _, g, _ in bauteile], axis=0)
        hi_all = np.max([g["max"] for _, g, _ in bauteile], axis=0)
    else:
        lo_all = hi_all = np.zeros(3)
    ursprung = np.zeros(3)
    for i in (0, 1, 2):
        if max(abs(lo_all[i]), abs(hi_all[i])) > WEIT_WEG:
            ursprung[i] = float(np.floor(lo_all[i])) if i == 2 else float(np.floor(lo_all[i] / 10) * 10)

    # 3. Buildings and storeys
    alle_gebaeude = f.by_type("IfcBuilding")
    gb_namen: dict[int, str] = {}
    for gb in alle_gebaeude:
        name = _gebaeude_name(gb, len(alle_gebaeude))
        while name in gb_namen.values():
            name += " (2)"
        gb_namen[gb.id()] = name
    standard_gb = gb_namen[alle_gebaeude[0].id()] if len(alle_gebaeude) == 1 else "Gebäude"

    geschoss_info: dict[int, dict] = {}  # storey id → {name, hoehe, gebaeude}

    def geschoss_von(storey):
        if storey.id() in geschoss_info:
            return geschoss_info[storey.id()]
        gb = storey
        while gb is not None and not gb.is_a("IfcBuilding"):
            gb = ifcopenshell.util.element.get_aggregate(gb)
        z = _welt_z(storey, laenge)
        if (z is None or abs(z) < 1e-6) and storey.Elevation:
            z = float(storey.Elevation) * laenge + ((_welt_z(gb, laenge) or 0.0) if gb is not None else 0.0)
        info = {"name": (storey.Name or "").strip(), "hoehe": (z or 0.0) - ursprung[2],
                "gebaeude": gb_namen.get(gb.id(), standard_gb) if gb is not None else standard_gb}
        geschoss_info[storey.id()] = info
        return info

    ohne_geschoss = Counter()
    ohne_gebaeude = 0
    zeilen = []  # (element, geo, parts, building name, storey info or None)
    for e, g, n_teile in bauteile:
        storey = ifcopenshell.util.element.get_container(e, ifc_class="IfcBuildingStorey")
        if storey is not None:
            info = geschoss_von(storey)
            zeilen.append([e, g, n_teile, info["gebaeude"], info])
            continue
        gb = _gebaeude(e)
        if gb is None:
            ohne_gebaeude += 1
        zeilen.append([e, g, n_teile, gb_namen.get(gb.id(), standard_gb) if gb is not None else standard_gb, None])

    # Storey names must be unique per building, and storeys sharing one height (some
    # exports put every storey at 0) get the height of their elements
    pro_gb: dict[str, list] = defaultdict(list)
    for info in geschoss_info.values():
        pro_gb[info["gebaeude"]].append(info)
    for gb_name, infos in pro_gb.items():
        gesehen = Counter()
        for info in sorted(infos, key=lambda i: i["hoehe"]):
            info["name"] = info["name"] or f"Geschoss {info['hoehe']:+.2f}"
            gesehen[info["name"]] += 1
            if gesehen[info["name"]] > 1:
                info["name"] += f" ({gesehen[info['name']]})"
        hoehen = Counter(round(i["hoehe"], 2) for i in infos)
        for info in infos:
            if hoehen[round(info["hoehe"], 2)] > 1:
                zs = [z[1]["min"][2] - ursprung[2] for z in zeilen if z[4] is info]
                if zs:
                    info["hoehe"] = round(float(np.median(zs)), 2)
                    info["hoehe_aus_bauteilen"] = True
    for z in zeilen:  # no storey: the highest storey of the building at or below the element
        if z[4] is not None:
            continue
        unten = z[1]["min"][2] - ursprung[2]
        kandidaten_g = sorted(pro_gb.get(z[3], []), key=lambda i: i["hoehe"])
        if not kandidaten_g:
            info = {"name": "ohne Geschoss", "hoehe": round(float(unten), 2), "gebaeude": z[3]}
            pro_gb[z[3]].append(info)
            kandidaten_g = [info]
        passend = [i for i in kandidaten_g if i["hoehe"] <= unten + 0.3]
        z[4] = passend[-1] if passend else kandidaten_g[0]
        z.append("Höhenlage")
        ohne_geschoss[ifc_klasse(z[0])] += 1

    # 4. Building outlines, proposals per element. The outline is the box of all
    # elements, except thin ones (< 3 cm, e.g. a 1 mm terrain "slab" or road
    # marking) reaching more than 2 m beyond the walls, columns and facade
    gebaeude: dict[str, dict] = {}
    for z in zeilen:
        gebaeude.setdefault(z[3], {"name": z[3], "zeilen": []})["zeilen"].append(z)
    ausserhalb = 0
    for gb in gebaeude.values():
        kern = [z for z in gb["zeilen"] if ifc_klasse(z[0]) in UMRISS_KLASSEN] or gb["zeilen"]
        k_lo = np.min([z[1]["min"] for z in kern], axis=0) - ursprung
        k_hi = np.max([z[1]["max"] for z in kern], axis=0) - ursprung
        gb["min"], gb["max"] = np.full(3, np.inf), np.full(3, -np.inf)
        for z in gb["zeilen"]:
            lo_e, hi_e = z[1]["min"] - ursprung, z[1]["max"] - ursprung
            if (np.min(hi_e - lo_e) < 0.03
                    and (np.any(lo_e[:2] < k_lo[:2] - 2.0) or np.any(hi_e[:2] > k_hi[:2] + 2.0))):
                ausserhalb += 1  # still scheduled, but does not move the outline
                continue
            gb["min"], gb["max"] = np.minimum(gb["min"], lo_e), np.maximum(gb["max"], hi_e)

    out_elemente = []
    mengen = Counter()
    aussen_quelle = Counter()
    proxies = 0
    for name, gb in gebaeude.items():
        lo, hi = gb["min"], gb["max"]
        for z in gb["zeilen"]:
            e, g, n_teile, _, info = z[:5]
            cls = ifc_klasse(e)
            emin, emax = g["min"] - ursprung, g["max"] - ursprung
            d = emax - emin
            kontext = {"klasse": cls, "eltern": eltern_von.get(e.id()), "senkrecht": bool(np.argmin(d) != 2)}
            vorschlag = einordnen(e, _am_rand(e, emin, emax, lo, hi, cls), kontext)
            aussen_quelle[vorschlag.pop("_aussen")] += 1
            merkmale = vorschlag.pop("_merkmale")
            # a floor finish modelled as a slab is measured like a covering (m², not m³)
            cls_menge = "IfcCovering" if cls == "IfcSlab" and vorschlag["gewerk"] in BODEN_GEWERKE else cls
            menge, einheit, herkunft = hauptmenge(e, cls_menge, faktoren, g, f)
            mengen["Geometrie (Qto unplausibel)" if "unplausibel" in herkunft else
                   "Geometrie" if herkunft.startswith("Geometrie") else
                   "Anzahl" if herkunft == "Anzahl" else "Qto"] += 1
            proxies += e.is_a("IfcBuildingElementProxy")
            typ = vordefiniert(e)
            eintrag = {
                "id": e.GlobalId, "klasse": cls, "typ": "" if typ == "NOTDEFINED" else typ,
                "name": e.Name or "", "gebaeude": name,
                "geschoss": info["name"], "hoehe": round(float(info["hoehe"]), 3),
                "min": [round(float(v), 3) for v in emin], "max": [round(float(v), 3) for v in emax],
                "menge": round(menge, 3), "einheit": einheit, "mengenquelle": herkunft,
                "fensteroeffnung": bool(e.is_a("IfcWall") and any(
                    fl.RelatedBuildingElement.is_a("IfcWindow")
                    for rel in e.HasOpenings for fl in rel.RelatedOpeningElement.HasFillings)),
                **vorschlag,
            }
            if cls != e.is_a():
                eintrag["ifc_klasse"] = e.is_a()
            if n_teile:
                eintrag["teile"] = n_teile
            if len(z) > 5:
                eintrag["geschossquelle"] = z[5]
            if geometrie:
                eintrag["farbe"] = [round(c, 3) for c in g["farbe"]]
                lokal = (g["verts"] - ursprung).astype(np.float32)
                eintrag["verts"] = base64.b64encode(lokal.tobytes()).decode()
                eintrag["faces"] = base64.b64encode(g["faces"].astype(np.uint32).tobytes()).decode()
            z.append(eintrag)
            z.append(merkmale)
            out_elemente.append(eintrag)
        _nach_lage([z[-2] for z in gb["zeilen"]])
        for z in gb["zeilen"]:  # the catalogue row, after the cost groups by position
            z[-2].update(art_von(z[-2], z.pop()))

    # 5. Construction-section proposals per building (local coordinates)
    vorschlaege = []
    for name, gb in gebaeude.items():
        lo, hi = gb["min"], gb["max"]
        achse = 0 if (hi[0] - lo[0]) >= (hi[1] - lo[1]) else 1
        quer = 1 - achse
        eintraege = [z[-1] for z in gb["zeilen"]]
        stuetzend = [(np.array(el["min"]), np.array(el["max"])) for el in eintraege
                     if el["klasse"] in ("IfcWall", "IfcColumn") and el["gewerk"].startswith("Rohbau")]
        # The work is spread like the elements (one each): volumes would let one big
        # podium or base slab pull every cut onto itself
        gew_main = [((el["min"][achse] + el["max"][achse]) / 2, 1.0) for el in eintraege]
        gew_quer = [((el["min"][quer] + el["max"][quer]) / 2, 1.0) for el in eintraege]
        flaeche = float((hi[0] - lo[0]) * (hi[1] - lo[1]))
        optionen = []
        for k in (1, 2, 3, 4):
            if k > 1 and (hi[achse] - lo[achse]) / k < 8:
                continue  # sections narrower than 8 m make no sense
            schnitte, n = _schnitte_bewerten(stuetzend, lo[achse], hi[achse], achse, k, gew_main)
            grenzen = [float(lo[achse]), *schnitte, float(hi[achse])]
            if k > 1 and any(b - a < 6.0 for a, b in zip(grenzen, grenzen[1:])):
                continue  # a section narrower than 6 m: not a sensible proposal
            optionen.append({"id": f"{k}", "art": "linear", "k": k, "achse": "xy"[achse], "schnitte": schnitte,
                             "geschnitten": n})
        if (hi[0] - lo[0]) >= 16 and (hi[1] - lo[1]) >= 16:
            s1, n1 = _schnitte_bewerten(stuetzend, lo[achse], hi[achse], achse, 2, gew_main)
            s2, n2 = _schnitte_bewerten(stuetzend, lo[quer], hi[quer], quer, 2, gew_quer)
            optionen.append({"id": "q", "art": "viertel", "k": 4, "achse": "xy"[achse], "schnitte": s1,
                             "quer": "xy"[quer], "querschnitte": s2, "geschnitten": n1 + n2})
        # Recommendation: about 400–700 m² per section and storey (a common takt area),
        # few walls/columns cut per storey, straight cuts slightly preferred
        n_geschosse = max(1, len({round(el["min"][2], 1) for el in eintraege if el["klasse"] in ("IfcSlab",)}))
        ziel = max(1, min(4, round(flaeche / 550)))
        for o in optionen:
            o["geschnitten_je_geschoss"] = round(o["geschnitten"] / n_geschosse, 1)
        empfohlen = min(optionen, key=lambda o: (abs(o["k"] - ziel) * 3 + o["geschnitten_je_geschoss"] * 0.5
                                                  + (0.5 if o["art"] == "viertel" else 0)))
        vorschlaege.append({"gebaeude": name, "flaeche": round(flaeche, 1),
                            "min": [round(float(v), 2) for v in lo], "max": [round(float(v), 2) for v in hi],
                            "optionen": optionen, "empfohlen": empfohlen["id"]})

    # 6. The model's own work schedules, their elements as the analysis counts them (T3)
    ids_von: dict[int, list[str]] = {z[0].id(): [z[0].GlobalId] for z in zeilen}
    for teil, gruppe in gruppe_von.items():
        if gruppe in ids_von:
            ids_von[teil] = ids_von[gruppe]

    def aufloesen(i: int) -> list[str]:
        if i not in ids_von:
            ids_von[i] = []  # guards against a loop in the decomposition
            ids_von[i] = [g for t in aufgeloest.get(i, []) for g in aufloesen(t.id())]
        return ids_von[i]

    for i in aufgeloest:
        aufloesen(i)

    def grund_von(e) -> str:
        grund = nicht_eingeplant(e)
        return f"nicht eingeplant ({grund})" if grund else "ohne Geometrie"

    plaene, plan_pruefung = terminplaene(f, {i: g for i, g in ids_von.items() if g}, grund_von)

    geschosse = sorted({(e["gebaeude"], e["geschoss"], e["hoehe"]) for e in out_elemente}, key=lambda t: (t[0], t[2]))
    projects = f.by_type("IfcProject")
    statistik = defaultdict(lambda: {"anzahl": 0, "hoch": 0})
    arten_im_modell = Counter(e["art"] for e in out_elemente)
    for e in out_elemente:
        statistik[e["gewerk"]]["anzahl"] += 1
        statistik[e["gewerk"]]["hoch"] += e["sicherheit"] == "hoch"
    pruefung.update({
        "elemente_im_modell": len(alle),
        "bauteile": len(out_elemente),
        "nicht_eingeplant": dict(raus),
        "ohne_geometrie": dict(ohne_geometrie),
        "baugruppen": dict(baugruppen),
        "teile_zusammengefasst": len(gruppe_von),
        "ohne_geschoss": dict(ohne_geschoss),
        "ohne_gebaeude": ohne_gebaeude,
        "proxies": proxies,
        "ausserhalb_umriss": ausserhalb,
        "keine_regel": sum(1 for e in out_elemente if "keine Regel" in e["grund"]),
        "mengen": dict(mengen),
        "aussen_quelle": dict(aussen_quelle),
        "geschosse_hoehe_aus_bauteilen": sorted(i["name"] for i in geschoss_info.values()
                                                if i.get("hoehe_aus_bauteilen")),
        "laufzeit_s": round(time.time() - t0, 1),
    })
    if plan_pruefung:
        pruefung["terminplan"] = plan_pruefung
    return {
        "format": "bauablauf-analyse/1",
        "projekt": (projects[0].Name if projects else None) or "Projekt",
        "ursprung": [round(float(v), 3) for v in ursprung],
        "gewerke": [{"name": n, "gruppe": g} for n, g in GEWERKE],
        "gebaeude": vorschlaege,
        "geschosse": [{"gebaeude": g, "name": n, "hoehe": h} for g, n, h in geschosse],
        "elemente": out_elemente,
        "positionen": lv_positionen(f, faktoren),
        "statistik": dict(statistik),
        "modellpruefung": pruefung,
        # optional (T2a): the catalogue rows in use, and the work steps with their predecessors
        "katalog": [katalog.zeile_ohne_regel(a) for a in katalog.ARTEN if a["id"] in arten_im_modell],
        "stufen": katalog.stufen_json(),
        # optional (T3): the model's own work schedules (IfcWorkSchedule), see terminplaene()
        **({"terminplaene": plaene} if plaene else {}),
    }
