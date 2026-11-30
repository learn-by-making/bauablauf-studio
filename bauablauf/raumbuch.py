"""Room list from the model's IfcSpace, in the column layout of LV Studio's
sample room lists (beispiele/Raumliste_*.csv): semicolon, decimal comma, UTF-8 with BOM.
Door list from the model's IfcDoor, in the same file conventions.
"""

from __future__ import annotations

import ifcopenshell
import ifcopenshell.util.element

from .modell import PSET_BAUTEIL, PSET_RAUM

SPALTEN = ["Raum-Nr.", "Raumbezeichnung", "Geschoss", "Fläche [m²]", "Umfang [m]", "LH", "Belag Boden",
           "Wand", "Decke", "Sockel", "Öffnungen [m²]", "Nutzungsart", "Bemerkung"]


def _zahl(v, stellen: int = 2) -> str:
    return "" if v is None else f"{v:.{stellen}f}".replace(".", ",")


def raumliste_csv(f: ifcopenshell.file) -> str:
    rows = [";".join(SPALTEN)]
    for space in sorted(f.by_type("IfcSpace"), key=lambda s: s.Name):
        raum = ifcopenshell.util.element.get_pset(space, PSET_RAUM) or {}
        qto = ifcopenshell.util.element.get_pset(space, "Qto_SpaceBaseQuantities") or {}
        rows.append(";".join([
            space.Name or "", space.LongName or "", raum.get("Geschoss", ""),
            _zahl(qto.get("NetFloorArea")), _zahl(qto.get("GrossPerimeter")), _zahl(qto.get("Height")),
            raum.get("BelagBoden", ""), raum.get("Wand", ""), raum.get("Decke", ""), raum.get("Sockel", ""),
            "", raum.get("Nutzungsart", ""), raum.get("Bauabschnitt", ""),
        ]))
    return "\n".join(rows) + "\n"


# --- door list ------------------------------------------------------------------------------------------

TUER_SPALTEN = ["Tür-Nr.", "Raum (von)", "Raum (nach)", "Geschoss", "Typ", "Breite [m]", "Höhe [m]",
                "Feuerwiderstand", "Rauchschutz", "Material", "OZ"]


def tuer_raeume(door) -> list:
    """The rooms (IfcSpace) a door is linked to: by IfcRelReferencedInSpatialStructure or by a space
    boundary, in that order, each once."""
    raeume = []
    for rel in getattr(door, "ReferencedInStructures", None) or []:
        if rel.RelatingStructure.is_a("IfcSpace"):
            raeume.append(rel.RelatingStructure)
    for rel in getattr(door, "ProvidesBoundaries", None) or []:
        if rel.RelatingSpace and rel.RelatingSpace.is_a("IfcSpace"):
            raeume.append(rel.RelatingSpace)
    return list(dict.fromkeys(raeume))


def _geschoss(element):
    """The storey an element is in, also when it is a part of an assembly (e.g. a door in a curtain wall)."""
    while element is not None:
        container = ifcopenshell.util.element.get_container(element)
        if container is not None:
            return container
        element = ifcopenshell.util.element.get_aggregate(element)
    return None


def _material(element) -> str:
    """The element's IfcMaterial (or its type's); without one, the name of its surface style."""
    m = ifcopenshell.util.element.get_material(element, should_skip_usage=True)
    if m is not None:
        namen = [x.Name for x in ifcopenshell.util.element.get_materials(element) if x.Name] or [getattr(m, "Name", "")]
        return ", ".join(dict.fromkeys(n for n in namen if n))
    stile = []
    for rep in (element.Representation.Representations if element.Representation else []):
        for item in rep.Items:
            for styled in item.StyledByItem or []:
                for style in styled.Styles:
                    for s in (style.Styles if style.is_a("IfcPresentationStyleAssignment") else [style]):
                        if s.is_a("IfcSurfaceStyle") and s.Name:
                            stile.append(s.Name)
    return ", ".join(dict.fromkeys(stile))


def _typ(door) -> str:
    """IfcDoorType name, else LVS_Bauteil.Typ, else Pset_DoorCommon.Reference."""
    t = ifcopenshell.util.element.get_type(door)
    if t is not None and t.Name:
        return t.Name
    bauteil = ifcopenshell.util.element.get_pset(door, PSET_BAUTEIL) or {}
    common = ifcopenshell.util.element.get_pset(door, "Pset_DoorCommon") or {}
    return str(bauteil.get("Typ") or common.get("Reference") or "")


def tuerliste_csv(f: ifcopenshell.file) -> str:
    """One row per IfcDoor. Reads only the IFC: the rooms the door is linked to (the first as "von",
    a second as "nach"), storey, type, width × height, Pset_DoorCommon.FireRating / SmokeStop,
    material, the LV positions in LVS_Zuordnung.OZ. A field the model does not have stays empty."""
    rows = [";".join(TUER_SPALTEN)]

    def raum_text(space) -> str:
        return " ".join(x for x in (space.Name, space.LongName) if x)

    zeilen = []
    for door in f.by_type("IfcDoor"):
        common = ifcopenshell.util.element.get_pset(door, "Pset_DoorCommon") or {}
        qto = ifcopenshell.util.element.get_pset(door, "Qto_DoorBaseQuantities") or {}
        zuordnung = ifcopenshell.util.element.get_pset(door, "LVS_Zuordnung") or {}
        raeume = tuer_raeume(door)
        storey = _geschoss(door)
        rauch = common.get("SmokeStop")
        zeilen.append(((storey.Elevation or 0.0) if storey else 0.0, door.Name or "", [
            door.Tag or door.Name or "",
            raum_text(raeume[0]) if raeume else "", raum_text(raeume[1]) if len(raeume) > 1 else "",
            (storey.Name or "") if storey else "", _typ(door),
            _zahl(door.OverallWidth or qto.get("Width"), 3), _zahl(door.OverallHeight or qto.get("Height"), 3),
            str(common.get("FireRating") or ""), "" if rauch is None else ("ja" if rauch else "nein"),
            _material(door), str(zuordnung.get("OZ") or "").replace(";", ", "),
        ]))
    for _, _, zeile in sorted(zeilen, key=lambda z: (z[0], z[1])):
        rows.append(";".join(zeile))
    return "\n".join(rows) + "\n"
