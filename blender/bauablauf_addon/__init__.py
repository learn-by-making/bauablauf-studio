# SPDX-License-Identifier: GPL-3.0-or-later
"""Bauablauf-Studio for Blender: 4D construction schedules from the IFC loaded in Bonsai.

Sidebar (N) › Bauablauf in the 3D viewport:
  Modell analysieren        cost groups, trades, storeys, construction-section proposals
  Bauablauf-Studio öffnen   builds the web app next to the IFC and opens it in the browser
  Plan übernehmen           writes a plan exported from the app into the IFC (IfcWorkSchedule)
  4D-Film rendern           renders Bonsai's 4D animation in a separate background Blender

Every button runs the project's command-line scripts (scripts/analyse.py, scripts/app_bauen.py,
scripts/plan_ins_ifc.py, blender/render_4d.py, blender/collage.py) as a separate
``blender -b`` process, so the UI does not freeze and the open scene is never changed.
Needs the Bonsai extension (it brings IfcOpenShell).
"""

from . import auftraege, eigenschaften, operatoren, panel, uebersetzung

MODULE = (uebersetzung, eigenschaften, operatoren, panel)


def register():
    for m in MODULE:
        m.register()


def unregister():
    for a in list(auftraege.AUFTRAEGE.values()):
        if a.laeuft:
            auftraege.abbrechen(a.art)
    for m in reversed(MODULE):
        m.unregister()
