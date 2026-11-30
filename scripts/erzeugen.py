"""Generate a demo into demo/<projekt>/: IFC model, GAEB X83/X84 per lot, quantity list, cash flow, report,
room list and door list (when the model has rooms, and doors linked to rooms).

Runs with any Python that has IfcOpenShell 0.9 (``pip install ifcopenshell``),
or with Blender's Python once Bonsai is installed:

    blender -b --python scripts/erzeugen.py -- buerohaus
    blender -b --python scripts/erzeugen.py -- werkhof
"""

import csv
import importlib
import sys
import time
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from bauablauf import bericht, kosten_zeit, lv, raumbuch, terminplan  # noqa: E402


def main(name: str) -> None:
    P = importlib.import_module(f"bauablauf.projekte.{name}")
    out = ROOT / "demo" / name
    out.mkdir(parents=True, exist_ok=True)
    t0 = time.time()

    f = P.build()
    print(f"Modell: {len(f.by_type('IfcElement')) - len(f.by_type('IfcOpeningElement'))} Bauteile, {len(f.by_type('IfcSpace'))} Räume ({time.time() - t0:.0f} s)")
    positionen = lv.positionen(f, P)
    lv.zuordnung_schreiben(f, positionen)
    lv.kostenplaene_schreiben(f, positionen, P)
    plan = terminplan.termine(P)
    terminplan.schreiben(f, plan, P)
    for meldung in terminplan.pruefen(f, P):
        print(f"  Terminplan: {meldung}")
    f.write(str(out / f"{P.DATEINAME}.ifc"))

    stand = date(2026, 10, 28)
    for los_key, los in P.LOSE.items():
        kurz = getattr(P, "LOS_KURZ", {}).get(los_key, f"Los{los_key}")
        stamm = P.DATEINAME if len(P.LOSE) == 1 else f"{P.DATEINAME}_Los{los_key}_{kurz}"
        # a project may name its GAEB files itself (Ziegelhof: the names scripts/kosten.py gives the X83)
        x83, x84 = ((P.gaeb_datei(los_key, "83"), P.gaeb_datei(los_key, "84")) if hasattr(P, "gaeb_datei")
                    else (f"{stamm}_LV.X83", f"{stamm}_Angebot.X84"))
        (out / x83).write_bytes(lv.gaeb(positionen, "83", stand, P, los_key))
        (out / x84).write_bytes(lv.gaeb(positionen, "84", stand, P, los_key))
    (out / f"{P.DATEINAME}_Mengen.csv").write_text(lv.mengenliste_csv(positionen), encoding="utf-8-sig")
    if f.by_type("IfcSpace"):  # room list in LV Studio's Raumliste layout
        (out / f"{P.DATEINAME}_Raumliste.csv").write_text(raumbuch.raumliste_csv(f), encoding="utf-8-sig")
    if any(raumbuch.tuer_raeume(d) for d in f.by_type("IfcDoor")):  # door list, when doors are linked to rooms
        (out / f"{P.DATEINAME}_Tuerliste.csv").write_text(raumbuch.tuerliste_csv(f), encoding="utf-8-sig")

    wochen = kosten_zeit.je_woche(f, positionen, plan)
    gewerke = kosten_zeit.gewerke(P)
    with open(out / f"{P.DATEINAME}_Mittelabfluss.csv", "w", newline="", encoding="utf-8-sig") as fh:
        w = csv.writer(fh, delimiter=";")
        w.writerow(["Woche", "Montag", *gewerke, "Summe", "Kumuliert"])
        for r in wochen:
            w.writerow([r["woche"], r["montag"].isoformat(),
                        *[f'{r["je_gewerk"].get(g, 0):.2f}'.replace(".", ",") for g in gewerke],
                        f'{r["summe"]:.2f}'.replace(".", ","), f'{r["kumuliert"]:.2f}'.replace(".", ",")])

    abschnitte = kosten_zeit.je_abschnitt_und_kg(positionen)
    (out / f"{P.DATEINAME}_Bericht.html").write_text(
        bericht.html(P, positionen, plan, wochen, gewerke, abschnitte), encoding="utf-8"
    )

    netto = sum(p.gesamtpreis for p in positionen)
    print(f"{P.PROJEKT_NAME}: {len(positionen)} Positionen in {len(P.LOSE)} Los(en), netto {netto:,.2f} EUR")
    for p in positionen:
        print(f"  {p.position.oz}  {p.menge:>10.3f} {p.position.einheit:<3} KG {p.position.kg}  {p.position.kurztext}")
    print(f"  {len(plan)} Vorgänge, {min(t.start for t in plan.values())} – {max(t.ende for t in plan.values())}")
    for ba, werte in abschnitte.items():
        print(f"  {ba}: " + ", ".join(f"KG {k} {v:,.0f}" for k, v in sorted(werte.items())))
    print(f"Dateien in {out} ({time.time() - t0:.0f} s)")


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    main(args[0] if args else "werkhof")
