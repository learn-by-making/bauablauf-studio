"""Detailed IFC4 building blocks: wall types with layers, walls round corners, coverings
per trade, layered build-ups on slabs, stairs, windows and doors with parts, curtain walls
and curtain wall elements, columns, precast columns, beams and slab panels, foundations,
slabs with openings, excavation, simple building services, built-in furniture.

``DetailBuilder`` extends ``modell.Builder``; the old demos keep using ``Builder``
and are not touched by anything here. Pure IfcOpenShell, no Blender.

Conventions for every helper:

- Coordinates are absolute metres (x, y as in the project's plan, z above the
  project zero). A storey's ``Elevation`` is its finished floor level (FFB).
- Every element gets ``LVS_Bauteil`` (Bauteilschlüssel, Geschoss, …) as in
  ``Builder.element``, so ``lv.py`` and ``modell.elemente`` find it; the standard
  ``Pset_<Class>Common`` (Reference, IsExternal, LoadBearing, FireRating — only
  those the IFC4 template defines); and, when the catalogue entry or the call
  names one, a DIN 276 cost group as an ``IfcClassificationReference``.
- ``bauteile`` entries are ``(IFC class, predefined type, description, colour)``
  as in ``Builder``, optionally with a fifth item, the DIN 276 cost group
  (e.g. ``"331"``). ``kg=`` on a call overrides it for one element.
- ``raum=<IfcSpace>`` on a call links the element to that room
  (IfcRelReferencedInSpatialStructure, plus ``LVS_Bauteil.Raum``); ``im_raum``
  finds them again. The element stays contained in its storey.
- ``typ="F1"`` writes ``LVS_Bauteil.Typ`` (window / door / panel type of the
  specification); ``scripts/pruefen.py`` counts by it.
- Quantities: ``fertig()`` runs ``modell.quantify`` (ifc5d base quantities) and then
  writes the exact areas of coverings made here (openings cut out) and lengths
  that IFC4 has no base quantity for into ``LVS_Mengen.Length``.
- Several modules may build into one ``DetailBuilder``: types, materials and
  classification references are created once per builder and reused.
"""

from __future__ import annotations

import math
from collections import defaultdict
from dataclasses import dataclass, field

import ifcopenshell
import ifcopenshell.api.aggregate
import ifcopenshell.api.classification
import ifcopenshell.api.feature
import ifcopenshell.api.geometry
import ifcopenshell.api.material
import ifcopenshell.api.pset
import ifcopenshell.api.root
import ifcopenshell.api.spatial
import ifcopenshell.api.style
import ifcopenshell.api.type
import ifcopenshell.guid
import ifcopenshell.util.element
import ifcopenshell.util.pset
import numpy as np
from ifcopenshell.util.shape_builder import ShapeBuilder

from .modell import PSET_BAUTEIL, Builder, matrix, quantify

PSET_MENGEN = "LVS_Mengen"  # lengths IFC4 has no base quantity for (skirting, reveals, sills, covers)
KLASSIFIKATION = ("DIN 276", "2018-12")

# Wall types: name → (description, predefined type, [(material, category, thickness)], Pset_WallCommon values).
# The thickness of a wall is the sum of its layers. Modules may pass their own dict.
WANDTYPEN = {
    "STB24": ("Stahlbetonwand C30/37, d=24 cm", "SOLIDWALL",
              [("Stahlbeton C30/37", "concrete", 0.24)], dict(tragend=True, brand="REI 90")),
    "STB20": ("Stahlbetonwand C30/37, d=20 cm (Kern)", "SHEAR",
              [("Stahlbeton C30/37", "concrete", 0.20)], dict(tragend=True, brand="REI 90")),
    "MW24": ("Mauerwerk Kalksandstein, d=24 cm", "SOLIDWALL",
             [("Kalksandstein KS 12-1,8", "masonry", 0.24)], dict(tragend=False, brand="EI 90")),
    "MW115": ("Mauerwerk Kalksandstein, d=11,5 cm", "SOLIDWALL",
              [("Kalksandstein KS 12-1,8", "masonry", 0.115)], dict(tragend=False, brand="EI 30")),
    "KW30": ("Kelleraußenwand WU-Beton C30/37, d=30 cm", "SOLIDWALL",
             [("Stahlbeton WU C30/37", "concrete", 0.30)], dict(tragend=True, brand="REI 90")),
    "ATT20": ("Attika Stahlbeton, d=20 cm", "PARAPET",
              [("Stahlbeton C30/37", "concrete", 0.20)], dict(tragend=False)),
    "TW150": ("Flurwand Metallständer CW 100, beidseitig 2 × 12,5 mm GK, d=15 cm", "PARTITIONING",
              [("Gipskarton GKB 2 × 12,5 mm", "gypsum", 0.025), ("Mineralwolle / CW 100", "insulation", 0.10),
               ("Gipskarton GKB 2 × 12,5 mm", "gypsum", 0.025)], dict(tragend=False, brand="EI 30")),
    "TW100": ("Trennwand Metallständer CW 75, beidseitig 12,5 mm GK, d=10 cm", "PARTITIONING",
              [("Gipskarton GKB 12,5 mm", "gypsum", 0.0125), ("Mineralwolle / CW 75", "insulation", 0.075),
               ("Gipskarton GKB 12,5 mm", "gypsum", 0.0125)], dict(tragend=False)),
}

# Default shapes of the simple services elements and furniture: (dx, dy, dz) in m
GERAETE = {
    "heizkoerper": (1.60, 0.10, 0.60), "wc": (0.38, 0.55, 0.40), "waschtisch": (0.60, 0.45, 0.16),
    "urinal": (0.36, 0.30, 0.65), "leuchte": (0.62, 0.62, 0.08), "luftauslass": (0.60, 0.60, 0.05),
}


@dataclass
class Wand:
    """A wall made by ``DetailBuilder.wand``. ``ref`` is the frame of the reference line
    (origin at its start, local X along it, local Y to its left, z = wall bottom);
    the body lies between local y = ``versatz`` and ``versatz + dicke``."""

    element: ifcopenshell.entity_instance
    ref: np.ndarray
    a: tuple
    b: tuple
    dicke: float
    versatz: float
    z: float
    hoehe: float
    geschoss: str
    laenge: float

    @property
    def richtung(self) -> np.ndarray:
        return self.ref[:2, 0]

    @property
    def normale(self) -> np.ndarray:  # to the left of the reference line
        return self.ref[:2, 1]


@dataclass
class Loch:
    """An opening in a wall, recorded so coverings along that wall leave it free."""

    wand: Wand
    u0: float  # along the reference line, from its start
    u1: float
    z0: float  # absolute
    z1: float
    fuellung: ifcopenshell.entity_instance | None = None
    oben: float = 0.0  # extra height kept free above in the outer layer (Raffstore box)
    unten: float = 0.0  # extra depth kept free below in the outer layer (outer sill)
    aussen: int = 0  # side of the wall that faces outside (+1 left, -1 right, 0 none)


@dataclass
class _Raum:
    space: ifcopenshell.entity_instance
    x0: float
    y0: float
    x1: float
    y1: float
    geschoss: str
    z: float


def _rahmen(x: float, y: float, z: float, dx: tuple, dz: tuple = (0.0, 0.0, 1.0)) -> np.ndarray:
    """Placement with local X along `dx` and local Z along `dz` (Y = Z × X)."""
    ex = np.array(dx, dtype=float)
    ex /= np.linalg.norm(ex)
    ez = np.array(dz, dtype=float)
    ez /= np.linalg.norm(ez)
    ey = np.cross(ez, ex)
    m = np.eye(4)
    m[:3, 0], m[:3, 1], m[:3, 2], m[:3, 3] = ex, ey, ez, (x, y, z)
    return m


def im_raum(raum: ifcopenshell.entity_instance) -> list:
    """All elements linked to a room (IfcSpace) by ``raum=`` on a DetailBuilder call."""
    return sorted((e for rel in raum.ReferencesElements for e in rel.RelatedElements), key=lambda e: e.Name or "")


