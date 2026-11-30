"""LV, Kostenberechnung and mapping position → cost group of a demo project, as a page for gate 4.

    blender -b --python scripts/kosten.py -- ziegelhof demo/ziegelhof

Reads ``<folder>/<DATEINAME>.ifc`` and ``bauablauf/projekte/<projekt>/lv.py`` (``LOSE``, ``POSITIONEN``,
``KOSTENBERECHNUNG``, ``KG_NAMEN``, ``GEMISCHT``, ``LOS_KURZ``) and writes into the folder:

- ``<DATEINAME>_Kosten.html``: one page, German, no network: Kostenberechnung per cost group,
  the LVs per Los, the mapping position → cost group, and the comparison per cost group;
- the same tables as CSV (``;``, utf-8-sig, decimal comma): ``_Kostenberechnung``, ``_LV``,
  ``_Zuordnung``, ``_Vergleich``;
- one GAEB X83 per Los (``<DATEINAME>_LV_<Los>_<Kurz>.X83``) with ``bauablauf.lv.gaeb``.

Runs in Blender's Python because it needs IfcOpenShell. All prices and cost values are demo values.

Comparison per cost group: a position whose elements carry several cost groups (``GEMISCHT``) is
split by the cost group of its elements, in proportion to their quantity; every other position
counts fully in its own cost group (derived positions such as the scaffold too).
"""

import html
import importlib
import sys
from collections import defaultdict
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import ifcopenshell  # noqa: E402
import ifcopenshell.util.classification  # noqa: E402
import ifcopenshell.util.element  # noqa: E402

from bauablauf.lv import _basismenge, gaeb, positionen  # noqa: E402
from bauablauf.modell import PSET_BAUTEIL, elemente  # noqa: E402

DATUM = date(2026, 11, 26)


# --- numbers ---------------------------------------------------------------------


def zahl(x: float, stellen: int = 2) -> str:
    """German number: 1.234,56"""
    s = f"{x:,.{stellen}f}"
    return s.replace(",", " ").replace(".", ",").replace(" ", ".")


def eur(x: float) -> str:
    return zahl(x, 2)


def prozent(x: float | None) -> str:
    return "" if x is None else zahl(x, 1) + " %"


def kg_von(element) -> str:
    refs = ifcopenshell.util.classification.get_references(element)
    return ",".join(sorted((r.Identification or r.ItemReference or "") for r in refs)) or "–"


def ebene(kg: str, n: int) -> str:
    """Cost group of level n (1 or 2) above `kg`: 353 → 300 / 350."""
    return kg[:n] + "0" * (3 - n)


# --- reading -------------------------------------------------------------------------


def lesen(projekt: str, ordner: Path):
    paket = importlib.import_module(f"bauablauf.projekte.{projekt}")
    P = importlib.import_module(f"bauablauf.projekte.{projekt}.lv")
    ifc = ordner / f"{paket.DATEINAME}.ifc"
    f = ifcopenshell.open(str(ifc))
    lv = positionen(f, P)

    alle_schluessel = set()
    for e in f.by_type("IfcElement"):
        p = ifcopenshell.util.element.get_pset(e, PSET_BAUTEIL)
        if p and "Bauteilschluessel" in p:
            alle_schluessel.add(p["Bauteilschluessel"])
    benutzt = {a.bauteil for pos in P.POSITIONEN for a in pos.anteile}
    ohne_position = sorted(alle_schluessel - benutzt)

    # positions: amount per element cost group
    zeilen = []
    for lp in lv:
        pos = lp.position
        je_kg = defaultdict(float)
        for b in lp.beitraege:
            je_kg[kg_von(b.element)] += b.menge
        gemischt = len(je_kg) > 1 and pos.kg in je_kg
        abgeleitet = pos.kg not in je_kg
        if gemischt:
            anteil_kg = {kg: lp.gesamtpreis * m / lp.menge for kg, m in je_kg.items()} if lp.menge else {}
        else:
            anteil_kg = {pos.kg: lp.gesamtpreis}
        zeilen.append(dict(lp=lp, je_kg=dict(je_kg), gemischt=gemischt, abgeleitet=abgeleitet, anteil_kg=anteil_kg))

    # Kostenberechnung
    kb = []
    for kw in P.KOSTENBERECHNUNG:
        menge, herkunft = 0.0, []
        for a in kw.bezug:
            els = elemente(f, a.bauteil)
            eigene = [e for e in els if kg_von(e) == kw.kg]
            if eigene:
                els = eigene
            teil = sum(_basismenge(e, a.menge)[0] for e in els) * a.faktor
            menge += teil
            filt = f" (KG {kw.kg})" if eigene and len(eigene) < len(elemente(f, a.bauteil)) else ""
            herkunft.append(f"{a.bauteil}{filt}.{a.menge}{'' if a.faktor == 1 else f' × {a.faktor:g}'}")
        if not menge:
            raise ValueError(f"KG {kw.kg}: Bezugsmenge 0")
        kb.append(dict(kw=kw, menge=round(menge, 3), herkunft=", ".join(herkunft),
                       betrag=round(menge, 3) * kw.kennwert))
    return paket, P, lv, zeilen, kb, ohne_position


