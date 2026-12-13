"""Write app/gewerke.js from bauablauf/gewerke.py: the work steps with group, predecessors, output rates,
colour and the predecessors on a storey above (darueber), as an ES module for the app (engine.js imports it). The file is generated; change
bauablauf/gewerke.py and run this script again. tests/test_gewerke.py reports a stale file.

    python scripts/gewerke_js.py

Standard library only (no Blender needed).
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from bauablauf import gewerke  # noqa: E402

ZIEL = ROOT / "app" / "gewerke.js"


def _stufe(s: gewerke.Stufe) -> str:
    d = {"name": s.name, "gruppe": s.gruppe, "nach": list(s.nach), "farbe": s.farbe}
    if s.gewerk:
        d["gewerk"] = True
        d["leistung"] = s.leistung
        if s.nach_gewerk is not None:
            d["nachGewerk"] = list(s.nach_gewerk)
    if s.darueber:
        d["darueber"] = dict(s.darueber)
    return "  " + json.dumps(d, ensure_ascii=False) + ","


def text() -> str:
    """The content of app/gewerke.js as this script writes it (LF line ends)."""
    return "\n".join([
        "// erzeugt aus bauablauf/gewerke.py von scripts/gewerke_js.py, nicht von Hand ändern",
        "//",
        "// The work steps (Arbeitsstufen) in the order of work on one storey: name, group (Rohbau, Hülle, TGA,",
        "// Innenausbau), predecessors on the same section and storey, trade colour. The 17 trades of today",
        "// (gewerk: true) also carry their output rate per unit (leistung) and, where it differs, their",
        "// predecessors in the plan by trade (nachGewerk). darueber: predecessors on a storey above, {step: n storeys}",
        "// in the same section, at most the highest storey of the section that has that step (both plans).",
        "",
        f"export const GRUPPEN = {json.dumps(list(gewerke.GRUPPEN), ensure_ascii=False)};",
        "",
        "export const STUFEN = [",
        *(_stufe(s) for s in gewerke.STUFEN),
        "];",
        "",
    ])


def main() -> None:
    ZIEL.write_text(text(), encoding="utf-8", newline="\n")
    print(f"{ZIEL.relative_to(ROOT)} geschrieben ({len(gewerke.STUFEN)} Stufen)")


if __name__ == "__main__":
    main()
