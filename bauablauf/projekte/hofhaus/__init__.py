"""Demo "Bürohaus Kastanienhof" (fictional; module ``hofhaus``): a square ring around a courtyard,
a basement under the whole square, three storeys above ground, precast concrete skeleton,
curtain wall outside and to the courtyard. Elements per trade.

The numbers are in ``spezifikation.py``. The model is built by one module per part of the
building. Each module provides:

- ``BAUTEILE``: {Bauteilschlüssel: (IFC class, predefined type, name, material, cost group)}
- ``FARBEN``: {material: (r, g, b)}
- ``bauen(b)``: adds its elements to the shared ``DetailBuilder``

A key or a material may be defined by one module only. Modules that do not exist yet are left
out. Build the model alone with
``blender -b --python scripts/modell_bauen.py -- hofhaus demo/kastanienhof``.
The frame (rooms, modules, build) is shared with Ziegelhof: ``bauablauf/projekte/rahmen.py``.
"""

from __future__ import annotations

from .. import rahmen
from . import spezifikation as S

PROJEKT_NAME = f"{S.NAME} (fiktiv)"
DATEINAME = "Buerohaus_Kastanienhof"

# build order: later modules may rely on what earlier ones built
MODULE = ("rohbau", "fertigteile", "fassade", "ausbau", "belaege", "tga")


def raum_nummer(g: int, i: int) -> str:
    """Room number of room `i` (index in ``S.raeume(g)``) on storey `g`, e.g. "1OG.07"."""
    return rahmen.raum_nummer(S, g, i)


def raum(b, g: int, i: int):
    """The IfcSpace of room `i` on storey `g`: made on first use, then the same one.

    Every module that links elements to rooms (``raum=``) or uses ``raumseiten`` / ``raum_schicht``
    gets its room here, so the modules build alone and together without reading each other.
    The room is the box of its axis coordinates in ``S.raeume(g)``, from the finished floor to the
    underside of the slab above (``S.decke_uk``: under the courtyard the lower courtyard slab)."""
    return rahmen.raum(b, S, g, i)


def module():
    """The modules that exist, in build order."""
    return rahmen.module(__name__, MODULE)


def build():
    return rahmen.build(__name__, S, PROJEKT_NAME, MODULE)