# --- comparison ------------------------------------------------------------------------


def vergleich(P, zeilen, kb):
    kb_kg = {z["kw"].kg: z["betrag"] for z in kb}
    lv_kg = defaultdict(float)
    for z in zeilen:
        for kg, betrag in z["anteil_kg"].items():
            lv_kg[kg] += betrag
    kgs = sorted(set(kb_kg) | set(lv_kg))
    reihen = []  # (level, kg, kb, lv)

    def summe(d, pred):
        return sum(v for k, v in d.items() if pred(k))

    for l1 in sorted({ebene(k, 1) for k in kgs}):
        for l2 in sorted({ebene(k, 2) for k in kgs if ebene(k, 1) == l1}):
            for k in (k for k in kgs if ebene(k, 2) == l2):
                reihen.append((3, k, kb_kg.get(k, 0.0), lv_kg.get(k, 0.0)))
            reihen.append((2, l2, summe(kb_kg, lambda k: ebene(k, 2) == l2), summe(lv_kg, lambda k: ebene(k, 2) == l2)))
        reihen.append((1, l1, summe(kb_kg, lambda k: ebene(k, 1) == l1), summe(lv_kg, lambda k: ebene(k, 1) == l1)))
    reihen.append((0, "Summe", sum(kb_kg.values()), sum(lv_kg.values())))
    return reihen


def differenz(kb_wert, lv_wert):
    d = lv_wert - kb_wert
    return d, (d / kb_wert * 100 if kb_wert else None)


# --- output ------------------------------------------------------------------------------

CSS = """
body{font:14px/1.4 "Segoe UI",Arial,sans-serif;margin:24px 32px;color:#1d1d1f;max-width:1320px}
h1{font-size:22px;margin:0 0 4px} h2{font-size:18px;margin:32px 0 6px;border-bottom:2px solid #333}
h3{font-size:15px;margin:20px 0 4px}
.demo{background:#fff3cd;border:1px solid #e0c060;padding:8px 12px;margin:10px 0;font-weight:600}
.kopf p,.kopf li{margin:3px 0} .klein{font-size:12px;color:#555}
table{border-collapse:collapse;width:100%;margin:6px 0 12px;font-size:13px}
th,td{border-bottom:1px solid #ddd;padding:3px 6px;vertical-align:top;text-align:left}
th{background:#f0f0f0;position:sticky;top:0}
td.z,th.z{text-align:right;white-space:nowrap}
tr.e2 td{background:#eef2f7;font-weight:600} tr.e1 td{background:#dde5ef;font-weight:700}
tr.e0 td{background:#c9d5e4;font-weight:700} tr.titel td{background:#f6f6f6;font-weight:600}
.lang{display:block;font-size:12px;color:#555}
.warn{color:#9a5b00} .neg{color:#a00000} .pos{color:#1d6b2a}
"""


def h(s) -> str:
    return html.escape(str(s))


