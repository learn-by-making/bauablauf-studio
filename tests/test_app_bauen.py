"""Checks the bundler's module list (scripts/app_bauen.py): the build fails when a module imports a
local file that is not in the list, or that comes later in the list (it would not exist yet when
the module runs). Also the inlined fonts (Inter, IBM Plex). Needs no Blender.

    python tests/test_app_bauen.py

Prints OK or the failed checks (exit code 1).
"""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import app_bauen  # noqa: E402

fehler = []


def pruefe(name, ok):
    if not ok:
        fehler.append(name)


def meldung(module, dateien):
    """the error of importe_pruefen for a list and inline files, or None"""
    try:
        app_bauen.importe_pruefen(module, lambda rel: dateien[rel])
    except ValueError as e:
        return str(e)
    return None


# the real list passes (read from app/)
try:
    app_bauen.importe_pruefen()
except ValueError as e:
    fehler.append(f"the app's module list: {e}")

# a local import missing from the list, also from a subfolder and with ../
DATEIEN = {
    "texte.js": 'export const t = 1;\n',
    "formate/neu.js": 'import { t } from "../texte.js";\nimport { x } from "./hilfe.js";\nexport const a = 1;\n',
    "kern.js": 'import { a } from "./formate/neu.js";\nimport * as THREE from "three";\nexport const k = 1;\n',
}
m = meldung(["texte.js", "formate/neu.js", "kern.js"], DATEIEN)
pruefe("a missing module is named with the module that imports it",
       m is not None and "formate/hilfe.js" in m and "formate/neu.js" in m)

# a module listed after the one that imports it
DATEIEN["formate/neu.js"] = 'import { t } from "../texte.js";\nexport const a = 1;\n'
m = meldung(["formate/neu.js", "texte.js", "kern.js"], DATEIEN)
pruefe("a module listed too late is named", m is not None and "texte.js" in m)

# in order and complete; imports from "three" are not local
pruefe("a complete list in order passes", meldung(["texte.js", "formate/neu.js", "kern.js"], DATEIEN) is None)

# the font: Inter as an @font-face with a data: URL (woff2), its OFL licence next to it, the page has the place
import base64  # noqa: E402
css = app_bauen.schrift()
pruefe("Inter is an @font-face with all weights", css.startswith('@font-face{font-family:"Inter"') and "font-weight:100 900" in css)
daten = css.split("base64,", 1)[1].split(")", 1)[0]
pruefe("the font is the vendored woff2", base64.b64decode(daten)[:4] == b"wOF2")
pruefe("the OFL licence is vendored with it", "SIL Open Font License" in (ROOT / "app" / "vendor" / "inter" / "LICENSE.txt").read_text(encoding="utf-8"))
pruefe("the page has the place for the font", "__SCHRIFT__" in (ROOT / "app" / "studio.html").read_text(encoding="utf-8"))

# IBM Plex for the skin Architekt: each listed face is a vendored woff2 (Latin-1 subset) with its unicode-range,
# the OFL licence next to them; only the cuts the skin uses (Sans Condensed 400/600/700, Mono 400/600)
import re  # noqa: E402
plex = re.findall(r'@font-face\{font-family:"(IBM Plex [^"]+)";font-style:normal;font-weight:(\d+);[^}]*base64,([^)]*)\)[^}]*unicode-range:([^}]*)\}', css)
pruefe("Plex: five faces, Sans Condensed 400/600/700 and Mono 400/600",
       sorted((f, int(g)) for f, g, _, _ in plex) == [("IBM Plex Mono", 400), ("IBM Plex Mono", 600), ("IBM Plex Sans Condensed", 400),
                                                        ("IBM Plex Sans Condensed", 600), ("IBM Plex Sans Condensed", 700)])
pruefe("Plex: every face a woff2", all(base64.b64decode(d)[:4] == b"wOF2" for _, _, d, _ in plex))
pruefe("Plex: the range covers ä ö ü ß € – „ “ · × ² ³",
       all("U+00A0-00FF" in r and "U+20AC" in r and "U+2013-2014" in r and "U+201C-201E" in r for _, _, _, r in plex))
pruefe("Plex: the OFL licence is vendored with it", "SIL Open Font License" in (ROOT / "app" / "vendor" / "plex" / "LICENSE.txt").read_text(encoding="utf-8"))
pruefe("Plex: only the listed files in app/vendor/plex/",
       sorted(p.name for p in (ROOT / "app" / "vendor" / "plex").iterdir()) == sorted([d for _, _, d in app_bauen.PLEX] + ["LICENSE.txt"]))

print("OK" if not fehler else "\n".join("FEHL " + f for f in fehler))
sys.exit(1 if fehler else 0)
