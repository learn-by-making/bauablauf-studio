# SPDX-License-Identifier: GPL-3.0-or-later
"""Where things are: the project files (scripts/, bauablauf/, app/, blender/), Bonsai,
the IFC to work on and the output folders."""

import os
from pathlib import Path

import bpy

HIER = Path(__file__).resolve().parent
PAKET = __package__ or "bauablauf_addon"


def _ist_projekt(p: Path) -> bool:
    return (p / "scripts" / "app_bauen.py").is_file() and (p / "blender" / "render_4d.py").is_file()


def einstellungen_addon():
    """The add-on preferences, or None (e.g. when registered by a test script)."""
    addon = bpy.context.preferences.addons.get(PAKET)
    return addon.preferences if addon else None


def projekt_root() -> Path | None:
    """The folder with scripts/, bauablauf/, app/ and blender/render_4d.py.

    In this order: the folder set in the add-on preferences, $BAUABLAUF_ROOT, the copy
    bundled in the release zip (vendor/), and the repository this add-on lives in
    (blender/bauablauf_addon/ → repo root) during development."""
    kandidaten = []
    prefs = einstellungen_addon()
    if prefs and prefs.projektordner:
        kandidaten.append(Path(bpy.path.abspath(prefs.projektordner)))
    if os.environ.get("BAUABLAUF_ROOT"):
        kandidaten.append(Path(os.environ["BAUABLAUF_ROOT"]))
    kandidaten += [HIER / "vendor", HIER.parent.parent]
    return next((p.resolve() for p in kandidaten if _ist_projekt(p)), None)


def bonsai_aktiv() -> bool:
    """Bonsai is installed *and* enabled (it also brings IfcOpenShell)."""
    keys = bpy.context.preferences.addons.keys()
    if not any(k == "bonsai" or k.endswith(".bonsai") for k in keys):
        return False
    try:
        import bonsai.tool  # noqa: F401
    except Exception:
        return False
    return True


def bonsai_ifc():
    """(ifcopenshell.file, path) of the project loaded in Bonsai, or (None, "")."""
    if not bonsai_aktiv():
        return None, ""
    try:
        import bonsai.tool as tool
        return tool.Ifc.get(), tool.Ifc.get_path() or ""
    except Exception:
        return None, ""


def bonsai_ungespeichert() -> bool:
    if not bonsai_aktiv():
        return False
    try:
        import bonsai.tool as tool
        return bool(tool.Ifc.get() and tool.Blender.get_bim_props().is_dirty)
    except Exception:
        return False


def ifc_pfad(context) -> Path | None:
    """The IFC the buttons work on: Bonsai's project, or the file picked in the panel."""
    e = context.scene.bauablauf
    if e.quelle == "BONSAI":
        _, pfad = bonsai_ifc()
        return Path(pfad).resolve() if pfad else None
    if not e.ifc_datei:
        return None
    return Path(bpy.path.abspath(e.ifc_datei)).resolve()


def ausgabe_ordner(context, ifc: Path) -> Path:
    e = context.scene.bauablauf
    return Path(bpy.path.abspath(e.ausgabe_ordner)).resolve() if e.ausgabe_ordner else ifc.parent


def render_ordner(context, ifc: Path) -> Path:
    e = context.scene.bauablauf
    return Path(bpy.path.abspath(e.render_ordner)).resolve() if e.render_ordner else ifc.parent / "render"


def analyse_json(context, ifc: Path) -> Path:
    return ausgabe_ordner(context, ifc) / f"{ifc.stem}_Analyse.json"


def app_html(context, ifc: Path) -> Path:
    return ausgabe_ordner(context, ifc) / f"Bauablauf-Studio_{ifc.stem}.html"


def geschosse(context) -> list[str]:
    """Storey names, bottom to top: from Bonsai's project, otherwise from the last analysis."""
    from . import auftraege

    f, pfad = bonsai_ifc()
    ifc = ifc_pfad(context)
    if f is not None and ifc and pfad and Path(pfad).resolve() == ifc:
        storeys = sorted(f.by_type("IfcBuildingStorey"), key=lambda s: s.Elevation or 0.0)
        return list(dict.fromkeys(s.Name for s in storeys if s.Name))
    z = auftraege.zusammenfassung(ifc, analyse_json(context, ifc)) if ifc else None
    return [g for g in z.get("geschoss_namen", [])] if z else []
