"""Generic IFC4 building blocks for the demo models: spatial structure, elements,
openings, slabs, systems, colours, base quantities, and element lookup.

Pure IfcOpenShell — no Blender. Every element gets the property set
``LVS_Bauteil`` (Bauteilschlüssel, Geschoss, Bauabschnitt, …); LV positions and
schedule tasks find their elements through it.
"""

from __future__ import annotations

import math

import ifcopenshell
import ifcopenshell.api.aggregate
import ifcopenshell.api.context
import ifcopenshell.api.feature
import ifcopenshell.api.geometry
import ifcopenshell.api.project
import ifcopenshell.api.pset
import ifcopenshell.api.root
import ifcopenshell.api.spatial
import ifcopenshell.api.style
import ifcopenshell.api.system
import ifcopenshell.api.unit
import ifcopenshell.geom
import ifcopenshell.util.element
import numpy as np
from ifc5d import qto

PSET_BAUTEIL = "LVS_Bauteil"
PSET_ZUORDNUNG = "LVS_Zuordnung"
PSET_RAUM = "LVS_Raum"


def matrix(x: float, y: float, z: float, angle_deg: float = 0.0) -> np.ndarray:
    """Placement: translation plus rotation about Z."""
    a = math.radians(angle_deg)
    m = np.eye(4)
    m[0][0], m[0][1] = math.cos(a), -math.sin(a)
    m[1][0], m[1][1] = math.sin(a), math.cos(a)
    m[:3, 3] = (x, y, z)
    return m


