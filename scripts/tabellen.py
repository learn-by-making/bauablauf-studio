"""Write the cost and progress tables of Bauablauf-Studio as CSV files for Excel, without the app.

    python scripts/tabellen.py DATEI.json OUT_DIR [--sprache=de|en] [--ifc=MODEL.ifc]
    blender -b --python scripts/tabellen.py -- DATEI.json OUT_DIR [--ifc=MODEL.ifc]

DATEI.json is a project file saved in Bauablauf-Studio (``*.bauablauf.json``, its
"auswertung") or the plan export "Plan + Kosten (JSON)" (its "kosten"). Both carry the cost
evaluation ``bauablauf-kosten/1`` the app computed from the schedule, the actuals, the actual
costs and the price table, so the numbers here are the app's numbers. Seven files are written,
";" separated, UTF-8 with BOM, German number format (or English with --sprache=en):

    Kostenverfolgung_Positionen, _Vorgaenge, _Lose, _Gewerke, _KG, Mittelabfluss_Wochen,
    Leistungsmeldung (Los + OZ as in LV-Studio)

With --ifc (needs IfcOpenShell, e.g. under Blender with Bonsai) the model is checked against
the file: the project name, and the unit prices of the IFC cost schedule against the ones in
the tables. Differences are reported, nothing is changed.

The column definitions and the number format are the same as in app/kosten.js;
tests/kosten.test.mjs runs this script and compares the files byte by byte.

GPL-3.0-or-later, part of bauablauf-4d.
"""

import json
import sys
from pathlib import Path

KOSTEN_FORMAT = "bauablauf-kosten/1"
GRUPPE = [["wert", "Gesamtwert", "Total value", "m"], ["pv", "Geplanter Wert", "Planned value", "m"],
          ["ev", "Erbrachter Wert", "Earned value", "m"], ["ac", "Ist-Kosten", "Actual cost", "m"],
          ["abwTermin", "Abweichung Termin (EW−GW)", "Schedule variance (EV−PV)", "m"],
          ["abwKosten", "Abweichung Kosten (EW−IK)", "Cost variance (EV−AC)", "m"],
          ["ohnePreis", "Bauteile ohne Preis", "Elements without price", "t"]]