def seite(paket, P, lv, zeilen, kb, ohne_position, reihen) -> str:
    kgname = P.KG_NAMEN
    teile = []
    a = teile.append
    gesamt_kb = sum(z["betrag"] for z in kb)
    gesamt_lv = sum(z["lp"].gesamtpreis for z in zeilen)
    a(f"<!DOCTYPE html><html lang='de'><head><meta charset='utf-8'><title>{h(paket.PROJEKT_NAME)} – Kosten und LV</title>"
      f"<style>{CSS}</style></head><body>")
    a(f"<h1>{h(paket.PROJEKT_NAME)}: Kostenberechnung, Leistungsverzeichnisse, Zuordnung</h1>")
    a("<div class='demo'>Entwurf für Gate 4. Alle Einheitspreise und Kostenkennwerte sind Demo-Werte: "
      "erfunden, in der Größenordnung plausibel, aus keinem Baupreisindex und keiner echten Ausschreibung.</div>")
    a("<div class='kopf'>")
    a(f"<p>Stand {DATUM.strftime('%d.%m.%Y')}. Alle Mengen kommen aus dem Modell <code>{h(paket.DATEINAME)}.ifc</code> "
      "(Basismengen je Bauteilschlüssel); die Daten stehen in <code>bauablauf/projekte/ziegelhof/lv.py</code>, "
      "eine Zeile je Position bzw. Kostengruppe. Beträge netto in €.</p>")
    a(f"<p>{len(P.LOSE)} Lose, {len(lv)} Positionen. Kostenberechnung KG 300 + 400: <b>{eur(gesamt_kb)} €</b>; "
      f"Summe der LV-Positionen: <b>{eur(gesamt_lv)} €</b>; Differenz {eur(gesamt_lv - gesamt_kb)} € "
      f"({prozent((gesamt_lv - gesamt_kb) / gesamt_kb * 100)}).</p>")
    a("<p><b>Zu entscheiden:</b></p><ol>"
      "<li>Texte, Aufteilung in Positionen und Einheitspreise der LVs (Abschnitt 2) korrigieren.</li>"
      "<li>Bezugseinheiten, Ermittlung und Kostenkennwerte der Kostenberechnung (Abschnitt 1) korrigieren.</li>"
      "<li>Zuordnung Position → Kostengruppe prüfen, vor allem die markierten gemischten Positionen (Abschnitt 3).</li>"
      "<li>Soll die App die Kostenberechnung zeigen (neue Funktion, keine Demodaten)?</li></ol>")
    if ohne_position:
        a(f"<p class='warn'>Bauteilschlüssel ohne Position: {h(', '.join(ohne_position))}</p>")
    else:
        a("<p>Jeder Bauteilschlüssel des Modells geht in mindestens eine Position ein.</p>")
    a("<p class='klein'>Inhalt: 1 Kostenberechnung · 2 Leistungsverzeichnisse · 3 Zuordnung · "
      "4 Vergleich Kostenberechnung – LV</p></div>")

    # 1 Kostenberechnung
    a("<h2>1 Kostenberechnung nach DIN 276 (3. Ebene)</h2>")
    a("<p class='klein'>Bezugsmenge aus dem Modell. Regel: Hat ein Schlüssel Elemente in dieser Kostengruppe, "
      "zählen nur diese (z. B. Estrich mit KG 324 = Untergeschoss); sonst zählt der Schlüssel ganz.</p>")
    a("<table><tr><th>KG</th><th>Bezeichnung</th><th class='z'>Bezugsmenge</th><th>Einheit</th>"
      "<th>Ermittlung (Schlüssel.Basismenge)</th><th class='z'>Kennwert €/Einheit</th><th class='z'>Kosten €</th></tr>")
    kb_kg = {z["kw"].kg: z for z in kb}
    for stufe, kg, kb_wert, _ in reihen:
        if stufe == 3 and kg in kb_kg:
            z = kb_kg[kg]
            kw = z["kw"]
            a(f"<tr><td>{kg}</td><td>{h(kgname.get(kg, ''))}</td><td class='z'>{zahl(z['menge'])}</td>"
              f"<td>{h(kw.einheit)}</td><td>{h(kw.ermittlung)}<span class='lang'>{h(z['herkunft'])}</span></td>"
              f"<td class='z'>{eur(kw.kennwert)}</td><td class='z'>{eur(z['betrag'])}</td></tr>")
        elif stufe in (1, 2, 0):
            name = "Summe KG 300 + 400" if stufe == 0 else f"KG {kg} {kgname.get(kg, '')}"
            a(f"<tr class='e{stufe}'><td colspan='6'>{h(name)}</td><td class='z'>{eur(kb_wert)}</td></tr>")
    a("</table>")

    # 2 LVs
    a("<h2>2 Leistungsverzeichnisse je Vergabeeinheit</h2>")
    a("<p class='klein'>OZ = Los.Titel.Position. Unter dem Kurztext der Langtext. Mengen gerundet auf drei Stellen, "
      "Gesamtpreis = Menge × Einheitspreis.</p>")
    for los_key, los in P.LOSE.items():
        pos_los = [z for z in zeilen if z["lp"].position.los == los_key]
        summe = sum(z["lp"].gesamtpreis for z in pos_los)
        a(f"<h3>Los {los_key} {h(los.name)} — {eur(summe)} €</h3>")
        a("<table><tr><th>OZ</th><th>Kurztext / Langtext</th><th>Einheit</th><th class='z'>Menge</th>"
          "<th class='z'>EP €</th><th class='z'>GP €</th><th>KG</th></tr>")
        for t_key, t_name in los.titel.items():
            pos_t = [z for z in pos_los if z["lp"].position.titel == t_key]
            a(f"<tr class='titel'><td>{los_key}.{t_key}</td><td colspan='4'>{h(t_name)}</td>"
              f"<td class='z'>{eur(sum(z['lp'].gesamtpreis for z in pos_t))}</td><td></td></tr>")
            for z in pos_t:
                lp = z["lp"]
                p = lp.position
                a(f"<tr><td>{p.oz}</td><td>{h(p.kurztext)}<span class='lang'>{h(p.langtext)}</span></td>"
                  f"<td>{h(p.einheit)}</td><td class='z'>{zahl(lp.menge, 3)}</td><td class='z'>{eur(p.einheitspreis)}</td>"
                  f"<td class='z'>{eur(lp.gesamtpreis)}</td><td>{p.kg}</td></tr>")
        a(f"<tr class='e1'><td colspan='5'>Summe Los {los_key}</td><td class='z'>{eur(summe)}</td><td></td></tr></table>")

    # 3 Zuordnung
    a("<h2>3 Zuordnung Position → Kostengruppe</h2>")
    a("<p class='klein'>Jede Position hat eine Kostengruppe. <span class='warn'>Gemischt</span>: die Elemente des "
      "Schlüssels tragen zwei Kostengruppen; die Position bleibt in ihrer Kostengruppe, im Vergleich (4) wird sie nach den "
      "Elementen aufgeteilt. Abgeleitet: die Position hat keine eigenen Elemente, die Menge kommt von anderen "
      "Schlüsseln.</p>")
    a("<table><tr><th>OZ</th><th>Kurztext</th><th>KG</th><th>Menge aus (Schlüssel.Basismenge × Faktor)</th>"
      "<th class='z'>GP €</th><th>Hinweis</th></tr>")
    for z in zeilen:
        lp = z["lp"]
        p = lp.position
        quelle = ", ".join(f"{x.bauteil}.{x.menge}{'' if x.faktor == 1 else f' × {x.faktor:g}'}" for x in p.anteile)
        hinweis = ""
        if z["gemischt"]:
            teile_kg = "; ".join(f"KG {k}: {zahl(m, 3)} {p.einheit} = {eur(z['anteil_kg'][k])} €"
                                 for k, m in sorted(z["je_kg"].items()))
            grund = next((P.GEMISCHT[x.bauteil] for x in p.anteile if x.bauteil in P.GEMISCHT), "")
            hinweis = f"<span class='warn'>gemischt ({h(grund)}): {h(teile_kg)}</span>"
        elif z["abgeleitet"]:
            hinweis = f"abgeleitet, Elemente in KG {h(', '.join(sorted(z['je_kg'])))}"
        a(f"<tr><td>{p.oz}</td><td>{h(p.kurztext)}</td><td>{p.kg} {h(kgname.get(p.kg, ''))}</td>"
          f"<td>{h(quelle)}</td><td class='z'>{eur(lp.gesamtpreis)}</td><td>{hinweis}</td></tr>")
    a("</table>")

    # 4 Vergleich
    a("<h2>4 Vergleich Kostenberechnung – LV je Kostengruppe</h2>")
    a("<p class='klein'>Differenz = LV − Kostenberechnung; positiv heißt: die LV-Positionen sind teurer als der "
      "Kennwert. Gemischte Positionen nach den Kostengruppen ihrer Elemente aufgeteilt.</p>")
    a("<table><tr><th>KG</th><th>Bezeichnung</th><th class='z'>Kostenberechnung €</th><th class='z'>LV €</th>"
      "<th class='z'>Differenz €</th><th class='z'>Differenz %</th></tr>")
    for stufe, kg, kb_wert, lv_wert in reihen:
        d, pz = differenz(kb_wert, lv_wert)
        cls = "neg" if d > 0 else "pos"
        name = "Summe KG 300 + 400" if stufe == 0 else kgname.get(kg, "")
        a(f"<tr class='e{stufe}'><td>{'' if stufe == 0 else kg}</td><td>{h(name)}</td><td class='z'>{eur(kb_wert)}</td>"
          f"<td class='z'>{eur(lv_wert)}</td><td class='z {cls}'>{eur(d)}</td><td class='z {cls}'>{prozent(pz)}</td></tr>")
    a("</table>")
    a("<p class='klein'>Erzeugt von <code>scripts/kosten.py</code> aus dem Modell und "
      "<code>lv.py</code>. Demo-Werte, kein Angebot, keine Kostenberechnung eines echten Projekts.</p>")
    a("</body></html>")
    return "\n".join(teile)