class Builder:
    """
    bauteile:  {Bauteilschlüssel: (IFC class, predefined type, description, colour name)}
    farben:    {colour name: (r, g, b)}
    geschosse: [(key, name, elevation)] or [(key, name, elevation, building name)]
               — with a building name, storeys go into that IfcBuilding (several
               buildings on one site, e.g. a campus); otherwise into `gebaeude`.
    """

    def __init__(self, projekt_name: str, gebaeude: str, geschosse, bauteile: dict, farben: dict) -> None:
        f = ifcopenshell.api.project.create_file(version="IFC4")
        self.f = f
        self.bauteile = bauteile
        self.project = ifcopenshell.api.root.create_entity(f, ifc_class="IfcProject", name=projekt_name)
        ifcopenshell.api.unit.assign_unit(f, length={"is_metric": True, "raw": "METERS"})  # m, m², m³
        eur = ifcopenshell.api.unit.add_monetary_unit(f, currency="EUR")
        ifcopenshell.api.unit.assign_unit(f, units=[eur])
        model = ifcopenshell.api.context.add_context(f, context_type="Model")
        self.body = ifcopenshell.api.context.add_context(
            f, context_type="Model", context_identifier="Body", target_view="MODEL_VIEW", parent=model
        )
        site = self._spatial("IfcSite", "Grundstück", self.project)
        self.buildings = {}
        self.storeys = {}
        for key, name, elevation, *haus in geschosse:
            haus_name = haus[0] if haus else gebaeude
            if haus_name not in self.buildings:
                self.buildings[haus_name] = self._spatial("IfcBuilding", haus_name, site)
            storey = self._spatial("IfcBuildingStorey", name, self.buildings[haus_name])
            storey.Elevation = elevation
            ifcopenshell.api.geometry.edit_object_placement(f, product=storey, matrix=matrix(0, 0, elevation))
            self.storeys[key] = storey
        self.styles = {}
        for name, rgb in farben.items():
            style = ifcopenshell.api.style.add_style(f, name=name)
            ifcopenshell.api.style.add_surface_style(
                f, style=style, ifc_class="IfcSurfaceStyleShading",
                attributes={"SurfaceColour": {"Name": None, "Red": rgb[0], "Green": rgb[1], "Blue": rgb[2]}},
            )
            self.styles[name] = style
        self.systems = {}

    def _spatial(self, ifc_class, name, parent):
        element = ifcopenshell.api.root.create_entity(self.f, ifc_class=ifc_class, name=name)
        ifcopenshell.api.aggregate.assign_object(self.f, products=[element], relating_object=parent)
        if ifc_class != "IfcSite":
            ifcopenshell.api.geometry.edit_object_placement(self.f, product=element)
        return element

    def element(self, schluessel: str, name: str, storey_key: str, placement, representation, **eigenschaften):
        """Create an element of the given Bauteilschlüssel. Extra keyword arguments
        (Bauabschnitt=…, Seite=…) go into LVS_Bauteil next to the key and storey."""
        ifc_class, predefined, beschreibung, farbe = self.bauteile[schluessel]
        element = ifcopenshell.api.root.create_entity(
            self.f, ifc_class=ifc_class, name=name, predefined_type=predefined
        )
        element.Description = beschreibung
        ifcopenshell.api.spatial.assign_container(
            self.f, products=[element], relating_structure=self.storeys[storey_key]
        )
        ifcopenshell.api.geometry.edit_object_placement(self.f, product=element, matrix=placement)
        ifcopenshell.api.geometry.assign_representation(self.f, product=element, representation=representation)
        ifcopenshell.api.style.assign_representation_styles(
            self.f, shape_representation=representation, styles=[self.styles[farbe]]
        )
        pset = ifcopenshell.api.pset.add_pset(self.f, product=element, name=PSET_BAUTEIL)
        ifcopenshell.api.pset.edit_pset(
            self.f, pset=pset,
            properties={"Bauteilschluessel": schluessel, "Geschoss": storey_key, **eigenschaften},
        )
        return element

    def box(self, length: float, height: float, thickness: float):
        """A box from the placement origin: length along local X, thickness along
        local Y, height along local Z. Walls, columns, ducts, pipes and fixtures."""
        return ifcopenshell.api.geometry.add_wall_representation(
            self.f, context=self.body, length=length, height=height, thickness=thickness
        )

    def platte(self, polyline, depth: float):
        """Slab-like body: polyline in the local XY plane, extruded `depth` upwards."""
        return ifcopenshell.api.geometry.add_slab_representation(
            self.f, context=self.body, depth=depth, polyline=polyline
        )

    def raum(self, nummer: str, name: str, storey_key: str, x0: float, y0: float, x1: float, y1: float,
             hoehe: float, **eigenschaften):
        """A room (IfcSpace) as a box from the floor, part of its storey. Finishes
        and the construction section go into PSET_RAUM, so a room list (LV Studio's
        Raumliste) can be read straight from the model."""
        z = self.storeys[storey_key].Elevation
        space = ifcopenshell.api.root.create_entity(self.f, ifc_class="IfcSpace", name=nummer)
        space.LongName = name
        ifcopenshell.api.aggregate.assign_object(self.f, products=[space], relating_object=self.storeys[storey_key])
        ifcopenshell.api.geometry.edit_object_placement(self.f, product=space, matrix=matrix(x0, y0, z))
        ifcopenshell.api.geometry.assign_representation(
            self.f, product=space,
            representation=self.platte([(0.0, 0.0), (x1 - x0, 0.0), (x1 - x0, y1 - y0), (0.0, y1 - y0)], hoehe),
        )
        pset = ifcopenshell.api.pset.add_pset(self.f, product=space, name=PSET_RAUM)
        ifcopenshell.api.pset.edit_pset(self.f, pset=pset, properties={"Geschoss": storey_key, **eigenschaften})
        return space

    def netz(self, vertices, faces):
        """Free-form body from a closed triangle/quad mesh (local coordinates)."""
        return ifcopenshell.api.geometry.add_mesh_representation(
            self.f, context=self.body, vertices=[vertices], faces=[faces]
        )

    def opening(self, wall, wall_matrix, wall_thickness, offset, sill, width, height,
                filling_key, name, storey, **eigenschaften):
        """Cut an opening into the wall and fill it with a window or door."""
        f = self.f
        opening = ifcopenshell.api.root.create_entity(f, ifc_class="IfcOpeningElement", name=f"Öffnung {name}")
        ifcopenshell.api.geometry.edit_object_placement(
            f, product=opening, matrix=wall_matrix @ matrix(offset, -0.05, sill)
        )
        ifcopenshell.api.geometry.assign_representation(
            f, product=opening, representation=self.box(width, height, wall_thickness + 0.1)
        )
        ifcopenshell.api.feature.add_feature(f, feature=opening, element=wall)
        frame = 0.07
        fill_local = matrix(offset, (wall_thickness - frame) / 2, sill)
        filling = self.element(filling_key, name, storey, wall_matrix @ fill_local,
                               self.box(width, height, frame), **eigenschaften)
        ifcopenshell.api.feature.add_filling(f, opening=opening, element=filling)
        return filling

    def system(self, name: str, element) -> None:
        """Assign a building-services element to a named IfcDistributionSystem."""
        if name not in self.systems:
            system = ifcopenshell.api.system.add_system(self.f, ifc_class="IfcDistributionSystem")
            system.Name = name
            self.systems[name] = system
        ifcopenshell.api.system.assign_system(self.f, products=[element], system=self.systems[name])

    def fertig(self) -> ifcopenshell.file:
        quantify(self.f)
        return self.f


