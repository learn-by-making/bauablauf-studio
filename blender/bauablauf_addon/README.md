# Bauablauf-Studio for Blender (add-on)

Buttons in Blender for what the project otherwise does on the command line: model analysis,
the Bauablauf-Studio web app, writing a plan back into the IFC, and 4D films with Bonsai.

**Where:** 3D viewport › sidebar (N) › tab **Bauablauf**.
**Needs:** Blender 4.2 or newer (tested with 5.1) and the **Bonsai** extension, installed and
enabled (it brings IfcOpenShell). Without Bonsai the panel says so and the buttons do nothing.

## Install

1. Build the zip in the repository: `python scripts/addon_bauen.py` → `dist/bauablauf_4d-<version>.zip`
   (or take the zip from a release).
2. Blender › *Edit › Preferences › Get Extensions* › menu **▾** (top right) › **Install from Disk…** ›
   pick the zip. No internet access is needed.
3. Make sure Bonsai is enabled too (*Preferences › Add-ons*).

## The buttons

| Button | What happens |
|---|---|
| IFC: *Aus Bonsai* / *Datei wählen* | Work on the project loaded in Bonsai (it must be saved), or on any IFC file. With *Datei wählen* a line says how to view it: open the IFC in Bonsai (File › Open IFC Project). |
| **Modell analysieren** | `scripts/analyse.py`. The panel shows elements, storeys, trades, how sure the DIN 276 cost groups are, BoQ items and the proposed construction sections per building. Writes `<model>_Analyse.json` next to the IFC. |
| **Bauablauf-Studio öffnen** | `scripts/app_bauen.py`: writes `Bauablauf-Studio_<model>.html` next to the IFC (or into *Ausgabe*) and opens it in the browser. |
| **Plan übernehmen** | Pick the plan exported from the app (JSON). `scripts/plan_ins_ifc.py` writes it as the IFC's work schedule into `<model>_mit_Plan.ifc` (or into the original, if ticked). **In Bonsai laden** then opens that IFC in Bonsai, so *Scene › Scheduling* shows the new schedule. |
| **4D-Film rendern** | `blender/render_4d.py` (and `blender/collage.py`): whole building, cutaway, one storey, or all of them plus a collage. Options: growing elements, colour under construction (*Farbe im Bau*: green as Bonsai shows it, or each trade in its trade colour with a legend, `--farbe=gewerk`), frames per week, video or stills, focus on one construction section, output folder (default `render/` next to the IFC). **Ordner öffnen** when done. |

Every button runs the script in a **separate background Blender** (`blender -b --python …`), so
Blender stays usable, your open scene is never changed, and the results are identical to the
command line. A progress bar and a cancel button show while a job runs; on an error the panel
shows the reason and **Protokoll öffnen** opens the full log (in the temp folder, `bauablauf_4d/`).
The jobs read the IFC **file on disk**: save in Bonsai first (the panel warns about unsaved changes).

The UI is German; with Blender's interface language set to English the labels are English.

## Files

| File | Content |
|---|---|
| `blender_manifest.toml` | Extension manifest (id `bauablauf_4d`, permission *files*) |
| `__init__.py` | register / unregister |
| `umgebung.py` | finds the project files, Bonsai, the IFC and output folders |
| `auftraege.py` | background jobs: subprocess, timer, progress from the log, analysis summary |
| `operatoren.py` | the buttons |
| `panel.py` | the sidebar panels |
| `eigenschaften.py` | panel settings (saved with the .blend) and add-on preferences |
| `uebersetzung.py` | English UI texts |
| `../tests/test_addon.py` | headless test through the real background jobs |

**Where the scripts come from:** the release zip carries a copy of the project under `vendor/`
(`bauablauf/`, `app/`, `scripts/`, `blender/render_4d.py`, `blender/collage.py`), in the same layout
as the repository. During development the add-on uses the repository it lives in; the add-on
preferences can point to another checkout (*Projektordner*).

## License

© 2026 die Mitwirkenden von learnbymaking.com

The add-on and everything the zip bundles under `vendor/` (`bauablauf/`, `app/`, `scripts/`, the
render scripts) are **GPL-3.0-or-later**, like the whole project (`LICENSE` and `vendor/LICENSE`:
the unchanged GNU GPL v3; no additional terms under section 7). three.js (bundled in
`vendor/app/vendor/three/`) keeps its MIT license, with its own `LICENSE` file. Bonsai and
IfcOpenShell are not bundled. Notices: `NOTICE`.
