"""4D + 5D: when is which LV value earned? Cash flow per week, trade and section.

Each position's value is assigned to the schedule task that builds its
elements (or to the task named in ``Position.vorgang``) and spread evenly
over that task's working days. Summed per ISO calendar week.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta

import ifcopenshell

from .lv import LvPosition
from .terminplan import Termin, vorgang_elemente


def _element_vorgang(f: ifcopenshell.file, plan: dict[str, Termin]) -> dict[int, str]:
    result = {}
    for key, termin in plan.items():
        for element in vorgang_elemente(f, termin.vorgang):
            result[element.id()] = key
    return result


def wert_je_vorgang(f: ifcopenshell.file, lv: list[LvPosition], plan: dict[str, Termin]) -> dict[str, float]:
    element_vorgang = _element_vorgang(f, plan)
    wert: dict[str, float] = defaultdict(float)
    for lv_pos in lv:
        pos = lv_pos.position
        for b in lv_pos.beitraege:
            key = pos.vorgang or element_vorgang.get(b.element.id())
            if key is None:
                raise ValueError(f"{pos.oz}: {b.element.Name} wird von keinem Vorgang gebaut")
            wert[key] += b.menge * pos.einheitspreis
    return dict(wert)


def _arbeitstage(t: Termin) -> list[date]:
    tage, d = [], t.start
    while d <= t.ende:
        if d.weekday() < 5:
            tage.append(d)
        d += timedelta(days=1)
    return tage


def je_woche(f: ifcopenshell.file, lv: list[LvPosition], plan: dict[str, Termin]) -> list[dict]:
    """Rows: {woche: 'KW 10/2027', montag: date, je_gewerk: {gewerk: EUR}, summe, kumuliert}.
    Covers the whole schedule, including weeks in which nothing is earned."""
    werte = wert_je_vorgang(f, lv, plan)
    wochen: dict[date, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    for key, termin in plan.items():
        if key not in werte:
            continue
        tage = _arbeitstage(termin)
        anteil = werte[key] / len(tage)
        for d in tage:
            wochen[d - timedelta(days=d.weekday())][termin.vorgang.gewerk] += anteil

    erster = min(t.start for t in plan.values())
    letzter = max(t.ende for t in plan.values())
    m, ende = erster - timedelta(days=erster.weekday()), letzter
    rows, kumuliert = [], 0.0
    while m <= ende:
        je_gewerk = {g: round(v, 2) for g, v in wochen.get(m, {}).items()}
        summe = round(sum(je_gewerk.values()), 2)
        kumuliert += summe
        kw = m.isocalendar()
        rows.append({"woche": f"KW {kw.week:02d}/{kw.year}", "montag": m, "je_gewerk": je_gewerk,
                     "summe": summe, "kumuliert": round(kumuliert, 2)})
        m += timedelta(days=7)
    return rows


def je_abschnitt_und_kg(lv: list[LvPosition]) -> dict[str, dict[str, float]]:
    """{Bauabschnitt: {DIN 276 main group "300"/"400": EUR}} — from the element each value comes from."""
    result: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    for lv_pos in lv:
        hauptgruppe = lv_pos.position.kg[0] + "00"
        for b in lv_pos.beitraege:
            result[b.eigenschaft("Bauabschnitt") or "–"][hauptgruppe] += b.menge * lv_pos.position.einheitspreis
    return {ba: dict(v) for ba, v in sorted(result.items())}


def gewerke(P) -> list[str]:
    """Trades in schedule order — the fixed order their chart colours follow."""
    seen: list[str] = []
    for v in P.VORGAENGE:
        if v.gewerk and v.gewerk not in seen:
            seen.append(v.gewerk)
    return seen