TABELLEN = {
    "positionen": ("Kostenverfolgung_Positionen", [
        ["los", "Los", "Lot", "t"], ["oz", "OZ", "Item", "t"], ["kurztext", "Kurztext", "Short text", "t"], ["einheit", "Einheit", "Unit", "t"],
        ["ep", "EP", "Unit price", "m"], ["quelle", "Preisquelle", "Price source", "t"], ["menge", "Menge gesamt", "Total quantity", "q"],
        ["sollMenge", "Soll-Menge bis Stichtag (Basisplan)", "Planned quantity to date (baseline)", "q"], ["istMenge", "Ist-Menge", "Actual quantity", "q"],
        ["wert", "Gesamtwert", "Total value", "m"], ["pv", "Geplanter Wert", "Planned value", "m"], ["ev", "Erbrachter Wert", "Earned value", "m"],
        ["ac", "Ist-Kosten", "Actual cost", "m"], ["abwTermin", "Abweichung Termin (EW−GW)", "Schedule variance (EV−PV)", "m"],
        ["abwKosten", "Abweichung Kosten (EW−IK)", "Cost variance (EV−AC)", "m"]]),
    "vorgaenge": ("Kostenverfolgung_Vorgaenge", [
        ["id", "ID", "ID", "t"], ["name", "Vorgang", "Task", "t"], ["gewerk", "Gewerk", "Trade", "t"], ["start", "Anfang", "Start", "d"],
        ["ende", "Ende", "Finish", "d"], ["wert", "Gesamtwert", "Total value", "m"], ["pv", "Geplanter Wert", "Planned value", "m"],
        ["ev", "Erbrachter Wert", "Earned value", "m"], ["ac", "Ist-Kosten", "Actual cost", "m"],
        ["abwTermin", "Abweichung Termin (EW−GW)", "Schedule variance (EV−PV)", "m"],
        ["abwKosten", "Abweichung Kosten (EW−IK)", "Cost variance (EV−AC)", "m"], ["ohnePreis", "Bauteile ohne Preis", "Elements without price", "t"]]),
    "lose": ("Kostenverfolgung_Lose", [["gruppe", "Los", "Lot", "t"]] + GRUPPE),
    "gewerke": ("Kostenverfolgung_Gewerke", [["gruppe", "Gewerk", "Trade", "t"]] + GRUPPE),
    "kg": ("Kostenverfolgung_KG", [["gruppe", "Kostengruppe", "Cost group", "t"]] + GRUPPE),
    "vergabe": ("Kostenverfolgung_Vergabeeinheiten", [["gruppe", "Vergabeeinheit", "Work package (Vergabeeinheit)", "t"]] + GRUPPE),
    "wochen": ("Mittelabfluss_Wochen", [
        ["kw", "KW", "Week", "t"], ["von", "von", "from", "d"], ["bis", "bis", "to", "d"],
        ["sollBasis", "Soll Basisplan", "Planned (baseline)", "m"], ["sollAktuell", "Soll aktuell", "Planned (current)", "m"],
        ["ev", "Erbracht", "Earned", "m"], ["ac", "Ist-Kosten", "Actual cost", "m"],
        ["sollBasisKum", "Soll Basisplan kumuliert", "Planned (baseline) cumulative", "m"],
        ["sollAktuellKum", "Soll aktuell kumuliert", "Planned (current) cumulative", "m"],
        ["evKum", "Erbracht kumuliert", "Earned cumulative", "m"], ["acKum", "Ist-Kosten kumuliert", "Actual cost cumulative", "m"]]),
    "leistungsmeldung": ("Leistungsmeldung", [
        ["los", "Los", "Lot", "t"], ["oz", "OZ", "Item", "t"], ["kurztext", "Kurztext", "Short text", "t"], ["einheit", "Einheit", "Unit", "t"],
        ["menge", "LV-Menge", "BoQ quantity", "q"], ["sollMenge", "Soll-Menge bis Stichtag (Basisplan)", "Planned quantity to date (baseline)", "q"],
        ["istMenge", "Menge bis Stichtag", "Quantity to date", "q"], ["prozent", "%", "%", "p"],
        ["ep", "EP", "Unit price", "m"], ["betrag", "Betrag bis Stichtag", "Amount to date", "m"], ["quelle", "Preisquelle", "Price source", "t"]]),
}
QUELLEN = {"lvstudio": ["LV-Studio (Auftrag)", "LV-Studio (award)"], "ifc": ["IFC-Kostenplan", "IFC cost schedule"],
           "position": ["Preistabelle (Position)", "Price table (item)"], "gewerk": ["Kennwert Gewerk", "Benchmark trade"],
           "kg": ["Kennwert KG", "Benchmark cost group"], "": ["ohne Preis", "no price"]}


def kosten_aus(daten: dict) -> dict:
    """The bauablauf-kosten/1 block of a project file or a plan export."""
    for k in ("kosten", "auswertung"):
        if isinstance(daten.get(k), dict) and daten[k].get("format") == KOSTEN_FORMAT:
            return daten[k]
    raise ValueError("Die Datei enthält keine Kostenauswertung (bauablauf-kosten/1). Bitte in Bauablauf-Studio "
                     "das Projekt neu speichern oder „Plan + Kosten (JSON)“ herunterladen.")


def tabellen(kosten: dict, sprache: str = "de") -> dict:
    """{name: (dateiname, kopf, zeilen)} with the values formatted as in app/kosten.js."""
    en = 1 if sprache == "en" else 0

    def zahl(x, n):
        if x is None:
            return ""
        s = f"{(x if x != 0 else 0.0):.{n}f}"
        if s.startswith("-") and float(s) == 0:  # JavaScript's toFixed writes no "-0.00"
            s = s[1:]
        return s if en else s.replace(".", ",")

    def datum(d):
        return "" if not d else d if en else f"{d[8:10]}.{d[5:7]}.{d[0:4]}"

    def zelle(wert, art, feld):
        if art == "m":
            return zahl(wert, 2)
        if art == "q":
            return zahl(wert, 3)
        if art in ("p",):
            return zahl(wert, 1)
        if art == "d":
            return datum(wert)
        if feld == "quelle":
            return QUELLEN[wert or ""][en]
        return "" if wert is None else str(wert)

    out = {}
    for name, (datei, spalten) in TABELLEN.items():
        out[name] = (datei, [s[1 + en] for s in spalten],
                     [[zelle(r.get(f), a, f) for f, _, _, a in spalten] for r in kosten.get(name, [])])
    return out


