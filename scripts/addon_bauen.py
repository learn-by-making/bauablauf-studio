"""Build the Blender add-on (extension) zip: blender/bauablauf_addon/ plus the project files
it runs, bundled under vendor/.

    python scripts/addon_bauen.py [OUT_DIR] [--pruefen] [--blender=PATH]

Writes OUT_DIR/bauablauf_4d-<version>.zip (default OUT_DIR: dist/). Install it in Blender via
Edit › Preferences › Get Extensions › ▾ › Install from Disk. With --pruefen the zip is checked
with ``blender --command extension validate`` afterwards.

Layout of the zip:

    blender_manifest.toml, __init__.py, …   the add-on (blender/LICENSE → LICENSE)
    NOTICE                                  copyright, license and third-party notes
    vendor/bauablauf/                       analysis and schedule package
    vendor/app/                             Bauablauf-Studio sources (three.js: MIT, own LICENSE)
    vendor/scripts/*.py                     the command-line scripts
    vendor/blender/render_4d.py, collage.py the render scripts
    vendor/LICENSE                          GPLv3 text (the repository's LICENSE)

vendor/ has the same layout as the repository, so the scripts find each other exactly as
on the command line. Everything is GPL-3.0-or-later, like the whole project; third-party
parts keep their own licenses.
"""

import re
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ADDON = ROOT / "blender" / "bauablauf_addon"
BLENDER = r"C:\Program Files\Blender Foundation\Blender 5.1\blender.exe"
WEG = {"__pycache__", ".pytest_cache", "node_modules"}


def _dateien(ordner: Path, muster: str = "**/*"):
    for p in sorted(ordner.glob(muster)):
        if p.is_file() and not WEG.intersection(p.relative_to(ROOT).parts) and p.suffix not in (".pyc", ".blend"):
            yield p


def inhalt() -> list[tuple[Path, str]]:
    """(source file, path in zip)."""
    teile = [(p, p.relative_to(ADDON).as_posix()) for p in _dateien(ADDON)
             if not p.relative_to(ADDON).as_posix().startswith(("vendor/", "tests/"))]
    teile.append((ROOT / "blender" / "LICENSE", "LICENSE"))
    teile.append((ROOT / "NOTICE", "NOTICE"))  # copyright and third-party notes
    teile += [(p, "vendor/" + p.relative_to(ROOT).as_posix()) for p in _dateien(ROOT / "bauablauf")]
    teile += [(p, "vendor/" + p.relative_to(ROOT).as_posix()) for p in _dateien(ROOT / "app")]
    teile += [(p, "vendor/scripts/" + p.name) for p in _dateien(ROOT / "scripts", "*.py") if p.name != "addon_bauen.py"]
    teile += [(ROOT / "blender" / n, f"vendor/blender/{n}") for n in ("render_4d.py", "collage.py", "LICENSE")]
    teile.append((ROOT / "LICENSE", "vendor/LICENSE"))
    return teile


def version() -> str:
    text = (ADDON / "blender_manifest.toml").read_text(encoding="utf-8")
    return re.search(r'^version\s*=\s*"([^"]+)"', text, re.M).group(1)


def bauen(out_dir: Path) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    zip_pfad = out_dir / f"bauablauf_4d-{version()}.zip"
    with zipfile.ZipFile(zip_pfad, "w", zipfile.ZIP_DEFLATED) as z:
        for quelle, ziel in inhalt():
            z.write(quelle, ziel)
    return zip_pfad


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    blender = next((a.split("=", 1)[1] for a in args if a.startswith("--blender=")), BLENDER)
    pos = [a for a in args if not a.startswith("--")]
    zip_pfad = bauen(Path(pos[0]).resolve() if pos else ROOT / "dist")
    with zipfile.ZipFile(zip_pfad) as z:
        n = len(z.namelist())
    print(f"{zip_pfad} ({n} Dateien, {zip_pfad.stat().st_size / 1e6:.1f} MB)")
    if "--pruefen" in args:
        r = subprocess.run([blender, "--factory-startup", "--command", "extension", "validate", str(zip_pfad)])
        sys.exit(r.returncode)
