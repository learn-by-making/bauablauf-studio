"""Build Bauablauf-Studio for one IFC: a single HTML file with the model analysis, the
geometry, three.js, the core, the components and the layouts inlined. Opens by
double-click and works offline: nothing is loaded from the internet.

    blender -b --python scripts/app_bauen.py -- MODEL.ifc OUT.html [--oeffentlich]

--oeffentlich leaves out the paths of this machine (for a published download): the Blender render
job then expects the repository in the environment variable BAUABLAUF_STUDIO and the IFC next to it.

The app's JavaScript lives in app/ as ES modules (engine, texte, kern, komponenten/*,
layouts). This script bundles them: each module becomes a namespace object (__m_<name>)
and its local imports are resolved against those objects. three.js (MIT, vendored in
app/vendor/three/) is inlined as data: URLs in the page's import map, so the imports
from "three" and "three/addons/…" resolve without a network.
"""

import base64
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

MODULE = ["engine.js", "texte.js", "tabelle.js", "kosten.js", "kern.js", "komponenten/ansicht3d.js", "komponenten/terminplan.js",
          "komponenten/mengen.js", "komponenten/kostenansicht.js", "komponenten/takt.js", "komponenten/druck.js", "komponenten/panels.js",
          "layout-beschreibungen.js", "tipps.js", "gestalter.js", "hilfen.js", "bausteine.js", "layouts.js"]
# import map entry → vendored file (three r170, MIT, see app/vendor/three/LICENSE)
THREE = {"three": "three.module.min.js",
         "three/addons/controls/OrbitControls.js": "addons/controls/OrbitControls.js"}
IMPORT = re.compile(r'import\s+(\*\s+as\s+\w+|\{[^}]*\})\s+from\s+"([^"]+)";\s*\n?', re.S)
EXPORT = re.compile(r'^export\s+((?:async\s+)?(?:function\*?|const|let|class))\s+(\w+)', re.M)


def modulname(pfad: str) -> str:
    return "__m_" + re.sub(r"\W", "_", Path(pfad).stem)


def buendeln() -> str:
    teile = []
    for rel in MODULE:
        code = (ROOT / "app" / rel).read_text(encoding="utf-8")

        def ersetze(m):
            namen, quelle = m.group(1), m.group(2)
            if not quelle.startswith("."):
                return ""  # three / addons: imported once by the page
            namen = re.sub(r"\s+as\s+", ": ", namen.strip()[1:-1].strip())  # { a as b } → { a: b }
            return f"const {{ {namen} }} = {modulname(quelle)};\n"

        code = IMPORT.sub(ersetze, code)
        namen = [m.group(2) for m in EXPORT.finditer(code)]
        code = EXPORT.sub(r"\1 \2", code)
        teile.append(f"// ---- {rel} ----\nconst {modulname(rel)} = (() => {{\n{code}\nreturn {{ {', '.join(namen)} }};\n}})();\n")
    return "\n".join(teile)


def importmap() -> str:
    """three.js and its addons as data: URLs, so the page needs no CDN."""
    ordner = ROOT / "app" / "vendor" / "three"
    eintraege = {}
    for name, datei in THREE.items():
        code = (ordner / datei).read_bytes()
        eintraege[name] = "data:text/javascript;base64," + base64.b64encode(code).decode("ascii")
    return json.dumps({"imports": eintraege}, separators=(",", ":"))


def main(ifc: str, out: str, oeffentlich: bool = False) -> None:
    import ifcopenshell
    from bauablauf.analyse import analysieren

    analyse = analysieren(ifcopenshell.open(ifc), geometrie=True)
    daten = json.dumps(analyse, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    try:
        import bpy
        blender = bpy.app.binary_path  # blender.exe, not Blender's internal Python
    except ImportError:
        blender = r"C:\Program Files\Blender Foundation\Blender 5.1\blender.exe"
    if oeffentlich:
        # for a published download: no paths of the build machine. The render job (.bat) then finds the
        # repository through the environment variable BAUABLAUF_STUDIO and the IFC (a bare file name) next to the .bat.
        pfade = {"root": "%BAUABLAUF_STUDIO%", "ifc": Path(ifc).name,
                 "blender": r"C:\Program Files\Blender Foundation\Blender 5.1\blender.exe"}
    else:
        pfade = {"root": str(ROOT), "ifc": str(Path(ifc).resolve()), "blender": blender}
    pfade = json.dumps(pfade, ensure_ascii=False)
    seite = (ROOT / "app" / "studio.html").read_text(encoding="utf-8")
    seite = (seite.replace("__IMPORTMAP__", importmap()).replace("__MODULE__", buendeln())
             .replace("__PFADE__", pfade).replace("__ANALYSE__", daten))
    Path(out).write_text(seite, encoding="utf-8")
    print(f"Bauablauf-Studio: {out} ({len(seite) / 1e6:.1f} MB, {len(analyse['elemente'])} Bauteile, "
          f"{len(analyse.get('positionen', []))} LV-Positionen)")


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    pos = [a for a in args if not a.startswith("--")]
    main(pos[0], pos[1], oeffentlich="--oeffentlich" in args)