def csv_text(kopf, zeilen) -> str:
    def zelle(s):
        return '"' + s.replace('"', '""') + '"' if any(c in s for c in '";\n\r') else s
    return "﻿" + "\r\n".join(";".join(zelle(c) for c in z) for z in [kopf] + zeilen) + "\r\n"


def ifc_pruefen(ifc_pfad: str, daten: dict, kosten: dict) -> list[str]:
    """Compare the model with the file: project name, unit prices of the IFC cost schedule."""
    try:
        import ifcopenshell
    except ImportError:
        return ["--ifc: IfcOpenShell fehlt (unter Blender mit Bonsai aufrufen); Prüfung übersprungen."]
    f = ifcopenshell.open(ifc_pfad)
    meldungen = []
    projekte = f.by_type("IfcProject")
    name = projekte[0].Name if projekte else ""
    erwartet = (daten.get("modell") or {}).get("projekt") or daten.get("projekt") or ""
    if erwartet and name and name != erwartet:
        meldungen.append(f"Projekt im IFC: „{name}“, in der Datei: „{erwartet}“.")
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    try:
        from bauablauf.analyse import lv_positionen
        ifc_ep = {p["oz"]: p.get("ep") for p in lv_positionen(f)}
    except Exception as ex:  # noqa: BLE001 - only a check
        return meldungen + [f"Kostenplan nicht lesbar: {ex}"]
    for p in kosten["positionen"]:
        if p.get("quelle") == "ifc" and p.get("oz") in ifc_ep and ifc_ep[p["oz"]] is not None and abs(ifc_ep[p["oz"]] - (p.get("ep") or 0)) > 0.005:
            meldungen.append(f"OZ {p['oz']}: EP im IFC {ifc_ep[p['oz']]}, in der Datei {p['ep']}.")
    fehlend = [p["oz"] for p in kosten["positionen"] if p.get("art") == "position" and p.get("oz") not in ifc_ep]
    if fehlend:
        meldungen.append(f"{len(fehlend)} OZ der Datei fehlen im IFC-Kostenplan: {', '.join(fehlend[:8])}")
    return meldungen


def schreiben(datei: str | Path, ordner: str | Path, sprache: str = "de", ifc: str | None = None) -> dict:
    """Write the eight CSV files; returns {"dateien": [...], "meldungen": [...], "stichtag", "summen"}."""
    daten = json.loads(Path(datei).read_text(encoding="utf-8-sig"))
    kosten = kosten_aus(daten)
    ordner = Path(ordner)
    ordner.mkdir(parents=True, exist_ok=True)
    praefix = (daten.get("modell") or {}).get("ifc", "") or ""
    praefix = Path(praefix).stem + "_" if praefix else ""
    dateien = []
    for name, (dateiname, kopf, zeilen) in tabellen(kosten, sprache).items():
        p = ordner / f"{praefix}{dateiname}.csv"
        p.write_bytes(csv_text(kopf, zeilen).encode("utf-8"))
        dateien.append(str(p))
    meldungen = ifc_pruefen(ifc, daten, kosten) if ifc else []
    return {"dateien": dateien, "meldungen": meldungen, "stichtag": kosten.get("stichtag"), "summen": kosten.get("summen")}


def main(argv: list[str]) -> int:
    opt = {a.split("=", 1)[0][2:]: a.split("=", 1)[1] for a in argv if a.startswith("--") and "=" in a}
    pos = [a for a in argv if not a.startswith("--")]
    if len(pos) < 2:
        print(__doc__)
        return 2
    try:
        r = schreiben(pos[0], pos[1], opt.get("sprache", "de"), opt.get("ifc"))
    except (ValueError, OSError, KeyError) as ex:
        print(f"Fehler: {ex}")
        return 1
    s = r["summen"] or {}
    print(f"Tabellen zum Stichtag {r['stichtag']}: {len(r['dateien'])} CSV-Dateien in {pos[1]}")
    print(f"  Gesamtwert {s.get('wert')} · geplant {s.get('pv')} · erbracht {s.get('ev')} · Ist-Kosten {s.get('ac')}")
    for m in r["meldungen"]:
        print("  Hinweis:", m)
    return 0


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    code = main(args)
    if "bpy" not in sys.modules:
        sys.exit(code)
    elif code:  # under Blender (--python-exit-code 1): the add-on sees the failure
        raise RuntimeError("tabellen.py: keine Tabellen geschrieben (siehe oben)")
