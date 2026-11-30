"""Build only the IFC model of a project module (no positions, no schedule), e.g. a trial model.

    blender -b --python scripts/modell_bauen.py -- ziegelhof demo/ziegelhof-modell

The module (under ``bauablauf/projekte/``) needs ``build()`` and may set ``DATEINAME``.
Prints the number of elements per IFC class.
"""

import importlib
import sys
import time
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))


def main(name: str, out: Path) -> None:
    P = importlib.import_module(f"bauablauf.projekte.{name}")
    out.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    f = P.build()
    datei = out / f"{getattr(P, 'DATEINAME', name.replace('.', '_'))}.ifc"
    f.write(str(datei))
    klassen = Counter(e.is_a() for e in f.by_type("IfcElement") if not e.is_a("IfcOpeningElement"))
    print(f"Modell: {sum(klassen.values())} Bauteile, {len(f.by_type('IfcSpace'))} Räume ({time.time() - t0:.1f} s)")
    for cls, n in sorted(klassen.items()):
        print(f"  {cls:<28} {n:>5}")
    print(f"Datei: {datei}")


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    main(args[0], Path(args[1]) if len(args) > 1 else ROOT / "demo" / args[0].replace(".", "-"))
