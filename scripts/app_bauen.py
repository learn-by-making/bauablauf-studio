"""Build Bauablauf-Studio for one IFC: a single HTML file with the model analysis, the
geometry, three.js, the core, the components and the layouts inlined. Opens by
double-click and works offline: nothing is loaded from the internet.

    blender -b --python scripts/app_bauen.py -- MODEL.ifc OUT.html [--oeffentlich]

--oeffentlich leaves out the paths of this machine (for a published download): the Blender render
job then expects the repository in the environment variable BAUABLAUF_STUDIO and the IFC next to it.

The app's JavaScript lives in app/ as ES modules (gewerke, engine, texte, planweg, kern, komponenten/*,
layouts). This script bundles them: each module becomes a namespace object (__m_<name>)
and its local imports are resolved against those objects. three.js (MIT, vendored in
app/vendor/three/) is inlined as data: URLs in the page's import map, so the imports
from "three" and "three/addons/…" resolve without a network. The fonts Inter (OFL, app/vendor/inter/)
and IBM Plex (OFL, app/vendor/plex/, for the skin Architekt) are inlined the same way, as @font-face rules with data: URLs.
"""

import base64
import json
import posixpath
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

# import map entry → vendored file (three r170, MIT, see app/vendor/three/LICENSE)
THREE = {"three": "three.module.min.js",
         "three/addons/controls/OrbitControls.js": "addons/controls/OrbitControls.js"}
IMPORT = re.compile(r'import\s+(\*\s+as\s+\w+|\{[^}]*\})\s+from\s+"([^"]+)";\s*\n?', re.S)
EXPORT = re.compile(r'^export\s+((?:async\s+)?(?:function\*?|const|let|class))\s+(\w+)', re.M)


def modulname(pfad: str) -> str:
    return "__m_" + re.sub(r"\W", "_", Path(pfad).stem)


def module_ordnen(start: str = "layouts.js", lesen=None) -> list:
    """The modules in bundle order, from their import lines: depth first from the page's module
    (layouts.js), each one after the local modules it imports."""
    lesen = lesen or (lambda rel: (ROOT / "app" / rel).read_text(encoding="utf-8"))
    liste, gesehen = [], set()

    def besuche(rel):
        if rel in gesehen:
            return
        gesehen.add(rel)
        for m in IMPORT.finditer(lesen(rel)):
            if m.group(2).startswith("."):
                besuche(posixpath.normpath(posixpath.join(posixpath.dirname(rel), m.group(2))))
        liste.append(rel)

    besuche(start)
    return liste


MODULE = module_ordnen()


def importe_pruefen(module=None, lesen=None) -> None:
    """Every local import of a module must be in the list, before that module (the bundle runs in
    list order). Raises ValueError naming each module and import that is not (an import cycle ends here)."""
    module = MODULE if module is None else module
    lesen = lesen or (lambda rel: (ROOT / "app" / rel).read_text(encoding="utf-8"))
    probleme = []
    for i, rel in enumerate(module):
        for m in IMPORT.finditer(lesen(rel)):
            quelle = m.group(2)
            if not quelle.startswith("."):
                continue
            ziel = posixpath.normpath(posixpath.join(posixpath.dirname(rel), quelle))
            if ziel not in module:
                probleme.append(f"{rel} importiert {ziel}, das nicht in MODULE steht")
            elif module.index(ziel) > i:
                probleme.append(f"{rel} importiert {ziel}, das in MODULE erst danach steht")
    if probleme:
        raise ValueError("scripts/app_bauen.py, Modulliste: " + "; ".join(probleme))


def buendeln() -> str:
    importe_pruefen()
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


# IBM Plex for the skin Architekt (SIL OFL 1.1, vendored in app/vendor/plex/ with its LICENSE.txt): the cuts it
# uses, each only its Latin-1 subset (Latin letters with ä ö ü ß, € – „ “ · × ² ³ …); other characters come from
# the fonts behind it. A face is loaded only when a skin uses it.
PLEX_LATIN1 = ("U+0020-007E, U+00A0-00FF, U+0131, U+0152-0153, U+02C6, U+02DA, U+02DC, U+2013-2014, U+2018-201A, "
               "U+201C-201E, U+2020-2022, U+2026, U+2030, U+2039-203A, U+2044, U+20AC, U+2122, U+2212, U+FB01-FB02")
PLEX = [("IBM Plex Sans Condensed", 400, "IBMPlexSansCondensed-Regular-Latin1.woff2"),
        ("IBM Plex Sans Condensed", 600, "IBMPlexSansCondensed-SemiBold-Latin1.woff2"),
        ("IBM Plex Sans Condensed", 700, "IBMPlexSansCondensed-Bold-Latin1.woff2"),
        ("IBM Plex Mono", 400, "IBMPlexMono-Regular-Latin1.woff2"),
        ("IBM Plex Mono", 600, "IBMPlexMono-SemiBold-Latin1.woff2")]


def schrift() -> str:
    """Inter (SIL OFL 1.1, vendored in app/vendor/inter/ with its LICENSE.txt) as an @font-face with a
    data: URL: one variable font for all weights, so the page needs no font from the internet. Then the
    IBM Plex faces of the skin Architekt (PLEX), the same way."""
    daten = lambda pfad: base64.b64encode(pfad.read_bytes()).decode("ascii")
    inter = ('@font-face{font-family:"Inter";font-style:normal;font-weight:100 900;font-display:block;'
             f'src:url(data:font/woff2;base64,{daten(ROOT / "app" / "vendor" / "inter" / "InterVariable.woff2")}) format("woff2")}}')
    plex = "".join(f'@font-face{{font-family:"{familie}";font-style:normal;font-weight:{gewicht};font-display:block;'
                   f'src:url(data:font/woff2;base64,{daten(ROOT / "app" / "vendor" / "plex" / datei)}) format("woff2");'
                   f'unicode-range:{PLEX_LATIN1}}}' for familie, gewicht, datei in PLEX)
    return inter + plex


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
    seite = (seite.replace("__SCHRIFT__", schrift()).replace("__IMPORTMAP__", importmap()).replace("__MODULE__", buendeln())
             .replace("__PFADE__", pfade).replace("__ANALYSE__", daten))
    Path(out).write_text(seite, encoding="utf-8")
    print(f"Bauablauf-Studio: {out} ({len(seite) / 1e6:.1f} MB, {len(analyse['elemente'])} Bauteile, "
          f"{len(analyse.get('positionen', []))} LV-Positionen)")


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    pos = [a for a in args if not a.startswith("--")]
    main(pos[0], pos[1], oeffentlich="--oeffentlich" in args)
