"""Write a schedule from Bauablauf-Studio (or app/cli.mjs) into an IFC, for Bonsai and render_4d.

    blender -b --python scripts/plan_ins_ifc.py -- MODEL.ifc PLAN.json OUT.ifc

The model's existing work schedules are replaced; everything else stays as it is.
OUT.ifc may be MODEL.ifc itself (the model is read completely before it is written).

From Python: ``plan_ins_ifc(ifc, plan, out)`` does the same and returns a short summary
(used by the Blender add-on in blender/bauablauf_addon/).
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import ifcopenshell  # noqa: E402

from bauablauf.terminplan import aus_plan  # noqa: E402


def plan_ins_ifc(ifc: str | Path, plan: str | Path | dict, out: str | Path) -> dict:
    """Read MODEL.ifc, replace its work schedules with PLAN (a path to the plan JSON or the
    parsed plan), write OUT.ifc. Returns {"vorgaenge", "start", "ende", "out"}."""
    f = ifcopenshell.open(str(ifc))
    if not isinstance(plan, dict):
        plan = json.loads(Path(plan).read_text(encoding="utf-8"))
    if not plan.get("vorgaenge"):
        raise ValueError("Der Plan enthält keine Vorgänge (ist das ein Plan-Export aus Bauablauf-Studio?)")
    aus_plan(f, plan)
    f.write(str(out))
    return {"vorgaenge": len(plan["vorgaenge"]), "start": plan["start"], "ende": plan["ende"], "out": str(out)}


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    r = plan_ins_ifc(args[0], args[1], args[2])
    print(f"{r['out']}: {r['vorgaenge']} Vorgänge, {r['start']} – {r['ende']}")
