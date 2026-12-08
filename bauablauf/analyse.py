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
import ifcopenshell.util.unit
import numpy as np

from bauablauf import gewerke, katalog
from bauablauf.einordnung import _PSETS, BODEN_GEWERKE, _text, einordnung, ifc_klasse, vordefiniert
from bauablauf.zugehoerigkeit import Zugehoerigkeit

# --- Trades: name and group, in the order of work on one storey (from bauablauf/gewerke.py) -------
# The schedule engine uses the order.
GEWERKE = gewerke.GEWERKE
GEWERK_GRUPPE = dict(GEWERKE)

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
UMRISS_KLASSEN = ("IfcWall", "IfcColumn", "IfcCurtainWall", "IfcWindow", "IfcDoor")  # define the outline
WEIT_WEG = 1000.0  # m: models farther than this from their origin are moved to a local origin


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
    zug = Zugehoerigkeit(f)  # assemblies; storeys below, once the geometry gives the bottoms
    geo = _geometrie(f, kandidaten)

    gruppe_von: dict[int, int] = {}  # part id → assembly id (the assembly counts, the part not)
    eltern_von: dict[int, str] = {}  # part id → class of a split assembly (kept as context)
    aufgeloest: dict[int, list] = {}  # split assembly id → its direct parts
    baugruppen = Counter()

    def zuordnen(e):
        teile = [t for t in zug.direkte_teile_von(e) if t.id() in kandidaten_ids]
        if not teile:
            return
        cls = ifc_klasse(e)
        if cls in ZUSAMMENFASSEN or all(t.is_a("IfcBuildingElementPart") for t in teile):
            for t in zug.teile_von(e):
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
        eltern = zug.ganzes_von(e)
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

    # 3. Buildings and storeys (bauablauf/zugehoerigkeit.py); the geometry's bottom decides
    # an element without storey and the height of storeys that share one height
    geschoss_info: dict[tuple, dict] = {}  # (building, storey name) → {name, hoehe, gebaeude}

    def info_von(g) -> dict:
        schluessel = (g.gebaeude, g.name)
        if schluessel not in geschoss_info:
            geschoss_info[schluessel] = {"name": g.name, "hoehe": g.hoehe_m - ursprung[2], "gebaeude": g.gebaeude,
                                         "hoehe_aus_bauteilen": g.hoehe_aus_bauteilen}
        return geschoss_info[schluessel]

    zug = Zugehoerigkeit(f, unterkante={e.id(): float(g["min"][2]) for e, g, _ in bauteile})
    ohne_geschoss = Counter()
    ohne_gebaeude = 0
    zeilen = []  # (element, geo, parts, building name, storey info[, "Höhenlage"])
    for e, g, n_teile in bauteile:
        gs = zug.geschoss_von(e)
        zeile = [e, g, n_teile, gs.gebaeude, info_von(gs)]
        if gs.quelle != "ifc":
            zeile.append("Höhenlage")
            ohne_geschoss[ifc_klasse(e)] += 1
            ohne_gebaeude += zug.gebaeude_von(e).building is None
        zeilen.append(zeile)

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
        bauteile = []  # trade, cost group and catalogue row of the building's elements: one call (bauablauf/einordnung.py)
        for z in gb["zeilen"]:
            e, g = z[:2]
            cls = ifc_klasse(e)
            emin, emax = g["min"] - ursprung, g["max"] - ursprung
            d = emax - emin
            typ = vordefiniert(e)
            bauteile.append({"element": e, "klasse": cls, "typ": "" if typ == "NOTDEFINED" else typ,
                             "min": [round(float(v), 3) for v in emin], "max": [round(float(v), 3) for v in emax],
                             "aussen_geom": _am_rand(e, emin, emax, lo, hi, cls),
                             "kontext": {"eltern": eltern_von.get(e.id()), "senkrecht": bool(np.argmin(d) != 2)}})
        for z, b, eo in zip(gb["zeilen"], bauteile, einordnung(bauteile)):
            e, g, n_teile, _, info = z[:5]
            cls = b["klasse"]
            aussen_quelle[eo.pop("aussen_quelle")] += 1
            # a floor finish modelled as a slab is measured like a covering (m², not m³)
            cls_menge = "IfcCovering" if cls == "IfcSlab" and eo["gewerk"] in BODEN_GEWERKE else cls
            menge, einheit, herkunft = hauptmenge(e, cls_menge, faktoren, g, f)
            mengen["Geometrie (Qto unplausibel)" if "unplausibel" in herkunft else
                   "Geometrie" if herkunft.startswith("Geometrie") else
                   "Anzahl" if herkunft == "Anzahl" else "Qto"] += 1
            proxies += e.is_a("IfcBuildingElementProxy")
            eintrag = {
                "id": e.GlobalId, "klasse": cls, "typ": b["typ"],
                "name": e.Name or "", "gebaeude": name,
                "geschoss": info["name"], "hoehe": round(float(info["hoehe"]), 3),
                "min": b["min"], "max": b["max"],
                "menge": round(menge, 3), "einheit": einheit, "mengenquelle": herkunft,
                "fensteroeffnung": bool(e.is_a("IfcWall") and any(
                    fl.RelatedBuildingElement.is_a("IfcWindow")
                    for rel in e.HasOpenings for fl in rel.RelatedOpeningElement.HasFillings)),
                **{k: eo[k] for k in ("gewerk", "kg", "grund", "sicherheit")},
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
            eintrag.update({k: eo[k] for k in ("art", "ve", "art_sicherheit", "art_grund")})
            z.append(eintrag)
            out_elemente.append(eintrag)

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

    # 6. The model's own work schedules, their elements as the analysis counts them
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
                                                if i["hoehe_aus_bauteilen"]),
        "laufzeit_s": round(time.time() - t0, 1),
    })
    if plan_pruefung:
        pruefung["terminplan"] = plan_pruefung
    return {
        "format": "bauablauf-analyse/1",
        "projekt": (projects[0].Name if projects else None) or "Projekt",
        "ursprung": [round(float(v), 3) for v in ursprung],
        "gewerke": [{"name": n, "gruppe": g, "farbe": gewerke.FARBE[n]} for n, g in GEWERKE],
        "gebaeude": vorschlaege,
        "geschosse": [{"gebaeude": g, "name": n, "hoehe": h} for g, n, h in geschosse],
        "elemente": out_elemente,
        "positionen": lv_positionen(f, faktoren),
        "statistik": dict(statistik),
        "modellpruefung": pruefung,
        # optional: the catalogue rows in use, and the work steps with their predecessors
        "katalog": [katalog.zeile_ohne_regel(a) for a in katalog.ARTEN if a["id"] in arten_im_modell],
        "stufen": katalog.stufen_json(),
        # optional: the model's own work schedules (IfcWorkSchedule), see terminplaene()
        **({"terminplaene": plaene} if plaene else {}),
    }
