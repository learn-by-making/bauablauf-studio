"""Demo "Bürohaus Ziegelhof" (fictional): four storeys and a basement, elements per trade.

The numbers are in ``spezifikation.py``. The model is built by one module per part of the
building. Each module provides:

- ``BAUTEILE``: {Bauteilschlüssel: (IFC class, predefined type, name, material, cost group)}
- ``FARBEN``: {material: (r, g, b)}
- ``bauen(b)``: adds its elements to the shared ``DetailBuilder``

A key or a material may be defined by one module only. Build the model alone with
``blender -b --python scripts/modell_bauen.py -- ziegelhof demo/ziegelhof``.
"""

from __future__ import annotations

from dataclasses import replace

from .. import rahmen
from . import spezifikation as S

PROJEKT_NAME = f"{S.NAME} (fiktiv)"
DATEINAME = "Buerohaus_Ziegelhof"

# build order: later modules may rely on what earlier ones built
MODULE = ("rohbau", "fassade", "ausbau", "belaege", "tga")


def raum_nummer(g: int, i: int) -> str:
    """Room number of room `i` (index in ``S.raeume(g)``) on storey `g`, e.g. "1OG.07"."""
    return rahmen.raum_nummer(S, g, i)


def raum(b, g: int, i: int):
    """The IfcSpace of room `i` on storey `g`: made on first use, then the same one.

    Every module that links elements to rooms (``raum=``) or uses ``raumseiten`` / ``raum_schicht``
    gets its room here, so the modules build alone and together without reading each other.
    The room is the box of its axis coordinates in ``S.raeume(g)``, from the finished floor to the
    underside of the slab above (shared frame: ``bauablauf/projekte/rahmen.py``)."""
    return rahmen.raum(b, S, g, i)


def module():
    """The modules that exist, in build order."""
    return rahmen.module(__name__, MODULE)


def build():
    return rahmen.build(__name__, S, PROJEKT_NAME, MODULE)


def gaeb_datei(los_key: str, art: str) -> str:
    """File name of the GAEB file of a Los (art "83" / "84"), the name ``scripts/kosten.py`` gives the X83:
    e.g. Buerohaus_Ziegelhof_LV_02_Beton.X83. ``scripts/erzeugen.py`` uses it when a project defines it."""
    return f"{DATEINAME}_LV_{los_key}_{LOS_KURZ[los_key]}.X{art}"


# LV (lv.py: texts and prices) and schedule (termine.py). lv.py reads PROJEKT_NAME from here, so it is
# imported last. The positions get the task that earns them where it is not the one building their
# elements (termine.POSITION_VORGANG), without touching lv.py.
from .lv import BIETER, LOS_KURZ, LOSE  # noqa: E402
from .lv import POSITIONEN as _LV_POSITIONEN  # noqa: E402
from .termine import BAUBEGINN, GEWERKGRUPPEN, GRUPPEN, POSITION_VORGANG, TGA_GEWERKE, VORGAENGE  # noqa: E402,F401

POSITIONEN = [replace(p, vorgang=POSITION_VORGANG[p.oz]) if p.oz in POSITION_VORGANG else p for p in _LV_POSITIONEN]