def quantify(f: ifcopenshell.file) -> None:
    """Base quantities (Qto_*BaseQuantities) calculated from the geometry by ifc5d."""
    rules = qto.rules["IFC4QtoBaseQuantities"]
    elements = (set(f.by_type("IfcElement")) - set(f.by_type("IfcOpeningElement"))) | set(f.by_type("IfcSpace"))
    results = qto.quantify(f, elements, rules)
    qto.edit_qtos(f, results)
    _wandbekleidungen(f)


def _wandbekleidungen(f: ifcopenshell.file) -> None:
    """ifc5d measures a covering's area as its footprint — right for floors and
    ceilings, wrong for a vertical covering (paint, tiles on a wall). For
    CLADDING coverings, area = the largest side of the body (local axes)."""
    settings = ifcopenshell.geom.settings()
    for covering in f.by_type("IfcCovering"):
        if covering.PredefinedType != "CLADDING":
            continue
        verts = np.array(ifcopenshell.geom.create_shape(settings, covering).geometry.verts).reshape(-1, 3)
        a, b = sorted(verts.max(axis=0) - verts.min(axis=0))[1:]
        qto_set = ifcopenshell.util.element.get_pset(covering, "Qto_CoveringBaseQuantities")
        ifcopenshell.api.pset.edit_qto(f, qto=f.by_id(qto_set["id"]),
                                       properties={"NetArea": round(a * b, 4), "GrossArea": round(a * b, 4)})


_index: dict[int, dict] = {}


def elemente(f: ifcopenshell.file, schluessel: str, geschoss: str | None = None,
             bauabschnitt: str | None = None) -> list:
    """All elements with a given Bauteilschlüssel, optionally on one storey / in one section.

    Looked up in an index built once per file (a selector query per call was the
    bottleneck with hundreds of tasks). Build the model completely before the
    first call."""
    index = _index.get(id(f))
    if index is None or index["file"] is not f:
        eintraege: dict[str, list] = {}
        for element in f.by_type("IfcElement"):
            p = ifcopenshell.util.element.get_pset(element, PSET_BAUTEIL)
            if p and "Bauteilschluessel" in p:
                eintraege.setdefault(p["Bauteilschluessel"], []).append(
                    (element, p.get("Geschoss"), p.get("Bauabschnitt")))
        index = _index[id(f)] = {"file": f, "eintraege": eintraege}
    treffer = [e for e, g, ba in index["eintraege"].get(schluessel, [])
               if (geschoss is None or g == geschoss) and (bauabschnitt is None or ba == bauabschnitt)]
    return sorted(treffer, key=lambda e: e.Name)
