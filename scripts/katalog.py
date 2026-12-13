"""One German page on the catalogue for one analysed model: Vergabeeinheit → building element types
(KG, unit, work step, output rate) with the number of elements per row, the work steps with their
predecessors, the elements with low confidence and the elements no row matched.

    python scripts/katalog.py -- PROJEKT-ANALYSE.json OUT.html
    (or blender -b --python scripts/katalog.py -- …; it needs no ifcopenshell)

PROJEKT-ANALYSE.json is the output of scripts/analyse.py. An analysis made before the catalogue
(without `art`) shows the catalogue only.
"""

import html
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from bauablauf import katalog  # noqa: E402

CSS = """
body{font:14px/1.45 system-ui,Segoe UI,sans-serif;margin:24px auto;max-width:1180px;padding:0 16px;color:#1d232b}
h1{font-size:22px;margin:0 0 4px}h2{font-size:17px;margin:28px 0 8px;border-bottom:1px solid #d7dce2;padding-bottom:4px}
p.klein,td.klein{color:#5b6573;font-size:12px}
table{border-collapse:collapse;width:100%;margin:6px 0 14px}th,td{text-align:left;padding:4px 8px;border-bottom:1px solid #e6e9ee;vertical-align:top}
th{background:#f3f5f8;font-weight:600}td.n{text-align:right;font-variant-numeric:tabular-nums}
tr.ve td{background:#eef3fa;font-weight:600}tr.leer td{color:#8a93a0}
.annahme{color:#9a5b00;font-size:12px}.neu{color:#0b6b3a;font-size:12px}
.kennzahlen{display:flex;gap:24px;flex-wrap:wrap;margin:12px 0}.kennzahlen div{background:#f3f5f8;padding:8px 12px;border-radius:6px}
.kennzahlen b{display:block;font-size:20px}
"""


def e(s) -> str:
    return html.escape(str(s))


def annahmen() -> tuple[set, set, set]:
    """Row ids, Vergabeeinheit keys and steps marked ANNAHME in katalog.py and gewerke.py (read from their source)."""
    text = (ROOT / "bauablauf" / "katalog.py").read_text(encoding="utf-8")
    arten = set(re.findall(r'_art\("([^"]+)"[^\n]*# ANNAHME', text))
    ves = set(re.findall(r'^\s*"(\w+)": \([^\n]*# ANNAHME', text, re.M))
    text = (ROOT / "bauablauf" / "gewerke.py").read_text(encoding="utf-8")
    stufen = set(re.findall(r'^\s*_(?:stufe|gewerk)\("([^"]+)", [^\n]*# ANNAHME', text, re.M))
    return arten, ves, stufen


