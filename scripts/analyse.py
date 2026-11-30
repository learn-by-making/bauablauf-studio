"""Analyse any IFC: trade and DIN 276 proposals per element, construction-section proposals.

    blender -b --python scripts/analyse.py -- MODEL.ifc OUT.json [--geometrie]

Prints a summary; OUT.json is the input for the schedule engine and the web app.
"""

import json
import sys
import time
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import ifcopenshell  # noqa: E402

from bauablauf.analyse import analysieren  # noqa: E402


def main(ifc: str, out: str, geometrie: bool) -> None:
    t0 = time.time()
    f = ifcopenshell.open(ifc)
    t1 = time.time()
    a = analysieren(f, geometrie=geometrie)
    text = json.dumps(a, ensure_ascii=False, separators=(",", ":"))
    Path(out).write_text(text, encoding="utf-8")
    p = a.get("modellpruefung", {})
    print(f"{a['projekt']}: {len(a['elemente'])} Bauteile ({p.get('schema')}, {p.get('programm')})")
    print(f"  Laufzeit {time.time() - t0:.1f} s (Öffnen {t1 - t0:.1f} s), {out}: {len(text.encode('utf-8')) / 1e6:.1f} MB")
    e = p.get("einheiten", {})
    print(f"  Einheiten im Modell: {e.get('laenge')}, {e.get('flaeche')}, {e.get('volumen')} → Ausgabe in m, m², m³")
    if any(a.get("ursprung", [0, 0, 0])):
        print(f"  Modell weit vom Nullpunkt: lokaler Ursprung {a['ursprung']} (alle Koordinaten relativ dazu)")
    for schluessel, titel in (("nicht_eingeplant", "nicht eingeplant"), ("ohne_geometrie", "ohne Geometrie"),
                              ("baugruppen", "Baugruppen"), ("ohne_geschoss", "Geschoss nach Höhe zugeordnet"),
                              ("mengen", "Mengen aus")):
        if p.get(schluessel):
            print(f"  {titel}: " + ", ".join(f"{k} ({n})" for k, n in p[schluessel].items()))
    if p.get("proxies") or p.get("keine_regel"):
        print(f"  IfcBuildingElementProxy: {p.get('proxies', 0)}, ohne Regel: {p.get('keine_regel', 0)}")
    for gewerk, st in sorted(a["statistik"].items(), key=lambda kv: -kv[1]["anzahl"]):
        print(f"  {gewerk:<34} {st['anzahl']:>5}  davon sicher {st['hoch']}")
    kg = Counter(e["kg"] for e in a["elemente"])
    print("  KG:", ", ".join(f"{k} ({n})" for k, n in sorted(kg.items())))
    arten = Counter(e["art"] for e in a["elemente"])
    ersatz = sum(1 for e in a["elemente"] if "keine Zeile passt" in e["art_grund"])
    print(f"  Katalog: {len(arten)} Bauteilarten in {len({e['ve'] for e in a['elemente']})} Vergabeeinheiten, "
          f"ohne passende Zeile {ersatz}, Bauteilart unsicher "
          f"{sum(1 for e in a['elemente'] if e['art_sicherheit'] == 'niedrig')}")
    unsicher = [e for e in a["elemente"] if e["sicherheit"] == "niedrig"]
    for e in unsicher[:5]:
        print(f"  prüfen: {e['klasse']} {e['name']}: {e['grund']}")
    for gb in a["gebaeude"]:
        print(f"  Gebäude {gb['gebaeude']} ({gb['flaeche']} m² Grundfläche), Vorschlag: {gb['empfohlen']}")
        for o in gb["optionen"]:
            extra = f" × {o['quer']}={o['querschnitte']}" if o["art"] == "viertel" else ""
            print(f"    {o['id']}: {o['k']} Abschnitt(e), {o['achse']}={o['schnitte']}{extra}, "
                  f"{o['geschnitten']} Wände/Stützen geschnitten")


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    main(args[0], args[1], "--geometrie" in args)
