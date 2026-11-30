"""The frame shared by the demo buildings that are built by one module per part (Ziegelhof, Kastanienhof).

A project package (``bauablauf/projekte/<name>/``) holds ``spezifikation.py`` and its modules
(``rohbau``, ``fassade``, …); its ``__init__`` binds the functions here to its specification:

- ``raum_nummer(S, g, i)``: room number of room `i` (index in ``S.raeume(g)``) on storey `g`
- ``raum(b, S, g, i)``: the IfcSpace of that room, made on first use, then the same one
- ``module(paket, namen)``: the modules of the package that exist, in build order
- ``build(paket, S, projekt_name, namen)``: collect ``BAUTEILE`` and ``FARBEN`` of the modules
  (a key or material may be defined by one module only), then let each module ``bauen(b)``
"""

from __future__ import annotations

import importlib
import importlib.util


def raum_nummer(S, g: int, i: int) -> str:
    """Room number of room `i` (index in ``S.raeume(g)``) on storey `g`, e.g. "1OG.07"."""
    return f"{S.GESCHOSSE[g][0]}.{i + 1:02d}"


def decke_uk(S, g: int, r) -> float:
    """Underside of the slab over room `r` on storey `g` (absolute z). The specification may define
    ``decke_uk(g, r)``; otherwise the next storey's FFB minus AUFBAU and DECKE, and under the roof
    OK_DACH_FERTIG minus DACHAUFBAU and DECKE (the roof build-up takes the place of the floor build-up)."""
    if hasattr(S, "decke_uk"):
        return S.decke_uk(g, r)
    if g + 1 < len(S.GESCHOSSE):
        return S.GESCHOSSE[g + 1][2] - S.AUFBAU - S.DECKE
    return S.OK_DACH_FERTIG - S.DACHAUFBAU - S.DECKE


def raum(b, S, g: int, i: int):
    """The IfcSpace of room `i` on storey `g`: made on first use, then the same one.

    Every module that links elements to rooms (``raum=``) or uses ``raumseiten`` / ``raum_schicht``
    gets its room here, so the modules build alone and together without reading each other.
    The room is the box of its axis coordinates in ``S.raeume(g)``, from the finished floor to the
    underside of the slab above (``decke_uk``)."""
    nummer = raum_nummer(S, g, i)
    for r in b._raeume.values():
        if r.space.Name == nummer:
            return r.space
    r = S.raeume(g)[i]
    z = S.GESCHOSSE[g][2]
    hoehe = round(decke_uk(S, g, r) - z, 3)
    return b.raum(nummer, r["name"], S.GESCHOSSE[g][0], r["x0"], r["y0"], r["x1"], r["y1"], hoehe,
                  Belag=S.BELAG[r["belag"]][0], Decke=S.DECKEN[r["decke"]])


def module(paket: str, namen) -> list:
    """The modules of package `paket` that exist, in the order of `namen`."""
    return [importlib.import_module(f"{paket}.{m}") for m in namen
            if importlib.util.find_spec(f"{paket}.{m}") is not None]


def build(paket: str, S, projekt_name: str, namen):
    """Build the model of package `paket` from its modules `namen` (build order: later modules may rely
    on what earlier ones built). Returns the IFC file."""
    from ..detail import DetailBuilder  # needs IfcOpenShell; imported late so the specification loads without it

    bauteile: dict = {}
    farben: dict = {}
    mods = module(paket, namen)
    for m in mods:
        for ziel, quelle, art in ((bauteile, m.BAUTEILE, "Bauteilschlüssel"), (farben, m.FARBEN, "Material")):
            doppelt = sorted(set(ziel) & set(quelle))
            if doppelt:
                raise ValueError(f"{m.__name__}: {art} schon vergeben: {', '.join(doppelt)}")
            ziel.update(quelle)
    b = DetailBuilder(projekt_name, S.NAME, S.GESCHOSSE, bauteile, farben)
    for m in mods:
        m.bauen(b)
    return b.fertig()