def seite(analyse: dict) -> str:
    elemente = analyse.get("elemente", [])
    mit_art = [el for el in elemente if el.get("art")]
    anzahl = Counter(el["art"] for el in mit_art)
    menge = defaultdict(float)
    for el in mit_art:
        menge[el["art"]] += el.get("menge") or 0
    a_arten, a_ves, a_stufen = annahmen()
    projekt = analyse.get("projekt", "Projekt")
    teile = [f"<!DOCTYPE html><html lang='de'><head><meta charset='utf-8'><title>Katalog – {e(projekt)}</title>"
             f"<style>{CSS}</style></head><body>",
             f"<h1>Katalog der Bauteilarten – {e(projekt)}</h1>",
             "<p class='klein'>Je Vergabeeinheit (VOB/C) die Bauteilarten mit Kostengruppe (DIN 276:2018-12), Einheit, "
             "Arbeitsstufe und Leistung je Kolonne und Arbeitstag. Die Zuordnung der Bauteile aus dem IFC geschieht "
             "über Regeln (Klasse, vordefinierter Typ, Wörter in Name, Typ und Material), ohne LV. "
             "<span class='annahme'>ANNAHME</span> = aus dem Gedächtnis oder als Demo-Wert gesetzt, bitte prüfen.</p>"]
    if elemente:
        ersatz = [el for el in mit_art if "keine Zeile passt" in el.get("art_grund", "")]
        niedrig = [el for el in mit_art if el.get("art_sicherheit") == "niedrig"]
        ves = {el["ve"] for el in mit_art}
        teile.append("<div class='kennzahlen'>"
                     f"<div><b>{len(elemente)}</b>Bauteile</div><div><b>{len(ves)}</b>Vergabeeinheiten im Modell</div>"
                     f"<div><b>{len(anzahl)}</b>Bauteilarten im Modell</div><div><b>{len(niedrig)}</b>mit niedriger Sicherheit</div>"
                     f"<div><b>{len(ersatz)}</b>ohne passende Zeile</div>"
                     + (f"<div><b>{len(elemente) - len(mit_art)}</b>ohne Bauteilart (alte Analyse)</div>"
                        if len(mit_art) < len(elemente) else "") + "</div>")

    teile.append("<h2>Vergabeeinheiten und Bauteilarten</h2><table><tr><th>Bauteilart</th><th>ID</th><th>KG</th>"
                 "<th>Einheit</th><th>Arbeitsstufe</th><th class='n'>Leistung</th><th class='n'>Bauteile</th>"
                 "<th class='n'>Menge</th></tr>")
    nach_ve = defaultdict(list)
    for art in katalog.ARTEN:
        nach_ve[art["ve"]].append(art)
    for ve, (din, name) in katalog.VERGABEEINHEITEN.items():
        arten = nach_ve.get(ve, [])
        n_ve = sum(anzahl[a["id"]] for a in arten)
        marke = " <span class='annahme'>ANNAHME</span>" if ve in a_ves else ""
        teile.append(f"<tr class='ve'><td colspan='6'>{e(din)} {e(name)}{marke}</td><td class='n'>{n_ve or ''}</td><td></td></tr>")
        if not arten:
            teile.append("<tr class='leer'><td colspan='8'>keine Bauteilart (nur Ersatz)</td></tr>")
        for a in arten:
            n = anzahl[a["id"]]
            m = f"{menge[a['id']]:,.1f}".replace(",", " ").replace(".", ",") if n else ""
            marke = " <span class='annahme'>ANNAHME</span>" if a["id"] in a_arten else ""
            ohne = "" if a["regel"] else " <span class='klein'>(keine IFC-Regel)</span>"
            teile.append(f"<tr class='{'' if n or not elemente else 'leer'}'><td>{e(a['name'])}{marke}{ohne}</td>"
                         f"<td class='klein'>{e(a['id'])}</td><td>{e(a['kg'])}</td><td>{e(a['einheit'])}</td>"
                         f"<td>{e(a['stufe'])}</td><td class='n'>{e(str(a['leistung']).replace('.', ','))} {e(a['einheit'])}/AT</td>"
                         f"<td class='n'>{n or ''}</td>"
                         f"<td class='n'>{m}</td></tr>")
    teile.append("</table>")

    teile.append("<h2>Arbeitsstufen und Vorgänger</h2><p class='klein'>Vorgänger auf demselben Abschnitt und Geschoss; "
                 "„n Geschosse darüber“: im selben Abschnitt n Geschosse höher, höchstens im obersten, das ihn hat. "
                 "Die 17 Gewerke von heute bleiben Stufen mit ihren Vorgängern; neue Stufen und jeder neue Vorgänger "
                 "sind Annahmen.</p><table><tr><th>#</th><th>Arbeitsstufe</th><th>Vorgänger</th><th class='n'>Bauteile</th></tr>")
    je_stufe = Counter(katalog.ART[el["art"]]["stufe"] for el in mit_art if el["art"] in katalog.ART)
    for i, s in enumerate(katalog.stufen_json(), 1):
        marke = (" <span class='neu'>neu</span>" if s.get("neu") else "") + \
                (" <span class='annahme'>ANNAHME</span>" if s["name"] in a_stufen else "")
        teile.append(f"<tr><td class='n'>{i}</td><td>{e(s['name'])}{marke}</td><td>{e(', '.join(s['nach'] + [f'{v} ({n} Geschosse darüber)' for v, n in s.get('darueber', {}).items()]) or '–')}</td>"
                     f"<td class='n'>{je_stufe[s['name']] or ''}</td></tr>")
    teile.append("</table>")

    def liste(titel, erklaerung, auswahl):
        teile.append(f"<h2>{e(titel)} ({len(auswahl)})</h2><p class='klein'>{e(erklaerung)}</p>")
        if not auswahl:
            teile.append("<p>keine</p>")
            return
        gruppen = Counter((el["klasse"] + (f".{el['typ']}" if el.get("typ") else ""), re.sub(r"\d+([.,]\d+)?", "#", el["name"]),
                           el["gewerk"], el["art"], el.get("art_grund", "")) for el in auswahl)
        teile.append("<table><tr><th>Klasse</th><th>Bauteil (Ziffern als #)</th><th>Gewerk heute</th><th>Bauteilart</th>"
                     "<th>Grund</th><th class='n'>Anzahl</th></tr>")
        for (kl, name, gew, art, grund), n in sorted(gruppen.items(), key=lambda kv: -kv[1]):
            teile.append(f"<tr><td>{e(kl)}</td><td>{e(name)}</td><td>{e(gew)}</td><td>{e(art)}</td>"
                         f"<td class='klein'>{e(grund)}</td><td class='n'>{n}</td></tr>")
        teile.append("</table>")

    if elemente:
        liste("Bauteile ohne passende Zeile", "Nur über das Gewerk von heute zugeordnet (Ersatzzeile).",
              [el for el in mit_art if "keine Zeile passt" in el.get("art_grund", "")])
        liste("Bauteile mit niedriger Sicherheit", "Die Bauteilart ist geraten: Ersatzzeile, oder die Klasse "
              "(z. B. IfcBuildingElementProxy) sagt wenig und kein Wort im Namen hilft.",
              [el for el in mit_art if el.get("art_sicherheit") == "niedrig"])
    teile.append("<p class='klein'>Erzeugt von scripts/katalog.py aus bauablauf/katalog.py. Gerüst hat kein Bauteil "
                 "im Modell (Zusatzvorgang). Die Kostengruppe eines Bauteils kommt weiter aus der Analyse.</p></body></html>")
    return "\n".join(teile)


def main(ein: str, aus: str) -> None:
    analyse = json.loads(Path(ein).read_text(encoding="utf-8"))
    Path(aus).write_text(seite(analyse), encoding="utf-8")
    print(f"{aus}: Katalog für {analyse.get('projekt')}, {len(analyse.get('elemente', []))} Bauteile")


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    main(args[0], args[1])
