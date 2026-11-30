"""Checks the catalogue (bauablauf/katalog.py) on the two demo buildings Ziegelhof and Kastanienhof:
every element gets a catalogue row (none by fallback), the Vergabeeinheit of each Ziegelhof element
equals the one of the Los of its LV position, no plaster or ETICS under a paint row, railings under
Metallbau, and the work steps keep today's 17 trades with their predecessors (app/engine.js NACH).

    pwsh -NoProfile -File scripts\\blender-einzeln.ps1 --python tests\\test_katalog.py

Prints a table of every Vergabeeinheit mismatch, then OK or the failed checks (exit code 1).
"""

import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import ifcopenshell  # noqa: E402

from bauablauf import katalog  # noqa: E402
from bauablauf.analyse import analysieren  # noqa: E402

FEHLER = []

# Ziegelhof: Los number of the LV (demo/ziegelhof/*_LV.csv) → Vergabeeinheit of the catalogue
LOS_VE = {"01": "erd", "02": "beton", "03": "mauer", "04": "abdichtung", "05": "dach", "06": "klempner",
          "07": "geruest", "08": "fenster", "09": "rollladen", "10": "wdvs", "11": "putz", "12": "trockenbau",
          "13": "estrich", "14": "fliesen", "15": "betonwerkstein", "16": "bodenbelag", "17": "tischler",
          "18": "metallbau", "19": "maler", "20": "heizung", "21": "sanitaer", "22": "lueftung", "23": "elektro",
          "24": "aufzug"}
# Gerüst positions take their quantity from the façade elements; they say nothing about the element's trade
OHNE_VERGLEICH = {"07"}


def pruefe(bedingung, text):
    print(("  ok    " if bedingung else "  FEHLER ") + text)
    if not bedingung:
        FEHLER.append(text)


def gemeinsam(a, modell):
    el = a["elemente"]
    pruefe(all(e.get("art") in katalog.ART for e in el), f"{modell}: jedes der {len(el)} Bauteile hat eine Zeile")
    ersatz = [e for e in el if "keine Zeile passt" in e["art_grund"]]
    pruefe(not ersatz, f"{modell}: keines nur über das Gewerk (Ersatzzeile): {len(ersatz)} "
                       + ", ".join(sorted({e['name'] for e in ersatz})[:5]))
    maler = [e for e in el if e["art"].startswith("maler.")
             and re.search(r"putz|wdvs|wärmedämm|laibung",
                           re.sub(katalog.PUTZRAUM, "", e["name"].lower() + " " + e["art_grund"].lower()))]
    pruefe(not maler, f"{modell}: kein Putz und kein WDVS unter einer Malerzeile ({len(maler)})")
    gel = [e for e in el if e["klasse"] == "IfcRailing"]
    pruefe(gel and all(e["ve"] == katalog.ve_text("metallbau") for e in gel),
           f"{modell}: {len(gel)} Geländer und Handläufe unter Metallbau")
    pruefe(all(e["art_sicherheit"] in ("hoch", "mittel", "niedrig") and e["art_grund"] for e in el),
           f"{modell}: Sicherheit und Grund an jedem Bauteil")
    ids = {k["id"] for k in a["katalog"]}
    pruefe(ids == {e["art"] for e in el} and all("regel" not in k for k in a["katalog"]),
           f"{modell}: katalog im JSON = die {len(ids)} benutzten Zeilen, ohne IFC-Regel")
    for art, n in sorted(Counter(e["art"] for e in el).items()):
        print(f"        {n:>5}  {art}")


def main():
    print("== Arbeitsstufen")
    stufen = {s["name"]: s["nach"] for s in katalog.stufen_json()}
    engine = (ROOT / "app" / "engine.js").read_text(encoding="utf-8")
    block = engine[engine.index("export const NACH"):]
    block = block[:block.index("};")]
    nach = {g: re.findall(r'"([^"]+)"', v) for g, v in re.findall(r'"([^"]+)":\s*\[([^\]]*)\]', block)}
    pruefe(len(nach) == 17 and all(g in stufen for g in nach), f"alle {len(nach)} Gewerke von heute sind Stufen")
    pruefe(all(set(v) <= set(stufen[g]) for g, v in nach.items()), "ihre Vorgänger aus NACH bleiben erhalten")
    pruefe(all(v in stufen for vs in stufen.values() for v in vs), "jeder Vorgänger ist eine Stufe")
    pruefe(all(a["stufe"] in stufen for a in katalog.ARTEN), "jede Zeile hat eine bekannte Stufe")
    pruefe(all(a["ve"] in katalog.VERGABEEINHEITEN for a in katalog.ARTEN), "jede Zeile hat eine bekannte Vergabeeinheit")
    pruefe(set(katalog.ERSATZ) == set(nach) and all(v in katalog.ART for v in katalog.ERSATZ.values()),
           "jedes Gewerk hat eine Ersatzzeile")
    pruefe(len({a["id"] for a in katalog.ARTEN}) == len(katalog.ARTEN), "Zeilen-IDs eindeutig")

    print("== Ziegelhof")
    a = analysieren(ifcopenshell.open(str(ROOT / "demo" / "ziegelhof" / "Buerohaus_Ziegelhof.ifc")))
    gemeinsam(a, "Ziegelhof")
    soll = defaultdict(set)
    for p in a["positionen"]:
        nr = p["los"].split()[1] if p["los"].startswith("LV ") else ""
        if nr in OHNE_VERGLEICH or nr not in LOS_VE:
            continue
        for gid in p["elemente"]:
            soll[gid].add(katalog.ve_text(LOS_VE[nr]))
    el = {e["id"]: e for e in a["elemente"]}
    mit_lv = [gid for gid in soll if gid in el]
    falsch = Counter()
    for gid in mit_lv:
        e = el[gid]
        if e["ve"] not in soll[gid]:
            falsch[(" / ".join(sorted(soll[gid])), e["ve"], e["art"], re.sub(r"\d+", "#", e["name"]))] += 1
    if falsch:
        print("        Abweichungen (LV-Los | Katalog | Zeile | Bauteil, Anzahl):")
        for (s, ist, art, name), n in sorted(falsch.items()):
            print(f"        {s} | {ist} | {art} | {name} | {n}")
    pruefe(len(mit_lv) > 2000, f"{len(mit_lv)} Bauteile haben eine LV-Position")
    pruefe(not falsch, f"Vergabeeinheit = Los der LV-Position bei allen ({sum(falsch.values())} Abweichungen)")

    print("== Kastanienhof")
    a = analysieren(ifcopenshell.open(str(ROOT / "demo" / "kastanienhof" / "Buerohaus_Kastanienhof.ifc")))
    gemeinsam(a, "Kastanienhof")

    if FEHLER:
        print(f"{len(FEHLER)} FEHLER")
        sys.exit(1)
    print("OK")


main()