class DetailBuilder(Builder):
    """``Builder`` with detailed helpers. Additional arguments:

    wandtypen: {type name: (description, predefined type, [(material, category, thickness)], pset values)};
               default ``WANDTYPEN``.
    """

    def __init__(self, projekt_name: str, gebaeude: str, geschosse, bauteile: dict, farben: dict,
                 wandtypen: dict | None = None) -> None:
        super().__init__(projekt_name, gebaeude, geschosse, bauteile, farben)
        self.sb = ShapeBuilder(self.f)
        self.wandtypen = wandtypen or WANDTYPEN
        self._typen: dict = {}  # (IFC type class, name) → type entity
        self._materialien: dict = {}
        self._kg: dict[str, list] = defaultdict(list)  # cost group → elements
        self._im_raum: dict[int, list] = defaultdict(list)  # space id → elements
        self._mengen: dict[int, dict] = defaultdict(dict)  # element id → {qto name: {quantity: value}}
        self._raeume: dict[int, _Raum] = {}
        self.loecher: list[Loch] = []
        self._mit_laibung: set[int] = set()  # openings that have their reveals (``wdvs``)
        self._templates = ifcopenshell.util.pset.get_template("IFC4")

    # --- core -----------------------------------------------------------------------

    def element(self, schluessel: str, name: str, storey_key: str, placement, representation, *,
                aussen: bool | None = None, tragend: bool | None = None, brand: str | None = None,
                referenz: str | None = None, raum=None, kg: str | None = None, typ: str | None = None,
                teil_von=None, **eigenschaften):
        """Like ``Builder.element``, plus standard Pset, cost group and room link (see module doc).
        `representation` may be None (an assembly whose parts carry the geometry).
        `teil_von`: an assembly (IfcStair, IfcCurtainWall) this element is a part of —
        then it is aggregated into it instead of being contained in the storey."""
        eintrag = self.bauteile[schluessel]
        ifc_class, predefined, beschreibung, farbe = eintrag[:4]
        element = ifcopenshell.api.root.create_entity(self.f, ifc_class=ifc_class, name=name,
                                                      predefined_type=predefined)
        element.Description = beschreibung
        if predefined == "USERDEFINED" and hasattr(element, "ObjectType"):
            element.ObjectType = beschreibung
        if teil_von is not None:
            ifcopenshell.api.aggregate.assign_object(self.f, products=[element], relating_object=teil_von)
        else:
            ifcopenshell.api.spatial.assign_container(self.f, products=[element],
                                                      relating_structure=self.storeys[storey_key])
        ifcopenshell.api.geometry.edit_object_placement(self.f, product=element, matrix=placement)
        if representation is not None:
            ifcopenshell.api.geometry.assign_representation(self.f, product=element, representation=representation)
            ifcopenshell.api.style.assign_representation_styles(
                self.f, shape_representation=representation, styles=[self.styles[farbe]])
        werte = {"Bauteilschluessel": schluessel, "Geschoss": storey_key, **eigenschaften}
        if typ:
            werte["Typ"] = typ
        if raum is not None:
            werte["Raum"] = raum.Name
            self._im_raum[raum.id()].append(element)
        pset = ifcopenshell.api.pset.add_pset(self.f, product=element, name=PSET_BAUTEIL)
        ifcopenshell.api.pset.edit_pset(self.f, pset=pset, properties=werte)
        self._common(element, Reference=referenz or schluessel, IsExternal=aussen, LoadBearing=tragend,
                     FireRating=brand)
        kg = kg or (eintrag[4] if len(eintrag) > 4 else None)
        if kg:
            self._kg[kg].append(element)
        self._zuletzt = element  # the element made last (helpers that add quantities to it)
        return element

    def _common(self, element, **werte) -> None:
        """Pset_<Class>Common (or Pset_<Class>TypeCommon for services), only with properties
        its IFC4 template defines and only values that are given."""
        cls = element.is_a()[3:]
        for name in (f"Pset_{cls}Common", f"Pset_{cls}TypeCommon"):
            template = self._templates.get_by_name(name)
            if template:
                break
        else:
            return
        erlaubt = {p.Name for p in template.HasPropertyTemplates}
        props = {k: v for k, v in werte.items() if v is not None and k in erlaubt}
        if props:
            pset = ifcopenshell.api.pset.add_pset(self.f, product=element, name=name)
            ifcopenshell.api.pset.edit_pset(self.f, pset=pset, properties=props)

    def menge(self, element, qto: str, **werte) -> None:
        """Set quantities on an element after ``quantify`` (e.g. menge(e, PSET_MENGEN, Length=3.2))."""
        self._mengen[element.id()].setdefault(qto, {}).update({k: round(v, 4) for k, v in werte.items()})

    def _items(self, items):
        return self.sb.get_representation(self.body, list(items))

    def quader(self, x: float, y: float, z: float, dx: float, dy: float, dz: float):
        """One box item (local coordinates), for representations made of several parts."""
        return self.sb.extrude(self.sb.rectangle(size=(float(dx), float(dy)), position=(float(x), float(y))), float(dz),
                               position=(0.0, 0.0, float(z)))

    def rahmenprofil(self, x: float, z: float, breite: float, hoehe: float, staerke: float, y: float, tiefe: float):
        """A rectangular frame (outer size breite × hoehe in the local XZ plane, bars `staerke`
        wide), extruded `tiefe` along local +Y from `y`: window frames, sashes."""
        aussen = self.sb.rectangle(size=(float(breite), float(hoehe)), position=(float(x), float(z)))
        innen = self.sb.rectangle(size=(float(breite - 2 * staerke), float(hoehe - 2 * staerke)),
                                 position=(float(x + staerke), float(z + staerke)))
        profil = self.sb.profile(aussen, inner_curves=[innen])
        return self.sb.extrude(profil, float(tiefe), position=(0.0, float(y), 0.0), **self.sb.extrude_kwargs("Y"))

    def rohr(self, a, e, radius: float):
        """A round bar from a to e (local 3D points): a circle profile extruded along a → e."""
        a, e = np.array(a, float), np.array(e, float)
        d = e - a
        laenge = float(np.linalg.norm(d))
        quer = np.cross(d, (0.0, 0.0, 1.0))
        quer = quer / np.linalg.norm(quer) if np.linalg.norm(quer) > 1e-9 else np.array((1.0, 0.0, 0.0))
        profil = self.f.createIfcCircleProfileDef("AREA", None, None, float(radius))
        return self.sb.extrude(profil, laenge, position=tuple(map(float, a)), position_z_axis=tuple(map(float, d / laenge)),
                               position_x_axis=tuple(map(float, quer)), extrusion_vector=(0.0, 0.0, 1.0))

    def xz_profil(self, punkte, y: float, tiefe: float):
        """A closed polygon in the local XZ plane, extruded `tiefe` along local +Y from `y`."""
        profil = self.sb.profile(self.sb.polyline([(float(a), float(b)) for a, b in punkte], closed=True))
        return self.sb.extrude(profil, float(tiefe), position=(0.0, float(y), 0.0), **self.sb.extrude_kwargs("Y"))

    def _poly_platte(self, umriss, dicke: float, loecher=()):
        """Horizontal body from a polygon (local XY, holes as inner polygons), `dicke` upwards."""
        aussen = self.sb.polyline([(float(a), float(b)) for a, b in umriss], closed=True)
        innen = [self.sb.polyline([(float(a), float(b)) for a, b in h], closed=True) for h in loecher]
        profil = self.sb.profile(aussen, inner_curves=innen)
        return self._items([self.sb.extrude(profil, dicke)])

    # --- spatial: rooms -------------------------------------------------------------

    def raum(self, nummer, name, storey_key, x0, y0, x1, y1, hoehe, **eigenschaften):
        """``Builder.raum``, and the room is remembered for ``raumseiten`` / ``sockelleisten``."""
        space = super().raum(nummer, name, storey_key, x0, y0, x1, y1, hoehe, **eigenschaften)
        self._raeume[space.id()] = _Raum(space, x0, y0, x1, y1, storey_key, self.storeys[storey_key].Elevation)
        return space

    # --- A1 walls with types ----------------------------------------------------------

    def wandtyp(self, name: str):
        """The IfcWallType `name` (from ``wandtypen``) with its IfcMaterialLayerSet; made once."""
        if ("IfcWallType", name) in self._typen:
            return self._typen[("IfcWallType", name)]
        beschreibung, predefined, schichten, _ = self.wandtypen[name]
        typ = ifcopenshell.api.root.create_entity(self.f, ifc_class="IfcWallType", name=name,
                                                  predefined_type=predefined)
        typ.Description = beschreibung
        layer_set = ifcopenshell.api.material.add_material_set(self.f, name=name, set_type="IfcMaterialLayerSet")
        for material, kategorie, dicke in schichten:
            layer = ifcopenshell.api.material.add_layer(self.f, layer_set=layer_set, material=self._material(material, kategorie))
            ifcopenshell.api.material.edit_layer(self.f, layer=layer, attributes={"LayerThickness": dicke})
        ifcopenshell.api.material.assign_material(self.f, products=[typ], material=layer_set)
        self._typen[("IfcWallType", name)] = typ
        return typ

    def _material(self, name: str, kategorie: str):
        if name not in self._materialien:
            self._materialien[name] = ifcopenshell.api.material.add_material(self.f, name=name, category=kategorie)
        return self._materialien[name]

    def wanddicke(self, typ: str) -> float:
        return round(sum(d for *_, d in self.wandtypen[typ][2]), 4)

    def wand(self, schluessel: str, name: str, geschoss: str, a, b, z: float, hoehe: float, typ: str,
             seite: int = 0, **eigenschaften) -> Wand:
        """A wall of type `typ` along the reference line a → b (x, y), from z up `hoehe`.
        seite = 0: the line is the wall's axis; +1: the body lies left of the line;
        -1: right of it. Thickness and layers come from the type. Returns a ``Wand``
        for openings (``fenster``, ``tuer``, ``oeffnung``) and coverings (``wandflaeche``)."""
        dicke = self.wanddicke(typ)
        dx, dy = b[0] - a[0], b[1] - a[1]
        laenge = math.hypot(dx, dy)
        ref = matrix(a[0], a[1], z, math.degrees(math.atan2(dy, dx)))
        versatz = {0: -dicke / 2, 1: 0.0, -1: -dicke}[seite]
        werte = dict(self.wandtypen[typ][3])
        werte.update({k: eigenschaften.pop(k) for k in ("aussen", "tragend", "brand") if k in eigenschaften})
        element = self.element(schluessel, name, geschoss, ref @ matrix(0, versatz, 0), self.box(laenge, hoehe, dicke),
                               referenz=typ, **werte, **eigenschaften)
        ifcopenshell.api.type.assign_type(self.f, related_objects=[element], relating_type=self.wandtyp(typ))
        return Wand(element, ref, tuple(a), tuple(b), dicke, versatz, z, hoehe, geschoss, laenge)

    def wandzug(self, schluessel: str, name: str, geschoss: str, punkte, z: float, hoehe: float, typ: str,
                seite: int = 0, geschlossen: bool = False, **eigenschaften) -> list[Wand]:
        """Walls of type `typ` along the polyline `punkte` [(x, y), …] that turn its corners: one wall
        per segment (named "`name` 1", "`name` 2", …), the ends mitred so that both faces meet at
        every corner — no gap, no overlap (a ring of basement walls, core walls round a corner).
        geschlossen=True joins the last point to the first. `seite` as in ``wand`` (0: the line is
        the axis; +1: the body lies left of the line; -1: right). Returns the ``Wand`` of every
        segment, for openings and coverings as from ``wand``; ``laenge`` is the segment's length
        on the reference line, the body reaches over it or stops short of it at a mitre."""
        dicke = self.wanddicke(typ)
        versatz = {0: -dicke / 2, 1: 0.0, -1: -dicke}[seite]
        pts = [np.array(q, float) for q in punkte]
        n = len(pts)
        segmente = [(i, (i + 1) % n) for i in range(n if geschlossen else n - 1)]
        richt = [(pts[j] - pts[i]) / np.linalg.norm(pts[j] - pts[i]) for i, j in segmente]
        normale = [np.array((-d[1], d[0])) for d in richt]

        def gehrung(k: int, m: int, o: float) -> float:
            """Along segment k from its corner with segment m: where face line k (offset o) meets face line m."""
            a = np.column_stack((richt[k], -richt[m]))
            if abs(np.linalg.det(a)) < 1e-9:  # straight on: no mitre
                return 0.0
            return float(np.linalg.solve(a, (normale[m] - normale[k]) * o)[0])

        werte = dict(self.wandtypen[typ][3])
        werte.update({k: eigenschaften.pop(k) for k in ("aussen", "tragend", "brand") if k in eigenschaften})
        out = []
        for k, (i, j) in enumerate(segmente):
            a, e = pts[i], pts[j]
            laenge = float(np.linalg.norm(e - a))
            vorher = k - 1 if k > 0 else (len(segmente) - 1 if geschlossen else None)
            nachher = k + 1 if k + 1 < len(segmente) else (0 if geschlossen else None)
            umriss = []
            for o in (versatz, versatz + dicke):
                x0 = gehrung(k, vorher, o) if vorher is not None else 0.0
                x1 = laenge + (gehrung(k, nachher, o) if nachher is not None else 0.0)
                umriss.append(((x0, o), (x1, o)))
            poly = [umriss[0][0], umriss[0][1], umriss[1][1], umriss[1][0]]
            ref = matrix(float(a[0]), float(a[1]), z, math.degrees(math.atan2(richt[k][1], richt[k][0])))
            element = self.element(schluessel, f"{name} {k + 1}", geschoss, ref,
                                   self.platte([(float(u), float(v)) for u, v in poly], hoehe), referenz=typ,
                                   **werte, **eigenschaften)
            ifcopenshell.api.type.assign_type(self.f, related_objects=[element], relating_type=self.wandtyp(typ))
            out.append(Wand(element, ref, tuple(map(float, a)), tuple(map(float, e)), dicke, versatz, z, hoehe,
                            geschoss, laenge))
        return out

    def oeffnung(self, wand: Wand, u: float, unten: float, breite: float, hoehe: float, name: str) -> Loch:
        """Cut an opening (IfcOpeningElement) into `wand`: from `u` along its reference line,
        `breite` wide, from absolute height `unten` up `hoehe`. Returns the ``Loch``."""
        opening = ifcopenshell.api.root.create_entity(self.f, ifc_class="IfcOpeningElement", name=f"Öffnung {name}")
        ifcopenshell.api.geometry.edit_object_placement(
            self.f, product=opening, matrix=wand.ref @ matrix(u, wand.versatz - 0.05, unten - wand.z))
        ifcopenshell.api.geometry.assign_representation(
            self.f, product=opening, representation=self.box(breite, hoehe, wand.dicke + 0.1))
        ifcopenshell.api.feature.add_feature(self.f, feature=opening, element=wand.element)
        loch = Loch(wand, u, u + breite, unten, unten + hoehe)
        loch.opening = opening
        self.loecher.append(loch)
        return loch

    def _seitenrahmen(self, wand: Wand, seite: int, u0: float, u1: float, z: float) -> np.ndarray:
        """Frame on one face of the wall at an opening: origin at the opening's edge on that
        face at height z, local X along the opening, local +Y away from the wall."""
        if seite > 0:
            return wand.ref @ matrix(u0, wand.versatz + wand.dicke, z - wand.z)
        return wand.ref @ matrix(u1, wand.versatz, z - wand.z, 180)

    def wandflaeche(self, wand: Wand, seite: int):
        """(p0, p1) of one face of the wall (+1 left, -1 right of the reference line), ordered so
        that a covering made with ``bekleidung(…, p0, p1, …)`` lies outside on that face."""
        a, b, n = np.array(wand.a, float), np.array(wand.b, float), wand.normale
        if seite > 0:
            off = wand.versatz + wand.dicke
            return tuple(a + n * off), tuple(b + n * off)
        return tuple(b + n * wand.versatz), tuple(a + n * wand.versatz)

    # --- A4 windows, doors, curtain wall ---------------------------------------------------

    def fenster(self, schluessel: str, wand: Wand, u: float, bruestung: float, breite: float, hoehe: float,
                name: str, aussen: int, fluegel: int = 1, tiefe: float = 0.08, typ: str | None = None,
                raffstore: str | None = None, bank_innen: str | None = None, bank_aussen: str | None = None,
                wdvs: float = 0.0, putz: float = 0.015, raum=None, **eigenschaften):
        """Window in `wand`: opening from absolute height `bruestung`, frame (Blendrahmen),
        `fluegel` sashes and glass as geometry, set flush with the wall face on side `aussen`
        (+1/-1). fluegel=0: fixed glazing, the pane sits in the frame without a sash.
        Optional own elements: Raffstore (IfcShadingDevice: box, guide rails,
        slat pack), inner sill, outer sill (reaching over `wdvs` + 4 cm). Returns the window.
        Items of the body: frame, then per sash its frame and pane (fluegel=0: frame, pane)."""
        loch = self.oeffnung(wand, u, bruestung, breite, hoehe, name)
        rahmen, fl = 0.07, 0.06
        items = [self.rahmenprofil(0, 0, breite, hoehe, rahmen, 0.0, tiefe)]
        if fluegel == 0:
            items.append(self.quader(rahmen, tiefe / 2 - 0.012, rahmen, breite - 2 * rahmen, 0.024, hoehe - 2 * rahmen))
        innen_b = (breite - 2 * rahmen) / max(fluegel, 1)
        for i in range(fluegel):
            x = rahmen + i * innen_b
            items.append(self.rahmenprofil(x, rahmen, innen_b, hoehe - 2 * rahmen, fl, 0.01, tiefe - 0.02))
            items.append(self.quader(x + fl, tiefe / 2 - 0.012, rahmen + fl, innen_b - 2 * fl, 0.024,
                                     hoehe - 2 * rahmen - 2 * fl))
        # items are built in the XZ plane with depth along +Y; the window frame sits on the outer face
        m = self._seitenrahmen(wand, aussen, u, u + breite, bruestung) @ matrix(0, -tiefe, 0)
        partition = {0: "SINGLE_PANEL", 1: "SINGLE_PANEL", 2: "DOUBLE_PANEL_VERTICAL", 3: "TRIPLE_PANEL_VERTICAL"}[fluegel]
        window = self.element(schluessel, name, wand.geschoss, m, self._items(items), aussen=True, typ=typ,
                              raum=raum, **eigenschaften)
        window.OverallWidth, window.OverallHeight, window.PartitioningType = breite, hoehe, partition
        ifcopenshell.api.feature.add_filling(self.f, opening=loch.opening, element=window)
        loch.fuellung, loch.aussen = window, aussen
        if raffstore:
            kasten = 0.25
            m_a = self._seitenrahmen(wand, aussen, u, u + breite, bruestung)
            teile = [self.quader(-0.05, 0.0, hoehe, breite + 0.1, 0.15, kasten),          # box above the opening
                     self.quader(0.0, 0.02, 0.0, 0.035, 0.06, hoehe),                     # guide rails
                     self.quader(breite - 0.035, 0.02, 0.0, 0.035, 0.06, hoehe),
                     self.quader(0.035, 0.03, hoehe + 0.02, breite - 0.07, 0.05, kasten - 0.04)]  # slat pack
            self.element(raffstore, f"Raffstore {name}", wand.geschoss, m_a, self._items(teile), aussen=True,
                         raum=raum, **eigenschaften)
            loch.oben = kasten
        if bank_aussen:
            m_a = self._seitenrahmen(wand, aussen, u, u + breite, bruestung)
            tief = wdvs + 0.04
            self.element(bank_aussen, f"Außenfensterbank {name}", wand.geschoss, m_a,
                         self._items([self.quader(-0.02, -0.02, -0.03, breite + 0.04, tief + 0.02, 0.03)]),
                         aussen=True, **eigenschaften)
            loch.unten = 0.03
            self.menge(self._zuletzt, PSET_MENGEN, Length=breite + 0.04)
        if bank_innen:
            m_i = self._seitenrahmen(wand, -aussen, u, u + breite, bruestung)
            tief = wand.dicke - tiefe + putz + 0.03
            self.element(bank_innen, f"Innenfensterbank {name}", wand.geschoss, m_i,
                         self._items([self.quader(-0.03, -(wand.dicke - tiefe), 0.0, breite + 0.06, tief, 0.025)]),
                         raum=raum, **eigenschaften)
            self.menge(self._zuletzt, PSET_MENGEN, Length=breite + 0.06)
        return window


    def tuer(self, schluessel: str, wand: Wand, u: float, ffb: float, breite: float, hoehe: float, name: str,
             aufschlag: int = 1, typ: str | None = None, seitenteil: float = 0.0, aussen: bool = False,
             raum=None, **eigenschaften):
        """Door in `wand`: opening from the wall bottom to `ffb` + `hoehe`, `breite` wide (plus a
        glazed side panel of width `seitenteil`), frame (Zarge, around the wall thickness) and
        leaf as geometry. The leaf sits on the wall face on side `aufschlag` (+1/-1).
        For an opening that already exists (e.g. cut by the shell), use ``tuer_einsetzen``."""
        gesamt = breite + seitenteil
        loch = self.oeffnung(wand, u, wand.z, gesamt, ffb + hoehe - wand.z, name)
        return self.tuer_einsetzen(schluessel, loch, ffb, name, breite=breite, hoehe=hoehe, aufschlag=aufschlag,
                                   typ=typ, seitenteil=seitenteil, aussen=aussen, raum=raum, **eigenschaften)

    def loch(self, name: str) -> Loch:
        """The recorded opening made by ``oeffnung`` (or ``tuer``, ``fenster``) under `name`."""
        return next(lo for lo in self.loecher if lo.opening.Name == f"Öffnung {name}")

    def tuer_einsetzen(self, schluessel: str, loch: Loch, ffb: float, name: str, breite: float | None = None,
                       hoehe: float | None = None, aufschlag: int = 1, typ: str | None = None,
                       seitenteil: float = 0.0, aussen: bool = False, raum=None, **eigenschaften):
        """Door (frame and leaf, as ``tuer``) set into an opening that already exists (`loch`,
        e.g. from ``loch(name)``); no new opening is cut. Width: the opening's width minus
        `seitenteil` unless `breite` is given; height above `ffb`: up to the opening's top unless
        `hoehe` is given. The door fills the opening (IfcRelFillsElement)."""
        wand, u = loch.wand, loch.u0
        breite = loch.u1 - loch.u0 - seitenteil if breite is None else breite
        hoehe = loch.z1 - ffb if hoehe is None else hoehe
        gesamt = breite + seitenteil
        z, d = 0.04, wand.dicke + 0.02
        zarge = [(0, 0), (0, hoehe), (gesamt, hoehe), (gesamt, 0), (gesamt - z, 0), (gesamt - z, hoehe - z),
                 (z, hoehe - z), (z, 0)]
        items = [self.xz_profil(zarge, -0.01, d)]
        blatt_y = d - 0.06 if aufschlag > 0 else 0.0
        items.append(self.quader(z + 0.005, blatt_y, 0.01, breite - z - 0.01, 0.04, hoehe - z - 0.015))
        if seitenteil:
            items.append(self.quader(breite, 0.0, 0.0, z, wand.dicke, hoehe))  # mullion
            items.append(self.quader(breite + z, wand.dicke / 2 - 0.01, 0.0, seitenteil - 2 * z, 0.02, hoehe - z))
        m = wand.ref @ matrix(u, wand.versatz, ffb - wand.z)
        door = self.element(schluessel, name, wand.geschoss, m, self._items(items), aussen=aussen, typ=typ,
                            raum=raum, **eigenschaften)
        door.OverallWidth, door.OverallHeight = gesamt, hoehe
        door.OperationType = "SINGLE_SWING_LEFT"
        self._tuermengen(door, gesamt, hoehe)
        ifcopenshell.api.feature.add_filling(self.f, opening=loch.opening, element=door)
        loch.fuellung = door
        return door

    def _tuermengen(self, door, breite: float, hoehe: float) -> None:
        """ifc5d writes no Qto_DoorBaseQuantities for these doors: take them from the size."""
        self.menge(door, "Qto_DoorBaseQuantities", Width=breite, Height=hoehe, Perimeter=2 * (breite + hoehe),
                   Area=breite * hoehe)

    def pfosten_riegel(self, schluessel: dict, name: str, geschoss: str, a, b, z: float, hoehe: float,
                       felder: int, riegel=(), tuer_feld: int | None = None, tuer_hoehe: float = 2.20,
                       typ: str | None = None, **eigenschaften):
        """Post-and-rail glazing (IfcCurtainWall) along a → b with `felder` fields: posts and rails
        (IfcMember) and glass (IfcPlate) as parts of it; rails at the given heights above z.
        In field `tuer_feld` the bottom glass is replaced by a door (IfcDoor, also a part).
        `schluessel`: {"fassade", "pfosten", "riegel", "glas", "tuer"} → Bauteilschlüssel."""
        laenge = math.hypot(b[0] - a[0], b[1] - a[1])
        ref = matrix(a[0], a[1], z, math.degrees(math.atan2(b[1] - a[1], b[0] - a[0])))
        cw = self.element(schluessel["fassade"], name, geschoss, ref, None, aussen=True, typ=typ, **eigenschaften)
        p, t = 0.06, 0.15  # profile width and depth
        teil = dict(teil_von=cw, aussen=True, **eigenschaften)
        feld = laenge / felder
        for i in range(felder + 1):
            x = min(max(i * feld - p / 2, 0.0), laenge - p)
            self.element(schluessel["pfosten"], f"{name} Pfosten {i + 1}", geschoss, ref @ matrix(x, 0, 0),
                         self._items([self.quader(0, 0, 0, p, t, hoehe)]), **teil)
            self.menge(self._zuletzt, PSET_MENGEN, Length=hoehe)
        hoehen = [0.0, *riegel, hoehe - p]
        for i in range(felder):
            x0 = i * feld + (p if i == 0 else p / 2)
            x1 = (i + 1) * feld - (p if i == felder - 1 else p / 2)
            for k, h in enumerate(hoehen):
                if tuer_feld == i and h == 0.0:
                    continue
                self.element(schluessel["riegel"], f"{name} Riegel {i + 1}.{k + 1}", geschoss,
                             ref @ matrix(x0, 0, h), self._items([self.quader(0, 0, 0, x1 - x0, t, p)]), **teil)
                self.menge(self._zuletzt, PSET_MENGEN, Length=x1 - x0)
            for k, (h0, h1) in enumerate(zip(hoehen, hoehen[1:])):
                unten, oben = h0 + (0 if tuer_feld == i and h0 == 0.0 else p), h1
                if tuer_feld == i and h0 == 0.0 and "tuer" in schluessel:
                    tuer = self.element(schluessel["tuer"], f"{name} Tür", geschoss, ref @ matrix(x0, 0, 0),
                                        self._items([self.quader(0.0, t / 2 - 0.03, 0.0, x1 - x0, 0.06, tuer_hoehe),
                                                     self.quader(0.08, t / 2 - 0.01, 0.15, x1 - x0 - 0.16, 0.02,
                                                                 tuer_hoehe - 0.25)]),
                                        **teil)
                    tuer.OverallWidth, tuer.OverallHeight = x1 - x0, tuer_hoehe
                    self._tuermengen(tuer, x1 - x0, tuer_hoehe)
                    unten = tuer_hoehe
                    if unten >= oben:
                        continue
                self.element(schluessel["glas"], f"{name} Glas {i + 1}.{k + 1}", geschoss,
                                    ref @ matrix(x0, 0, unten),
                                    self._items([self.quader(0, t / 2 - 0.015, 0, x1 - x0, 0.03, oben - unten)]), **teil)
        self.menge(cw, "Qto_CurtainWallQuantities", Length=laenge, Height=hoehe, Width=t,
                   GrossSideArea=laenge * hoehe, NetSideArea=laenge * hoehe)
        return cw

    def fassadenelement(self, schluessel: dict, name: str, geschoss: str, a, b, z: float, felder,
                        tiefe: float = 0.10, profil: float = 0.05, typ: str | None = None, raum=None,
                        **eigenschaften):
        """One element of a curtain wall (Elementfassade), e.g. 2,70 m wide and a storey high, as an
        IfcCurtainWall with its parts: the frame (two posts and the rails, IfcMember MULLION / TRANSOM
        by the catalogue) and one filling per field. The element runs along a → b (x, y) from z; its
        body lies to the LEFT of that direction, `tiefe` deep (pass the line so that left is outside).
        felder: [(art, height), …] from the bottom, each height including the rail below the field;
        art "glas" (fixed glazing, IfcPlate), "paneel" (closed panel, IfcPlate), "fluegel"
        (opening sash with its pane, IfcWindow), "tuer" (door leaf, IfcDoor; a door in the bottom
        field stands on the floor, without a rail below it), or a tuple of these: the field is split
        into equal columns with a post between them (e.g. ("glas", "fluegel")). The element's height
        is the sum of the fields.
        schluessel: {"element", "pfosten", "riegel", "glas", "paneel", "fluegel", "tuer"} → Bauteilschlüssel
        (only those the fields use). Quantities: element Qto_CurtainWallQuantities (width × height),
        members LVS_Mengen.Length, plates Qto_PlateBaseQuantities, sash Qto_WindowBaseQuantities,
        door Qto_DoorBaseQuantities. Returns the IfcCurtainWall."""
        breite = math.hypot(b[0] - a[0], b[1] - a[1])
        hoehe = sum(h for _, h in felder)
        ref = matrix(a[0], a[1], z, math.degrees(math.atan2(b[1] - a[1], b[0] - a[0])))
        cw = self.element(schluessel["element"], name, geschoss, ref, None, aussen=True, typ=typ, raum=raum,
                          **eigenschaften)
        p, t = profil, tiefe
        teil = dict(teil_von=cw, aussen=True, **eigenschaften)

        def stab(key, bez, x, zz, laenge, senkrecht):
            dx, dz = (p, laenge) if senkrecht else (laenge, p)
            self.element(schluessel[key], f"{name} {bez}", geschoss, ref @ matrix(x, 0, zz),
                         self._items([self.quader(0, 0, 0, dx, t, dz)]), **teil)
            self.menge(self._zuletzt, PSET_MENGEN, Length=laenge)

        stab("pfosten", "Pfosten 1", 0.0, 0.0, hoehe, True)  # posts at both edges, full height
        stab("pfosten", "Pfosten 2", breite - p, 0.0, hoehe, True)
        innen = breite - 2 * p
        unten = 0.0
        for k, (art, h) in enumerate(felder):
            arten = art if isinstance(art, tuple) else (art,)
            n = len(arten)
            w = (innen - (n - 1) * p) / n
            oben = unten + h
            for j, a_j in enumerate(arten):
                x = p + j * (w + p)
                nr = f"{k + 1}" if n == 1 else f"{k + 1}.{j + 1}"
                boden = a_j == "tuer" and k == 0  # a door at the bottom stands on the floor
                if j:  # post between two columns of the field
                    stab("pfosten", f"Pfosten {nr}", x - p, unten, h - (p if k == len(felder) - 1 else 0.0), True)
                if not boden:  # rail below this column of the field
                    stab("riegel", f"Riegel {nr}", x, unten, w, False)
                z0 = unten + (0.0 if boden else p)
                fh = oben - (p if k == len(felder) - 1 else 0.0) - z0  # up to the next rail, or the top rail
                m = ref @ matrix(x, 0, z0)
                if a_j in ("glas", "paneel"):
                    d = 0.03 if a_j == "glas" else 0.06
                    self.element(schluessel[a_j], f"{name} {'Glas' if a_j == 'glas' else 'Paneel'} {nr}", geschoss, m,
                                 self._items([self.quader(0, (t - d) / 2, 0, w, d, fh)]), **teil)
                    self.menge(self._zuletzt, "Qto_PlateBaseQuantities", Width=d, GrossArea=w * fh, NetArea=w * fh,
                               Perimeter=2 * (w + fh))
                elif a_j == "fluegel":
                    fl = 0.06
                    items = [self.rahmenprofil(0, 0, w, fh, fl, 0.01, t - 0.02),
                             self.quader(fl, t / 2 - 0.012, fl, w - 2 * fl, 0.024, fh - 2 * fl)]
                    fenster = self.element(schluessel["fluegel"], f"{name} Flügel {nr}", geschoss, m,
                                           self._items(items), **teil)
                    fenster.OverallWidth, fenster.OverallHeight, fenster.PartitioningType = w, fh, "SINGLE_PANEL"
                    self.menge(fenster, "Qto_WindowBaseQuantities", Width=w, Height=fh, Area=w * fh,
                               Perimeter=2 * (w + fh))
                elif a_j == "tuer":
                    items = [self.quader(0.0, t / 2 - 0.03, 0.0, w, 0.06, fh),
                             self.quader(0.08, t / 2 - 0.01, 0.15, w - 0.16, 0.02, max(fh - 0.25, 0.1))]
                    tuer = self.element(schluessel["tuer"], f"{name} Tür {nr}", geschoss, m, self._items(items), **teil)
                    tuer.OverallWidth, tuer.OverallHeight = w, fh
                    self._tuermengen(tuer, w, fh)
                else:
                    raise ValueError(f"fassadenelement: unknown field {a_j!r}")
            unten = oben
        stab("riegel", f"Riegel {len(felder) + 1}", p, hoehe - p, innen, False)
        self.menge(cw, "Qto_CurtainWallQuantities", Length=breite, Height=hoehe, Width=t,
                   GrossSideArea=breite * hoehe, NetSideArea=breite * hoehe)
        return cw

    # --- A2 coverings ---------------------------------------------------------------

    def _loecher_an(self, p0, p1, abstand: float, aussenschicht: bool) -> list[tuple]:
        """Openings of recorded walls on the line p0 → p1, as (u0, u1, z0, z1) along that line.
        A wall counts when it is parallel and its axis lies within half its thickness
        plus `abstand` of the line."""
        p0, p1 = np.array(p0, float), np.array(p1, float)
        d = (p1 - p0) / np.linalg.norm(p1 - p0)
        out = []
        for loch in self.loecher:
            w = loch.wand
            if abs(d[0] * w.richtung[1] - d[1] * w.richtung[0]) > 1e-6:
                continue
            mitte = np.array(w.a, float) + w.normale * (w.versatz + w.dicke / 2)
            r = mitte - p0
            if abs(d[0] * r[1] - d[1] * r[0]) > w.dicke / 2 + abstand + 0.01:
                continue
            e0 = np.array(w.a, float) + w.richtung * loch.u0
            e1 = np.array(w.a, float) + w.richtung * loch.u1
            u0, u1 = sorted((float(np.dot(e0 - p0, d)), float(np.dot(e1 - p0, d))))
            z0, z1 = loch.z0, loch.z1
            if aussenschicht:
                z0, z1 = z0 - loch.unten, z1 + loch.oben
            out.append((u0, u1, z0, z1, loch))
        return out

    @staticmethod
    def _stuecke(laenge: float, hoehe: float, loecher) -> list[tuple]:
        """Split a face (0..laenge × 0..hoehe) around rectangular holes into rectangles
        (u0, u1, z0, z1) — vertical strips at the hole edges, each cut by the holes over it."""
        loecher = [(max(u0, 0.0), min(u1, laenge), max(z0, 0.0), min(z1, hoehe)) for u0, u1, z0, z1 in loecher]
        loecher = [h for h in loecher if h[1] - h[0] > 1e-4 and h[3] - h[2] > 1e-4]
        grenzen = sorted({0.0, laenge, *(h[0] for h in loecher), *(h[1] for h in loecher)})
        out = []
        for ua, ub in zip(grenzen, grenzen[1:]):
            if ub - ua < 1e-4:
                continue
            frei = [(0.0, hoehe)]
            for u0, u1, z0, z1 in loecher:
                if u0 <= ua + 1e-6 and u1 >= ub - 1e-6:
                    frei = [s for a, b in frei for s in ((a, min(b, z0)), (max(a, z1), b)) if s[1] - s[0] > 1e-4]
            out += [(ua, ub, a, b) for a, b in frei]
        return out

    def bekleidung(self, schluessel: str, name: str, geschoss: str, p0, p1, z: float, hoehe: float,
                   dicke: float, abstand: float = 0.0, aussenschicht: bool = False, loecher=None, **eigenschaften):
        """A vertical layer on the line p0 → p1 (x, y), lying to the LEFT of that direction,
        from z up `hoehe`, `dicke` thick: plaster, paint, tiles, WDVS, vertical sealing.
        Openings of walls on that line are cut out (`abstand`: how far the line lies in
        front of the wall face, e.g. the plaster under the paint). `aussenschicht` keeps the
        Raffstore box and the outer sill free too. Extra `loecher` (u0, u1, z0, z1) can be
        given in absolute heights. NetArea = the area left, GrossArea = laenge × hoehe."""
        laenge = math.hypot(p1[0] - p0[0], p1[1] - p0[1])
        auto = [(u0, u1, z0 - z, z1 - z) for u0, u1, z0, z1, _ in self._loecher_an(p0, p1, abstand, aussenschicht)]
        extra = [(u0, u1, z0 - z, z1 - z) for u0, u1, z0, z1 in (loecher or ())]
        stuecke = self._stuecke(laenge, hoehe, auto + extra)
        if not stuecke:
            return None
        m = matrix(p0[0], p0[1], z, math.degrees(math.atan2(p1[1] - p0[1], p1[0] - p0[0])))
        items = [self.quader(u0, 0.0, z0, u1 - u0, dicke, z1 - z0) for u0, u1, z0, z1 in stuecke]
        element = self.element(schluessel, name, geschoss, m, self._items(items), **eigenschaften)
        netto = sum((u1 - u0) * (z1 - z0) for u0, u1, z0, z1 in stuecke)
        self.menge(element, "Qto_CoveringBaseQuantities", NetArea=netto, GrossArea=laenge * hoehe)
        return element

    def wdvs(self, schluessel: str, name: str, geschoss: str, p0, p1, z: float, hoehe: float, dicke: float = 0.16,
             laibung: str | None = None, sockel: tuple | None = None, **eigenschaften):
        """WDVS (insulation + render) on the outside line p0 → p1 (the structure's outer face,
        ordered as ``wandflaeche`` gives it). Openings, Raffstore boxes and outer sills stay
        free. `laibung`: key for the reveals (one element per opening, left, right and — without
        Raffstore — top, 3 cm insulation; length in LVS_Mengen). `sockel`: (key, height) — the
        bottom band becomes an own element (plinth). Returns the main element."""
        if sockel:
            s_key, s_h = sockel
            self.bekleidung(s_key, f"{name} Sockel", geschoss, p0, p1, z, s_h, dicke, aussenschicht=True,
                            aussen=True, **eigenschaften)
            self.menge(self._zuletzt, PSET_MENGEN, Length=math.hypot(p1[0] - p0[0], p1[1] - p0[1]))
            z, hoehe = z + s_h, hoehe - s_h
        haupt = self.bekleidung(schluessel, name, geschoss, p0, p1, z, hoehe, dicke, aussenschicht=True,
                                aussen=True, **eigenschaften)
        if laibung:
            for u0, u1, z0, z1, loch in self._loecher_an(p0, p1, 0.0, False):
                if loch.fuellung is None or not loch.fuellung.is_a("IfcWindow") or z1 < z or z0 > z + hoehe:
                    continue
                if u1 <= 0.0 or u0 >= math.hypot(p1[0] - p0[0], p1[1] - p0[1]):  # an opening beyond this field
                    continue
                if loch.opening.id() in self._mit_laibung:  # a window reaching over two fields: reveals once
                    continue
                self._mit_laibung.add(loch.opening.id())
                w, hh, s = u1 - u0, z1 - z0, 0.03
                m = self._seitenrahmen(loch.wand, loch.aussen, loch.u0, loch.u1, z0)
                teile = [self.quader(0, 0, 0, s, dicke, hh), self.quader(w - s, 0, 0, s, dicke, hh)]
                laenge = 2 * hh
                if not loch.oben:
                    teile.append(self.quader(s, 0, hh - s, w - 2 * s, dicke, s))
                    laenge += w
                self.element(laibung, f"Laibung {loch.fuellung.Name}", geschoss, m, self._items(teile), aussen=True,
                             **eigenschaften)
                self.menge(self._zuletzt, PSET_MENGEN, Length=laenge)
        return haupt

    def raumseiten(self, schluessel: str, name: str, raum, unten: float, hoehe: float, dicke: float = 0.002,
                   seiten: str = "SONW", einzug=0.0, **eigenschaften) -> list:
        """One covering per side of a room (paint, wall tiles), on the inside of its rectangle,
        from `unten` above the room's floor (FFB) up `hoehe`. `einzug`: distance of the layer
        from the room rectangle (e.g. plaster thickness), a number or {side: number}.
        Openings in the walls on each side are cut out. Sides: S (y0), O (x1), N (y1), W (x0)."""
        r = self._raeume[raum.id()]
        out = []
        for seite in seiten:
            e = einzug.get(seite, 0.0) if isinstance(einzug, dict) else einzug
            ex = lambda s: einzug.get(s, 0.0) if isinstance(einzug, dict) else einzug  # noqa: E731
            x0, x1, y0, y1 = r.x0 + ex("W"), r.x1 - ex("O"), r.y0 + ex("S"), r.y1 - ex("N")
            p0, p1 = {"S": ((x0, y0), (x1, y0)), "O": ((x1, y0), (x1, y1)),
                      "N": ((x1, y1), (x0, y1)), "W": ((x0, y1), (x0, y0))}[seite]
            el = self.bekleidung(schluessel, f"{name} {seite}", r.geschoss, p0, p1, r.z + unten, hoehe, dicke,
                                 abstand=e, raum=raum, Seite_Raum=seite, **eigenschaften)
            if el is not None:
                out.append(el)
        return out

    def sockelleisten(self, schluessel: str, name: str, raum, hoehe: float = 0.06, dicke: float = 0.015,
                      einzug=0.0, seiten: str = "SONW", **eigenschaften):
        """Skirting around a room as ONE element, interrupted at door openings; its length goes
        into LVS_Mengen.Length."""
        r = self._raeume[raum.id()]
        ex = lambda s: einzug.get(s, 0.0) if isinstance(einzug, dict) else einzug  # noqa: E731
        x0, x1, y0, y1 = r.x0 + ex("W"), r.x1 - ex("O"), r.y0 + ex("S"), r.y1 - ex("N")
        items, laenge = [], 0.0
        for seite in seiten:
            p0, p1 = {"S": ((x0, y0), (x1, y0)), "O": ((x1, y0), (x1, y1)),
                      "N": ((x1, y1), (x0, y1)), "W": ((x0, y1), (x0, y0))}[seite]
            lang = math.hypot(p1[0] - p0[0], p1[1] - p0[1])
            tueren = [(u0, u1, 0.0, hoehe) for u0, u1, z0, z1, _ in self._loecher_an(p0, p1, ex(seite), False)
                      if z0 <= r.z + 0.01]
            m = matrix(p0[0], p0[1], r.z, math.degrees(math.atan2(p1[1] - p0[1], p1[0] - p0[0])))
            for u0, u1, a, b in self._stuecke(lang, hoehe, tueren):
                pts = [(m @ np.array([u, y, 0, 1]))[:2] for u, y in ((u0, 0), (u1, 0), (u1, dicke), (u0, dicke))]
                items.append(self.sb.extrude(self.sb.polyline([tuple(map(float, p)) for p in pts], closed=True),
                                             hoehe, position=(0.0, 0.0, 0.0)))
                laenge += u1 - u0
        el = self.element(schluessel, name, r.geschoss, matrix(0, 0, r.z), self._items(items), raum=raum,
                          **eigenschaften)
        self.menge(el, PSET_MENGEN, Length=laenge)
        return el

    def schicht(self, schluessel: str, name: str, geschoss: str, umriss, z: float, dicke: float, loecher=(),
                **eigenschaften):
        """A horizontal layer: polygon `umriss` (absolute x, y; holes as polygons in `loecher`)
        from z up `dicke` — screed, floor covering, sealing, roof build-up, suspended ceiling,
        acoustic panel, landing covering. NetArea = polygon minus holes (exact)."""
        x, y = umriss[0]
        lokal = [(px - x, py - y) for px, py in umriss]
        l_loecher = [[(px - x, py - y) for px, py in h] for h in loecher]
        el = self.element(schluessel, name, geschoss, matrix(x, y, z), self._poly_platte(lokal, dicke, l_loecher),
                          **eigenschaften)
        netto = _flaeche(umriss) - sum(_flaeche(h) for h in loecher)
        if self.bauteile[schluessel][0] == "IfcCovering":
            self.menge(el, "Qto_CoveringBaseQuantities", NetArea=netto, GrossArea=_flaeche(umriss))
        return el

    def raum_schicht(self, schluessel: str, name: str, raum, unten: float, dicke: float, einzug: float = 0.0,
                     loecher=(), **eigenschaften):
        """``schicht`` over a room's rectangle (inset by `einzug`), from `unten` above its FFB:
        screed (unten = -0.15 + …), floor covering, suspended ceiling."""
        r = self._raeume[raum.id()]
        e = einzug
        umriss = [(r.x0 + e, r.y0 + e), (r.x1 - e, r.y0 + e), (r.x1 - e, r.y1 - e), (r.x0 + e, r.y1 - e)]
        return self.schicht(schluessel, name, r.geschoss, umriss, r.z + unten, dicke, loecher=loecher, raum=raum,
                            **eigenschaften)

    def aufbau(self, schichten, name: str, geschoss: str, umriss, z: float, loecher=(), **eigenschaften) -> list:
        """A build-up in layers on a slab: one ``schicht`` per layer over the same outline, stacked
        from z upwards. schichten: [(Bauteilschlüssel, layer name, thickness), …] from the bottom,
        e.g. a green roof (sealing, root barrier, insulation, drainage, substrate, planting) or a
        paving strip (as a ring: the outline with the green area as a hole in `loecher`). Each
        element is named "`name` `layer name`" and carries LVS_Bauteil.Schicht (1 = bottom).
        Returns the elements, bottom first; the top lies at z + the sum of the thicknesses."""
        out = []
        for k, (schluessel, bezeichnung, dicke) in enumerate(schichten):
            out.append(self.schicht(schluessel, f"{name} {bezeichnung}", geschoss, umriss, z, dicke, loecher=loecher,
                                    Schicht=k + 1, **eigenschaften))
            z += dicke
        return out

    def segel(self, schluessel: str, name: str, geschoss: str, x0: float, x1: float, y0: float, y1: float,
              z_uk: float, dicke: float = 0.04, raum=None, **eigenschaften):
        """An acoustic panel (free-hanging, `dicke` thick, underside at z_uk) with four hangers."""
        items = [self.quader(0, 0, 0, x1 - x0, y1 - y0, dicke)]
        for hx, hy in ((0.2, 0.2), (x1 - x0 - 0.2, 0.2), (0.2, y1 - y0 - 0.2), (x1 - x0 - 0.2, y1 - y0 - 0.2)):
            items.append(self.quader(hx - 0.005, hy - 0.005, dicke, 0.01, 0.01, 0.30))
        el = self.element(schluessel, name, geschoss, matrix(x0, y0, z_uk), self._items(items), typ="AKS", raum=raum,
                          **eigenschaften)
        self.menge(el, "Qto_CoveringBaseQuantities", NetArea=(x1 - x0) * (y1 - y0), GrossArea=(x1 - x0) * (y1 - y0))
        return el

    # --- A3 stairs --------------------------------------------------------------------

    def treppe(self, schluessel: dict, name: str, geschoss: str, laeufe, podeste, belag_dicke: float = 0.03,
               typ: str | None = None, **eigenschaften):
        """A stair (IfcStair) with flights (IfcStairFlight, stepped: real risers and treads, a
        waist below) and landings (IfcSlab LANDING) as its parts, plus the covering of each
        flight (treads and risers) and landing as own elements.

        laeufe:  [(x, y, z, winkel, breite, steigungen, h, g)] — start of the first riser at
                 (x, y) on the finished level z, running along `winkel` (degrees), `breite`
                 wide to the LEFT of that direction; h = riser, g = tread.
        podeste: [(polygon, z)] — landing outline and finished level.
        schluessel: {"treppe", "lauf", "podest", "belag", "podestbelag"} → Bauteilschlüssel
                 ("belag" and "podestbelag" may be left out: then no coverings are made).
        The raw structure lies `belag_dicke` below the finished surfaces."""
        st = self.element(schluessel["treppe"], name, geschoss, matrix(0, 0, self.storeys[geschoss].Elevation), None,
                          typ=typ, **eigenschaften)
        b = belag_dicke
        for i, (x, y, z, winkel, breite, n, h, g) in enumerate(laeufe):
            m = matrix(x, y, z - b, winkel)
            lauf = self.element(schluessel["lauf"], f"{name} Lauf {i + 1}", geschoss, m,
                                self._items([self.xz_profil(_lauf_profil(n, h, g, 0.18, 0.15 - b), 0.0, breite)]),
                                teil_von=st, **eigenschaften)
            lauf.NumberOfRisers, lauf.NumberOfTreads, lauf.RiserHeight, lauf.TreadLength = n, n - 1, h, g
            if "belag" not in schluessel:  # structure only: the covering is another trade's element
                continue
            belag = []
            for k in range(n):
                belag.append(self.quader(k * g - 0.02, 0.0, k * h, 0.02, breite, h - b))           # riser
                if k < n - 1:
                    belag.append(self.quader(k * g, 0.0, (k + 1) * h - b, g, breite, b))           # tread
            self.element(schluessel["belag"], f"{name} Belag Lauf {i + 1}", geschoss, matrix(x, y, z, winkel),
                         self._items(belag), **eigenschaften)
            self.menge(self._zuletzt, PSET_MENGEN, Length=breite * (n - 1))
        for i, (umriss, z) in enumerate(podeste):
            x0, y0 = umriss[0]
            lokal = [(px - x0, py - y0) for px, py in umriss]
            self.element(schluessel["podest"], f"{name} Podest {i + 1}", geschoss, matrix(x0, y0, z - b - 0.20),
                         self._poly_platte(lokal, 0.20), teil_von=st, **eigenschaften)
            if "podestbelag" in schluessel:
                self.schicht(schluessel["podestbelag"], f"{name} Belag Podest {i + 1}", geschoss, umriss, z - b, b,
                             **eigenschaften)
        return st

    def gelaender(self, schluessel: str, name: str, geschoss: str, punkte, hoehe: float = 1.0,
                  art: str = "GUARDRAIL", pfosten: float = 1.2, **eigenschaften):
        """Railing (IfcRailing) along the 3D polyline `punkte` (absolute, on the walking line):
        top rail at `hoehe`, posts about every `pfosten` m and a middle rail; for a handrail
        (art="HANDRAIL") only the rail on wall brackets. Length → Qto_RailingBaseQuantities."""
        p = [np.array(q, float) for q in punkte]
        o = p[0]
        items, laenge = [], 0.0
        for q0, q1 in zip(p, p[1:]):
            laenge += float(np.linalg.norm(q1 - q0))
            for dz, r in ((hoehe, 0.021),) + (((hoehe / 2, 0.012),) if art == "GUARDRAIL" else ()):
                items.append(self.rohr(q0 - o + (0, 0, dz), q1 - o + (0, 0, dz), r))
            seg = float(np.linalg.norm((q1 - q0)[:2]))
            k = max(1, round(seg / pfosten))
            for j in range(k + (1 if q1 is p[-1] else 0)):
                s = q0 + (q1 - q0) * j / k - o
                lang = hoehe if art == "GUARDRAIL" else 0.08
                unten = 0.0 if art == "GUARDRAIL" else hoehe - 0.08
                items.append(self.quader(s[0] - 0.02, s[1] - 0.02, s[2] + unten, 0.04, 0.04, lang))
        el = self.element(schluessel, name, geschoss, matrix(*o), self._items(items), **eigenschaften)
        el.PredefinedType = art
        self.menge(el, "Qto_RailingBaseQuantities", Length=laenge)
        return el

    # --- A5 structure ----------------------------------------------------------------

    def stuetze(self, schluessel: str, name: str, geschoss: str, x: float, y: float, z: float, hoehe: float,
                b: float = 0.30, t: float = 0.30, **eigenschaften):
        """Column centred on (x, y), b along x, t along y, from z up `hoehe`."""
        eigenschaften.setdefault("tragend", True)
        return self.element(schluessel, name, geschoss, matrix(x - b / 2, y - t / 2, z), self.box(b, hoehe, t),
                            **eigenschaften)

    def fertigteilstuetze(self, schluessel: str, name: str, geschoss: str, x: float, y: float, z: float,
                          hoehe: float, b: float = 0.40, t: float = 0.40, konsolen=(), **eigenschaften):
        """Precast column (one element) centred on (x, y), b along x, t along y, from z up `hoehe`,
        with optional corbels for the beams: konsolen = [(side "S"/"N"/"W"/"O", z of the seat
        (absolute), projection, depth)], each as wide as the column. LVS_Bauteil.Herstellung =
        "Fertigteil"."""
        eigenschaften.setdefault("tragend", True)
        eigenschaften.setdefault("Herstellung", "Fertigteil")
        items = [self.quader(0, 0, 0, b, t, hoehe)]
        for seite, z_auflager, kragt, tief in konsolen:
            dz = z_auflager - tief - z
            items.append({"S": lambda: self.quader(0, -kragt, dz, b, kragt, tief),
                          "N": lambda: self.quader(0, t, dz, b, kragt, tief),
                          "W": lambda: self.quader(-kragt, 0, dz, kragt, t, tief),
                          "O": lambda: self.quader(b, 0, dz, kragt, t, tief)}[seite]())
        return self.element(schluessel, name, geschoss, matrix(x - b / 2, y - t / 2, z), self._items(items),
                            **eigenschaften)

    def unterzug(self, schluessel: str, name: str, geschoss: str, a, b, z_ok: float, breite: float, hoehe: float,
                 ende=(0.0, 0.0), **eigenschaften):
        """Precast beam (IfcBeam, one element) centred on the line a → b (x, y), top at z_ok, `hoehe`
        deep and `breite` wide; ende = (shorter at a, shorter at b), e.g. to stop at the column faces.
        LVS_Bauteil.Herstellung = "Fertigteil"; length in LVS_Mengen.Length."""
        eigenschaften.setdefault("tragend", True)
        eigenschaften.setdefault("Herstellung", "Fertigteil")
        laenge = math.hypot(b[0] - a[0], b[1] - a[1]) - ende[0] - ende[1]
        m = matrix(a[0], a[1], z_ok - hoehe, math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))) @ \
            matrix(ende[0], -breite / 2, 0)
        el = self.element(schluessel, name, geschoss, m, self.box(laenge, hoehe, breite), **eigenschaften)
        self.menge(el, PSET_MENGEN, Length=laenge)
        return el

    def deckenplatte(self, schluessel: str, name: str, geschoss: str, x0: float, x1: float, y0: float, y1: float,
                     z_ok: float, dicke: float, fuge: float = 0.01, **eigenschaften):
        """Precast slab panel (IfcSlab, one element) on the rectangle x0..x1 × y0..y1, top at z_ok,
        `dicke` thick, each edge set back by half the joint `fuge`. Floor and roof panels alike (the
        catalogue entry gives the predefined type). LVS_Bauteil.Herstellung = "Fertigteil"."""
        eigenschaften.setdefault("tragend", True)
        eigenschaften.setdefault("Herstellung", "Fertigteil")
        h = fuge / 2
        umriss = [(x0 + h, y0 + h), (x1 - h, y0 + h), (x1 - h, y1 - h), (x0 + h, y1 - h)]
        return self.decke(schluessel, name, geschoss, umriss, z_ok, dicke, **eigenschaften)

    def fundament(self, schluessel: str, name: str, geschoss: str, x0: float, y0: float, x1: float, y1: float,
                  z_uk: float, hoehe: float, **eigenschaften):
        """Pad or strip foundation (class and type from the catalogue) as a box."""
        eigenschaften.setdefault("tragend", True)
        return self.element(schluessel, name, geschoss, matrix(x0, y0, z_uk),
                            self.platte([(0, 0), (x1 - x0, 0), (x1 - x0, y1 - y0), (0, y1 - y0)], hoehe),
                            **eigenschaften)

    def decke(self, schluessel: str, name: str, geschoss: str, umriss, z_ok: float, dicke: float,
              aussparungen=(), **eigenschaften):
        """Slab: polygon `umriss` (absolute), top at z_ok, `dicke` thick. Every polygon in
        `aussparungen` (stair hole, lift shaft, shafts) becomes an IfcOpeningElement."""
        eigenschaften.setdefault("tragend", True)
        x, y = umriss[0]
        slab = self.element(schluessel, name, geschoss, matrix(x, y, z_ok - dicke),
                            self.platte([(px - x, py - y) for px, py in umriss], dicke), **eigenschaften)
        for i, poly in enumerate(aussparungen):
            opening = ifcopenshell.api.root.create_entity(self.f, ifc_class="IfcOpeningElement",
                                                          name=f"Aussparung {name} {i + 1}")
            ifcopenshell.api.geometry.edit_object_placement(self.f, product=opening,
                                                            matrix=matrix(x, y, z_ok - dicke - 0.05))
            ifcopenshell.api.geometry.assign_representation(
                self.f, product=opening, representation=self.platte([(px - x, py - y) for px, py in poly], dicke + 0.1))
            ifcopenshell.api.feature.add_feature(self.f, feature=opening, element=slab)
        return slab

    def attika(self, schluessel: str, name: str, geschoss: str, a, b, z: float, hoehe: float, typ: str = "ATT20",
               abdeckung: str | None = None, seite: int = 0, **eigenschaften):
        """Parapet (a wall of type `typ`, e.g. PARAPET) with an optional cover (own element,
        5 cm over both faces, length in LVS_Mengen)."""
        w = self.wand(schluessel, name, geschoss, a, b, z, hoehe, typ, seite=seite, aussen=True, **eigenschaften)
        if abdeckung:
            d = w.dicke + 0.10
            self.element(abdeckung, f"{name} Abdeckung", geschoss, w.ref @ matrix(0, w.versatz - 0.05, hoehe),
                         self.box(w.laenge, 0.03, d), aussen=True, **eigenschaften)
            self.menge(self._zuletzt, PSET_MENGEN, Length=w.laenge)
        return w

    def aushub(self, schluessel: str, name: str, geschoss: str, x0: float, y0: float, x1: float, y1: float,
               z_unten: float, z_oben: float, boeschung: float = 0.0, **eigenschaften):
        """Excavation pit as ONE body: the rectangle at z_unten, widened by `boeschung` m per
        m of depth up to z_oben (0 = vertical sides)."""
        t = (z_oben - z_unten) * boeschung
        v = [(x0, y0, z_unten), (x1, y0, z_unten), (x1, y1, z_unten), (x0, y1, z_unten),
             (x0 - t, y0 - t, z_oben), (x1 + t, y0 - t, z_oben), (x1 + t, y1 + t, z_oben), (x0 - t, y1 + t, z_oben)]
        faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        el = self.element(schluessel, name, geschoss, matrix(0, 0, 0), self.netz(v, faces), **eigenschaften)
        a, b, h = x1 - x0, y1 - y0, z_oben - z_unten  # prismatoid: h/6 · (bottom + top + 4 · middle)
        volumen = h / 6 * (a * b + (a + 2 * t) * (b + 2 * t) + 4 * (a + t) * (b + t))
        self.menge(el, "Qto_BuildingElementProxyQuantities", NetVolume=volumen)
        return el

    # --- A6 building services --------------------------------------------------------

    def leitung(self, schluessel: str, name: str, geschoss: str, p0, p1, profil: tuple, system: str | None = None,
                **eigenschaften):
        """A straight run from p0 to p1 (3D, absolute; centre line): profil ("rund", d),
        ("rechteck", b, h) or ("rinne", b, h) — an open cable tray. Assigned to `system`."""
        p0, p1 = np.array(p0, float), np.array(p1, float)
        laenge = float(np.linalg.norm(p1 - p0))
        richtung = (p1 - p0) / laenge
        quer = np.cross((0.0, 0.0, 1.0), richtung)
        quer = quer if np.linalg.norm(quer) > 1e-6 else np.array((1.0, 0.0, 0.0))
        m = _rahmen(*p0, dx=quer, dz=richtung)  # local Z along the run, local Y up (for horizontal runs)
        if profil[0] == "rund":
            items = [self.sb.extrude(self.f.createIfcCircleProfileDef("AREA", None, None, profil[1] / 2), laenge)]
        elif profil[0] == "rechteck":
            b, h = profil[1:]
            items = [self.sb.extrude(self.sb.rectangle(size=(float(b), float(h)), position=(-b / 2, -h / 2)), laenge)]
        else:
            b, h, s = profil[1], profil[2], 0.002
            u = [(-b / 2, -h / 2), (b / 2, -h / 2), (b / 2, h / 2), (b / 2 - s, h / 2), (b / 2 - s, -h / 2 + s),
                 (-b / 2 + s, -h / 2 + s), (-b / 2 + s, h / 2), (-b / 2, h / 2)]
            items = [self.sb.extrude(self.sb.profile(self.sb.polyline(u, closed=True)), laenge)]
        el = self.element(schluessel, name, geschoss, m, self._items(items), **eigenschaften)
        if system:
            self.system(system, el)
        return el

    def geraet(self, schluessel: str, name: str, geschoss: str, x: float, y: float, z: float, form: str,
               winkel: float = 0.0, groesse: tuple | None = None, system: str | None = None, **eigenschaften):
        """A simple services terminal: form in ``GERAETE`` (heizkoerper, wc, waschtisch, urinal,
        leuchte, luftauslass). (x, y, z) is the left back bottom corner; local X along the wall
        (`winkel`), local Y away from the wall. Assigned to `system`."""
        dx, dy, dz = groesse or GERAETE[form]
        if form == "heizkoerper":  # two panels with a gap, on two brackets
            items = [self.quader(0, 0.04, 0, dx, 0.022, dz), self.quader(0, 0.075, 0, dx, 0.022, dz),
                     self.quader(0.1, 0, 0.1, 0.03, 0.04, 0.05), self.quader(dx - 0.13, 0, 0.1, 0.03, 0.04, 0.05)]
        elif form == "wc":  # concealed cistern panel and bowl
            items = [self.quader(0, 0, 0, dx, 0.12, 0.80 + dz), self.quader(0.02, 0.12, dz - 0.18, dx - 0.04, dy - 0.12, 0.18)]
        elif form == "waschtisch":
            items = [self.quader(0, 0, 0, dx, dy, dz), self.quader(dx / 2 - 0.02, 0.03, dz, 0.04, 0.04, 0.15)]
        elif form == "urinal":
            items = [self.quader(0, 0, 0, dx, dy * 0.5, dz), self.quader(0.04, dy * 0.5, 0.05, dx - 0.08, dy * 0.5, dz - 0.15)]
        elif form == "luftauslass":
            items = [self.quader(0, 0, 0, dx, dy, dz)] + [self.quader(0.05 + i * 0.1, 0.05, -0.005, 0.02, dy - 0.1, 0.005)
                                                          for i in range(int((dx - 0.1) / 0.1))]
        else:
            items = [self.quader(0, 0, 0, dx, dy, dz)]
        el = self.element(schluessel, name, geschoss, matrix(x, y, z, winkel), self._items(items), **eigenschaften)
        if form == "heizkoerper":  # ifc5d writes no quantities for terminals
            self.menge(el, "Qto_SpaceHeaterBaseQuantities", Length=dx)
        elif form == "luftauslass":
            self.menge(el, "Qto_AirTerminalBaseQuantities", Perimeter=2 * (dx + dy), TotalSurfaceArea=dx * dy)
        if system:
            self.system(system, el)
        return el

    def aufzug(self, schluessel: str, name: str, geschoss: str, x0: float, y0: float, x1: float, y1: float,
               z0: float, z1: float, **eigenschaften):
        """A lift (IfcTransportElement) in the shaft x0..x1 × y0..y1: cabin at the bottom stop z0
        and two guide rails up to z1. Contained in the storey of the bottom stop."""
        items = [self.quader(0.25, 0.20, 0.0, x1 - x0 - 0.5, y1 - y0 - 0.45, 2.30),
                 self.quader(0.08, (y1 - y0) / 2 - 0.05, 0.0, 0.10, 0.10, z1 - z0),
                 self.quader(x1 - x0 - 0.18, (y1 - y0) / 2 - 0.05, 0.0, 0.10, 0.10, z1 - z0)]
        return self.element(schluessel, name, geschoss, matrix(x0, y0, z0), self._items(items), **eigenschaften)

    # --- A7 built-in furniture ---------------------------------------------------------

    def moebel(self, schluessel: str, name: str, geschoss: str, x0: float, x1: float, y0: float, y1: float,
               art: str, wand: str = "W", **eigenschaften):
        """Built-in furniture (IfcFurniture) on the footprint x0..x1 × y0..y1 (as in the
        specification), standing against the wall on side `wand` (S, O, N, W):
        art "kueche" (base units, worktop, wall units), "schrank" (full-height cupboard),
        "tresen" (counter with raised front), "garderobe" (rail and shelf on a panel)."""
        winkel, lang, tief = {"S": (0, x1 - x0, y1 - y0), "O": (90, y1 - y0, x1 - x0),
                              "N": (180, x1 - x0, y1 - y0), "W": (270, y1 - y0, x1 - x0)}[wand]
        ursprung = {"S": (x0, y0), "O": (x1, y0), "N": (x1, y1), "W": (x0, y1)}[wand]
        q = self.quader
        if art == "kueche":
            items = [q(0, 0, 0.1, lang, tief - 0.02, 0.78), q(0, 0, 0.88, lang, tief, 0.04),
                     q(0, 0, 1.45, lang, 0.35, 0.70), q(0.02, 0.02, 0.0, lang - 0.04, tief - 0.1, 0.1)]
        elif art == "schrank":
            items = [q(0, 0, 0, lang, tief, 2.40)]
        elif art == "tresen":
            items = [q(0, 0, 0, lang, tief, 0.75), q(0, tief - 0.05, 0, lang, 0.05, 1.10), q(0, 0.2, 0.75, lang, tief - 0.2, 0.04)]
        else:
            items = [q(0, 0, 0, lang, 0.02, 2.00), q(0, 0, 1.80, lang, tief, 0.03), q(0, tief / 2, 1.70, lang, 0.03, 0.03)]
        return self.element(schluessel, name, geschoss, matrix(*ursprung, self.storeys[geschoss].Elevation, winkel),
                            self._items(items), **eigenschaften)

    # --- finish ---------------------------------------------------------------------

    def fertig(self) -> ifcopenshell.file:
        """Classification and room links, base quantities (``modell.quantify``), then the
        exact quantities recorded by the helpers."""
        f = self.f
        if self._kg:
            din = ifcopenshell.api.classification.add_classification(f, classification=KLASSIFIKATION[0])
            din.Edition = KLASSIFIKATION[1]
            for kg, elemente in sorted(self._kg.items()):
                ref = f.createIfcClassificationReference(None, kg, f"KG {kg}", din)
                f.createIfcRelAssociatesClassification(ifcopenshell.guid.new(), None, f"DIN 276 KG {kg}", None,
                                                       elemente, ref)
        for space_id, elemente in self._im_raum.items():
            ifcopenshell.api.spatial.reference_structure(f, products=elemente, relating_structure=f.by_id(space_id))
        quantify(f)
        for element_id, sets in self._mengen.items():
            element = f.by_id(element_id)
            for name, werte in sets.items():
                vorhanden = ifcopenshell.util.element.get_pset(element, name)
                qto = f.by_id(vorhanden["id"]) if vorhanden else ifcopenshell.api.pset.add_qto(f, product=element, name=name)
                ifcopenshell.api.pset.edit_qto(f, qto=qto, properties=werte)
        return f


def _flaeche(poly) -> float:
    return abs(sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(poly, poly[1:] + poly[:1]))) / 2


def _lauf_profil(n: int, h: float, g: float, taille: float, unten: float) -> list[tuple]:
    """Side view of a flight (x along the run, z up; z=0 = level of the bottom finished floor
    minus covering): n risers of height h, n-1 treads of depth g, a waist `taille` thick
    (measured square to the pitch) below, starting `unten` below z=0 on the raw slab."""
    pts = [(0.0, -unten), (0.0, h)]
    for k in range(1, n):
        pts += [(k * g, k * h), (k * g, (k + 1) * h)]
    ende = (n - 1) * g
    senkrecht = taille / math.cos(math.atan2(h, g))  # vertical waist thickness
    pts.append((ende, ende * h / g - senkrecht))
    x_boden = (unten - senkrecht) * -g / h  # where the underside meets the raw slab
    if x_boden > 0.01:
        pts.append((x_boden, -unten))
    else:
        pts.append((0.0, -senkrecht if senkrecht < unten else -unten))
        pts = pts if senkrecht < unten else pts[:-1]
    return pts
