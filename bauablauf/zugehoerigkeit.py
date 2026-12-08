"""Zugehörigkeit: which storey, building, assembly and construction section an IFC element
belongs to. One rule in one place, so the analysis, the checks, the room list and the film
cannot disagree. Needs only ifcopenshell (no Blender).

    z = Zugehoerigkeit(f)
    z.geschoss_von(e)   # Geschoss(name, storey, gebaeude, hoehe_m, quelle)
    z.gebaeude_von(e)   # Gebaeude(name, building)

Heights are in metres (world z), whatever the file's length unit.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import dataclass, field, replace

import ifcopenshell
import ifcopenshell.util.element
import ifcopenshell.util.placement
import ifcopenshell.util.sequence
import ifcopenshell.util.unit
import numpy as np

from .modell import PSET_BAUTEIL
from .terminplan import TERMINPLAN, anteile_lesen


@dataclass
class Geschoss:
    name: str  # unique within its building, e.g. "EG (2)"
    storey: object  # the IfcBuildingStorey, None for a made-up "ohne Geschoss"
    gebaeude: str  # name of the building
    hoehe_m: float  # world z in metres
    quelle: str  # "ifc": from the model's structure · "hoehe": from the element's height · "keins"
    hoehe_aus_bauteilen: bool = field(default=False)  # height repaired from the storey's elements


def _welt_z(produkt, laenge: float) -> float | None:
    if getattr(produkt, "ObjectPlacement", None) is None:
        return None
    try:
        return float(ifcopenshell.util.placement.get_local_placement(produkt.ObjectPlacement)[2, 3]) * laenge
    except Exception:  # noqa: BLE001 — broken placement
        return None


def _teil_von(e):
    """The assembly (aggregation) or element (nesting) e is a direct part of."""
    for rel in list(getattr(e, "Decomposes", None) or []) + list(getattr(e, "Nests", None) or []):
        return rel.RelatingObject
    return None


def _direkte_teile(e) -> list:
    """Direct parts of e that are elements (aggregation and nesting)."""
    out = []
    for rel in list(getattr(e, "IsDecomposedBy", None) or []) + list(getattr(e, "IsNestedBy", None) or []):
        out += [o for o in rel.RelatedObjects if o.is_a("IfcElement")]
    return out


def _ganzes(e):
    """The assembly or nest e is a part of, or the element an opening or fill belongs to."""
    for rel in getattr(e, "Decomposes", None) or []:
        return rel.RelatingObject
    for rel in getattr(e, "Nests", None) or []:
        return rel.RelatingObject
    for rel in getattr(e, "FillsVoids", None) or []:
        return rel.RelatingOpeningElement
    for rel in getattr(e, "VoidsElements", None) or []:
        return rel.RelatingBuildingElement
    return None


def _gebaeude_name(gebaeude, n: int) -> str:
    name = (gebaeude.Name or getattr(gebaeude, "LongName", None) or "").strip() if gebaeude else ""
    return name or ("Gebäude" if n <= 1 else f"Gebäude {gebaeude.id() if gebaeude else ''}".strip())


def _aufwaerts(e, cls: str):
    """e or the first spatial element above it (aggregation) of class cls."""
    while e is not None and not e.is_a(cls):
        e = ifcopenshell.util.element.get_aggregate(e)
    return e


def _behaelter(e):
    for rel in getattr(e, "ContainedInStructure", None) or []:
        return rel.RelatingStructure
    return None


@dataclass
class Gebaeude:
    name: str  # unique in the file
    building: object  # the IfcBuilding, None for an element outside any building


@dataclass
class Abschnitt:
    name: str  # e.g. "Haus BA2"
    bereich: tuple | None  # plan bounds (x0, y0, x1, y1, IFC coordinates) of a share, None: the whole element


TOLERANZ_HOEHE = 0.3  # m: an element starting at most this far below a storey's floor belongs to it


class Zugehoerigkeit:
    """Membership of the elements of one IFC file.

    unterkante: optional, {element id: its bottom in metres (world z)}, e.g. from the geometry,
    for the elements that count (the analysis's). Without it every element counts, with its
    placement. It decides the storey of an element without one, and the height of storeys
    that share one height with others (some exports put every storey at 0): those get the
    median of their elements.
    """

    def __init__(self, f: ifcopenshell.file, unterkante=None):
        self.f = f
        self.laenge = ifcopenshell.util.unit.calculate_unit_scale(f, "LENGTHUNIT")
        self._unterkante = unterkante
        alle = f.by_type("IfcBuilding")
        self._gb_namen: dict[int, str] = {}  # building id → unique name
        for gb in alle:
            name = _gebaeude_name(gb, len(alle))
            while name in self._gb_namen.values():
                name += " (2)"
            self._gb_namen[gb.id()] = name
        # an element outside any building: the only building's name, else "Gebäude"
        self.standard_gebaeude = self._gb_namen[alle[0].id()] if len(alle) == 1 else "Gebäude"
        self._geschosse: dict[int, Geschoss] | None = None  # storey id → Geschoss, built on first use
        self._kuenstlich: dict[str, Geschoss] = {}  # building name → made-up "ohne Geschoss"

    # --- heights ---
    def hoehe_von(self, e) -> float | None:
        """Bottom of e in metres (world z): the given one, else its placement."""
        z = (self._unterkante or {}).get(e.id())
        return z if z is not None else _welt_z(e, self.laenge)

    # --- walking up ---
    def _aufstieg(self, e):
        """Up from e: its container, else the container of its whole (assembly, nest, fill,
        opening); then up the spatial structure. Yields every step."""
        gesehen = set()
        while e is not None and e.id() not in gesehen:
            gesehen.add(e.id())
            yield e
            c = _behaelter(e)
            e = c if c is not None else _ganzes(e)

    def _erstes(self, e, cls: str):
        return next((x for x in self._aufstieg(e) if x.is_a(cls)), None)

    def gebaeude_von(self, e) -> Gebaeude:
        gb = self._erstes(e, "IfcBuilding")
        return Gebaeude(self._gb_name(gb), gb)

    def _gb_name(self, gb) -> str:
        return self._gb_namen.get(gb.id(), self.standard_gebaeude) if gb is not None else self.standard_gebaeude

    # --- assemblies ---
    def baugruppe_von(self, e):
        """The outermost element e is a part of (aggregation or nesting), None if e is no part."""
        ganzes, gesehen = None, {e.id()}
        x = _teil_von(e)
        while x is not None and x.is_a("IfcElement") and x.id() not in gesehen:
            gesehen.add(x.id())
            ganzes = x
            x = _teil_von(x)
        return ganzes

    def kette_von(self, e) -> list:
        """e, the element it is a direct part of, that one's whole, … up to the outermost."""
        kette = [e]
        while (x := _teil_von(kette[-1])) is not None and x.is_a("IfcElement") and x not in kette:
            kette.append(x)
        return kette

    def ganzes_von(self, e):
        """The element e is a direct part of (aggregation or nesting), None if e is no part."""
        x = _teil_von(e)
        return x if x is not None and x.is_a("IfcElement") else None

    def direkte_teile_von(self, e) -> list:
        return _direkte_teile(e)

    def teile_von(self, e) -> list:
        """Every part below e (aggregation and nesting), at any depth."""
        out, gesehen, stapel = [], {e.id()}, _direkte_teile(e)
        while stapel:
            t = stapel.pop()
            if t.id() in gesehen:
                continue
            gesehen.add(t.id())
            out.append(t)
            stapel += _direkte_teile(t)
        return out

    # --- construction sections ---
    def _vorgaenge(self, e) -> list:
        """Tasks of our schedule that build e (e is their output)."""
        out = []
        for rel in getattr(e, "ReferencedBy", None) or []:
            if rel.is_a("IfcRelAssignsToProduct"):
                out += [t for t in rel.RelatedObjects if t.is_a("IfcTask") and self._unser(t)]
        return out

    def _unser(self, task) -> bool:
        schedule = ifcopenshell.util.sequence.get_task_work_schedule(task)
        return schedule is not None and schedule.Name == TERMINPLAN

    def abschnitte_von(self, e) -> list[Abschnitt]:
        """The construction sections e is built in: from the plan written into the IFC (the
        summary task above the task that builds e, or builds its whole), with the share's plan
        bounds from LVS_Vorgang.Anteile; without a plan from LVS_Bauteil.Bauabschnitt (demo
        models). Empty if neither says."""
        for x in self.kette_von(e):
            if tasks := self._vorgaenge(x):
                out = []
                for t in tasks:
                    sammel = ifcopenshell.util.sequence.get_parent_task(t)
                    if sammel is None:
                        continue
                    anteile = anteile_lesen(ifcopenshell.util.element.get_pset(t, "LVS_Vorgang", "Anteile") or "")
                    out.append(Abschnitt(sammel.Name or "", anteile.get(x.GlobalId)))
                return out
        name = ifcopenshell.util.element.get_pset(e, PSET_BAUTEIL, "Bauabschnitt")
        return [Abschnitt(str(name), None)] if name else []

    def abschnitte(self) -> list[str]:
        """Names of all construction sections in the model, sorted."""
        return sorted({a.name for e in self.f.by_type("IfcElement") for a in self.abschnitte_von(e)})

    def abschnitt_suchen(self, name: str) -> str:
        """The full section name for name: the full name ("Haus BA2") or, if only one section
        ends with it, the short one ("BA2"). ValueError with a readable message otherwise."""
        alle = self.abschnitte()
        if not alle:
            raise ValueError("das Modell hat keine Bauabschnitte (kein Terminplan aus Bauablauf-Studio, "
                             "kein LVS_Bauteil.Bauabschnitt)")
        if name in alle:
            return name
        passend = [a for a in alle if a.endswith(" " + name)]
        if len(passend) == 1:
            return passend[0]
        if passend:
            raise ValueError(f"„{name}“ ist mehrdeutig: {', '.join(passend)}")
        raise ValueError(f"unbekannter Bauabschnitt „{name}“. Gültig: {', '.join(alle)}")

    # --- storeys ---
    def _tabelle(self) -> dict[int, Geschoss]:
        if self._geschosse is not None:
            return self._geschosse
        self._geschosse = {}
        for storey in self.f.by_type("IfcBuildingStorey"):
            gb = _aufwaerts(storey, "IfcBuilding")
            z = _welt_z(storey, self.laenge)
            if (z is None or abs(z) < 1e-6) and storey.Elevation:  # placement at 0, height only in Elevation
                z = float(storey.Elevation) * self.laenge + ((_welt_z(gb, self.laenge) or 0.0) if gb is not None else 0.0)
            self._geschosse[storey.id()] = Geschoss((storey.Name or "").strip(), storey, self._gb_name(gb),
                                                    z or 0.0, "ifc")
        for infos in self._pro_gebaeude().values():
            gesehen = Counter()
            for g in sorted(infos, key=lambda i: i.hoehe_m):  # unique names per building, from the bottom
                g.name = g.name or f"Geschoss {g.hoehe_m:+.2f}"
                gesehen[g.name] += 1
                if gesehen[g.name] > 1:
                    g.name += f" ({gesehen[g.name]})"
            hoehen = Counter(round(g.hoehe_m, 2) for g in infos)
            gleich = {g.storey.id(): g for g in infos if hoehen[round(g.hoehe_m, 2)] > 1}
            if gleich:  # storeys sharing one height: the median of their elements
                zs = defaultdict(list)
                zaehlen = ([self.f.by_id(i) for i in self._unterkante] if self._unterkante is not None
                           else [e for e in self.f.by_type("IfcElement") if not e.is_a("IfcFeatureElement")])
                for e in zaehlen:
                    st = self._erstes(e, "IfcBuildingStorey")
                    if st is not None and st.id() in gleich and (z := self.hoehe_von(e)) is not None:
                        zs[st.id()].append(z)
                for i, werte in zs.items():
                    gleich[i].hoehe_m = round(float(np.median(werte)), 2)
                    gleich[i].hoehe_aus_bauteilen = True
        return self._geschosse

    def _pro_gebaeude(self) -> dict[str, list[Geschoss]]:
        pro = defaultdict(list)
        for g in self._geschosse.values():
            pro[g.gebaeude].append(g)
        return pro

    def geschosse(self) -> list[Geschoss]:
        """Every storey of the file (not the made-up ones), by building and height."""
        return sorted(self._tabelle().values(), key=lambda g: (g.gebaeude, g.hoehe_m))

    def kennung(self, g: Geschoss) -> str:
        """The storey's name, with its building ("Haus/EG") where another building has a storey
        of that name (made-up ones counted once asked for)."""
        andere = [x for x in list(self._tabelle().values()) + list(self._kuenstlich.values())
                  if x.name == g.name and x.gebaeude != g.gebaeude]
        return f"{g.gebaeude}/{g.name}" if andere else g.name

    def geschoss_von(self, e) -> Geschoss:
        """The storey e belongs to: from the model's structure (quelle "ifc"); without one the
        highest storey of its building at most TOLERANZ_HOEHE above its bottom, else the lowest
        ("hoehe"); in a building without storeys a made-up "ohne Geschoss" ("keins")."""
        tabelle = self._tabelle()
        storey = self._erstes(e, "IfcBuildingStorey")
        if storey is not None:
            return tabelle[storey.id()]
        gb = self.gebaeude_von(e).name
        unten = self.hoehe_von(e) or 0.0
        kandidaten = sorted(self._pro_gebaeude().get(gb, []), key=lambda g: g.hoehe_m)
        if not kandidaten:
            if gb not in self._kuenstlich:
                self._kuenstlich[gb] = Geschoss("ohne Geschoss", None, gb, round(float(unten), 2), "keins")
            return self._kuenstlich[gb]
        passend = [g for g in kandidaten if g.hoehe_m <= unten + TOLERANZ_HOEHE]
        return replace(passend[-1] if passend else kandidaten[0], quelle="hoehe")