def csv_schreiben(pfad: Path, kopf: list[str], reihen: list[list]) -> None:
    def zelle(v):
        if isinstance(v, float):
            return f"{v:.3f}".replace(".", ",")
        return str(v).replace(";", ",").replace("\n", " ")
    text = "\r\n".join(";".join(zelle(v) for v in r) for r in [kopf, *reihen]) + "\r\n"
    pfad.write_text(text, encoding="utf-8-sig", newline="")


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if len(args) < 2:
        raise SystemExit("Aufruf: blender -b --python scripts/kosten.py -- PROJEKT ORDNER")
    projekt, ordner = args[0], Path(args[1])
    paket, P, lv, zeilen, kb, ohne_position = lesen(projekt, ordner)
    reihen = vergleich(P, zeilen, kb)
    name = paket.DATEINAME

    (ordner / f"{name}_Kosten.html").write_text(seite(paket, P, lv, zeilen, kb, ohne_position, reihen),
                                                encoding="utf-8")
    csv_schreiben(ordner / f"{name}_Kostenberechnung.csv",
                  ["KG", "Bezeichnung", "Bezugsmenge", "Einheit", "Ermittlung", "Schluessel", "Kennwert", "Kosten"],
                  [[z["kw"].kg, P.KG_NAMEN.get(z["kw"].kg, ""), z["menge"], z["kw"].einheit, z["kw"].ermittlung,
                    z["herkunft"], float(z["kw"].kennwert), float(z["betrag"])] for z in kb])
    csv_schreiben(ordner / f"{name}_LV.csv",
                  ["Los", "Losname", "OZ", "Kurztext", "Langtext", "Einheit", "Menge", "EP", "GP", "KG"],
                  [[z["lp"].position.los, P.LOSE[z["lp"].position.los].name, z["lp"].position.oz,
                    z["lp"].position.kurztext, z["lp"].position.langtext, z["lp"].position.einheit,
                    z["lp"].menge, float(z["lp"].position.einheitspreis), float(z["lp"].gesamtpreis),
                    z["lp"].position.kg] for z in zeilen])
    csv_schreiben(ordner / f"{name}_Zuordnung.csv",
                  ["OZ", "Kurztext", "KG", "Menge_aus", "GP", "Gemischt", "Abgeleitet", "KG_der_Elemente"],
                  [[z["lp"].position.oz, z["lp"].position.kurztext, z["lp"].position.kg,
                    ", ".join(f"{x.bauteil}.{x.menge}{'' if x.faktor == 1 else f' x {x.faktor:g}'}"
                              for x in z["lp"].position.anteile),
                    float(z["lp"].gesamtpreis), "ja" if z["gemischt"] else "", "ja" if z["abgeleitet"] else "",
                    " / ".join(f"{k}: {v:.3f}".replace(".", ",") for k, v in sorted(z["je_kg"].items()))]
                   for z in zeilen])
    csv_schreiben(ordner / f"{name}_Vergleich.csv",
                  ["Ebene", "KG", "Bezeichnung", "Kostenberechnung", "LV", "Differenz", "Differenz_Prozent"],
                  [[stufe, kg, P.KG_NAMEN.get(kg, ""), float(k), float(v), *[
                      ("" if x is None else float(x)) for x in differenz(k, v)]]
                   for stufe, kg, k, v in reihen])

    geschrieben = 0
    for los_key in P.LOSE:
        daten = gaeb(lv, "83", DATUM, P, los_key)
        (ordner / f"{name}_LV_{los_key}_{P.LOS_KURZ[los_key]}.X83").write_bytes(daten)
        geschrieben += 1

    print(f"[kosten] {len(P.LOSE)} Lose, {len(lv)} Positionen, {geschrieben} X83; "
          f"Schlüssel ohne Position: {ohne_position or 'keine'}")
    print(f"[kosten] Kostenberechnung {eur(sum(z['betrag'] for z in kb))} €, "
          f"LV {eur(sum(z['lp'].gesamtpreis for z in zeilen))} €")
    for stufe, kg, k, v in reihen:
        if stufe in (0, 1):
            print(f"[kosten]   {kg}: KB {eur(k)}  LV {eur(v)}")
    diffs = sorted((r for r in reihen if r[0] == 3), key=lambda r: -abs(r[3] - r[2]))[:8]
    for _, kg, k, v in diffs:
        d, pz = differenz(k, v)
        print(f"[kosten]   diff {kg}: KB {eur(k)} LV {eur(v)} = {eur(d)} ({prozent(pz)})")


main()
