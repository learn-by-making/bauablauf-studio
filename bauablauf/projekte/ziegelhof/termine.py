"""Construction schedule (Termine) of the demo building "Bürohaus Ziegelhof" (fictional).

Pattern of ``praxishaus.py``: ``BAUBEGINN``, ``GRUPPEN``, ``VORGAENGE``, plus ``GEWERKGRUPPEN`` (report
colours) and ``TGA_GEWERKE`` (IfcTask INSTALLATION). No Bauabschnitte: the building has none, so the
groups are phases and storeys. Mon–Fri calendar (``bauablauf.terminplan``), finish-to-start links.

Order: Baustelleneinrichtung, Baugrube, Gründung, UG; then storey by storey the Rohbau (columns and
concrete walls, stairs, slab above; the masonry infill follows the columns of its storey), roof slab,
roof sealing; the façade scaffold storey by storey with the Rohbau (one task, ``GE-AUF``); windows bottom-up,
each storey once the scaffold has passed it; WDVS top-down from the scaffold; Ausbau bottom-up, UG to 3. OG, one
crew per trade (each trade works the storeys one after the other); lift; final cleaning, handover.

Durations: working days for one crew per trade, from the quantities in the model (rounded; the
rates are noted per task). ANNAHME: drying of the 6,5 cm cement screed 40 working days (8 weeks) before tiles,
Betonwerkstein and floor coverings; lift 45 working days including the TÜV acceptance.

Every Bauteilschlüssel of every module is built by exactly one task per storey
(``scripts/erzeugen.py`` checks it with ``terminplan.pruefen``). Pure steps without elements:
Baustelleneinrichtung, scaffold up, standing (``GE-VOR``, its length from the schedule) and down, screed drying, commissioning, cleaning, remaining work, acceptance.

``POSITION_VORGANG``: positions whose value is earned by another step than the one that builds
their elements (``Position.vorgang``); ``__init__.py`` applies it to ``lv.POSITIONEN`` with
``dataclasses.replace``, so ``lv.py`` keeps its texts and prices. Reinforcement, formwork and
sub-layers follow their concrete or roof elements and need no entry.
"""

from __future__ import annotations

from dataclasses import replace
from datetime import date

from ...gewerke import STUFE
from ...projekt import Vorgang
from . import spezifikation as S

BAUBEGINN = date(2027, 3, 1)  # a Monday

UG, EG, OG1, OG2, OG3 = (g[0] for g in S.GESCHOSSE)
GESCHOSSE = [g[0] for g in S.GESCHOSSE]           # UG, EG, 1OG, 2OG, 3OG
OBERGESCHOSSE = GESCHOSSE[1:]                     # with windows and the full fit-out
NAME_G = {k: n for k, n, _ in S.GESCHOSSE}

GRUPPEN = {
    "RB-UG": "Baugrube, Gründung und Rohbau UG",
    **{f"RB-{g}": f"Rohbau {NAME_G[g]}" for g in OBERGESCHOSSE},
    "HUE": "Dach und Hülle",
    **{f"AB-{g}": f"Ausbau {NAME_G[g]}" for g in GESCHOSSE},
    "END": "Aufzug, Reinigung und Übergabe",
}

TGA_GEWERKE = ("Heizung", "Sanitär", "Lüftung", "Elektro", "Aufzug")
# A trade that is a work step of bauablauf/gewerke.py takes its group from there. The demo's own trades (named
# after the Lose of its LV) keep theirs, and so do three steps the demo groups otherwise than the app derives
# (gewerke.py: Dachabdichtung and Klempner Rohbau, Aufzug Hülle).
GEWERKGRUPPEN = {
    "Baustelle": "Baustelle", "Gerüst": "Baustelle", "Reinigung": "Baustelle",
    "Betonarbeiten": "Rohbau", "Mauerarbeiten": "Rohbau", "Abdichtung": "Rohbau",
    "Dachabdichtung": "Hülle", "Klempner": "Hülle", "Fenster": "Hülle", "WDVS": "Hülle",
    "Putz": "Innenausbau", "Tischler": "Innenausbau", "Metallbau": "Innenausbau",
    "Heizung": "TGA", "Sanitär": "TGA", "Elektro": "TGA", "Aufzug": "TGA",
    **{g: STUFE[g].gruppe for g in ("Erdarbeiten", "Sonnenschutz", "Trockenbau", "Estrich", "Fliesen", "Betonwerkstein",
                                    "Bodenbelag", "Maler", "Lüftung")},
}

# OZ → task that earns the position's value (see the module docstring). The scaffold is billed in three
# parts, each with the Abschlagsrechnung of the month it happens in: erecting, standing (per week, evenly
# over the weeks it stands) and dismantling.
POSITION_VORGANG = {
    "02.01.0010": "BE",        # Baustelleneinrichtung Rohbau (counted over the ground slab)
    "07.01.0010": "GE-AUF",    # Fassadengerüst aufbauen (quantity from the WDVS area)
    "07.01.0020": "GE-VOR",    # Fassadengerüst vorhalten, je Woche: earned evenly over the standing time
    "07.01.0030": "GE-AB",     # Fassadengerüst abbauen
}

# Rohbau per storey above the UG (working days, one crew): columns and concrete walls, then the slab
# above; a cycle of 15 working days per storey. The top storey has the roof slab instead (10).
ROHBAU_STUETZEN, ROHBAU_DECKE, ROHBAU_DACH = 6, 9, 10
# the façade scaffold rises with the Rohbau: from the columns of the EG (and the backfill) to this many working
# days after the columns of the top storey (last lift, top guardrail), as the app's "mit:" anchor
GERUEST_NACHLAUF = 5

# --- Ausbau per storey -----------------------------------------------------------------
# (code, name, trade, {storey: working days}, Bauteilschlüssel, predecessors on the same storey)
# "start" = the storey is ready for the fit-out (see _vorgaenge); a code missing on a storey is skipped.
# The working days below are the demo's own. They were set with the rates of one crew in bauablauf/gewerke.py
# (`LEISTUNG`: drywall, screed, suspended ceilings, tiles, paint with the filling of the drywall and two coats, floor
# coverings with levelling and skirting, doors) and of the catalogue (plaster, `katalog.ART["putz.innen"]`), lights 12/d.


def _d(ug=None, eg=None, og1=None, og2=None, og3=None) -> dict[str, int]:
    return {g: d for g, d in zip(GESCHOSSE, (ug, eg, og1, og2, og3)) if d}


AUSBAU = [
    ("HZL", "Heizungsleitungen", "Heizung", _d(3, 5, 5, 5, 5), ("HZ-V", "HZ-S"), ("start",)),
    ("LUK", "Lüftungskanäle", "Lüftung", _d(2, 6, 4, 4, 4), ("LU-K", "LU-R", "LU-S"), ("start",)),
    ("KTR", "Kabeltrassen", "Elektro", _d(3, 3, 3, 3, 3), ("KT",), ("start",)),
    ("PUT", "Innenputz", "Putz", _d(27, 11, 10, 10, 9), ("PU-A", "PU-I"), ("HZL", "LUK", "KTR", "dicht")),
    ("TBW", "Trockenbauwände", "Trockenbau", _d(None, 16, 17, 17, 15), ("TB-TW100", "TB-TW150", "TB-VW"),
     ("HZL", "LUK", "KTR", "dicht")),
    ("FBI", "Innenfensterbänke", "Fenster", _d(None, 2, 3, 3, 3), ("FB-I",), ("PUT",)),
    ("ABP", "Abdichtung auf der Bodenplatte", "Abdichtung", _d(4), ("ABD-BP",), ("PUT",)),
    ("EST", "Estrich", "Estrich", _d(5, 5, 5, 5, 5), ("EST",), ("PUT", "TBW", "ABP")),
    ("TRO", "Estrich trocknen", "Estrich", _d(40, 40, 40, 40, 40), (), ("EST",)),
    ("UDE", "Unterdecken", "Trockenbau", _d(None, 10, 6, 6, 9), ("UD-MF", "UD-GK"), ("EST",)),
    ("FLI", "Fliesen", "Fliesen", _d(None, 9, 6, 6, 6), ("FL-W", "FL-B"), ("TRO",)),
    ("BWS", "Betonwerkstein", "Betonwerkstein", _d(4, 8, 4, 4, 2), ("BWS-L", "BWS-P", "BWS", "SO-BWS"), ("TRO",)),
    ("MAL", "Malerarbeiten Wände und Decken", "Maler", _d(26, 23, 27, 27, 23), ("MAL-A", "MAL-I", "MAL-D"),
     ("TRO", "UDE", "FLI", "FBI")),
    ("BES", "Bodenbeschichtung", "Maler", _d(6, 1), ("BES",), ("MAL",)),
    ("AKS", "Akustiksegel", "Trockenbau", _d(None, 3, 5, 5, 4), ("AKS",), ("MAL",)),
    ("BOD", "Bodenbelag", "Bodenbelag", _d(None, 15, 18, 18, 17), ("BL-LIN", "BL-TEP", "SO-BL", "SLM"), ("MAL",)),
    ("TIS", "Innentüren", "Tischler", _d(None, 4, 4, 4, 4), ("TI-T1", "TI-T2", "TI-T3"), ("BOD",)),
    ("STT", "Stahltüren", "Metallbau", _d(3, 1, 1, 1, 1), ("TS-T30", "TS-ST"), ("MAL",)),
    ("EIN", "Einbauten", "Tischler", _d(None, 5, 2, 2, 2), ("EB-KUE", "EB-WS", "EB-TRE", "EB-GAR"), ("BOD",)),
    ("SAN", "Sanitärobjekte", "Sanitär", _d(None, 3, 2, 2, 2), ("SAN-WC", "SAN-WT", "SAN-UR"), ("FLI", "MAL")),
    ("HKR", "Heizkörper", "Heizung", _d(None, 4, 4, 4, 4), ("HK",), ("MAL",)),
    ("LEU", "Leuchten", "Elektro", _d(5, 5, 5, 5, 5), ("LE",), ("MAL", "UDE", "AKS")),
    ("LUA", "Luftauslässe", "Lüftung", _d(None, 2, 1, 1, 1), ("LU-A",), ("UDE", "MAL")),
    ("GEL", "Geländer und Handläufe", "Metallbau", _d(3, 3, 3, 3, 1), ("GEL", "HL"), ("BWS",)),
]


def _vorgaenge() -> list[Vorgang]:
    v: list[Vorgang] = []

    def neu(key, name, dauer, vor, bauteile=(), gewerk="", geschoss=None, gruppe=None, zeile=None):
        v.append(Vorgang(key, name, dauer, tuple(vor), tuple(bauteile), geschoss, None, gewerk, gruppe,
                         zeile or f"{gewerk} · {name.removesuffix(' ' + (geschoss or '')).strip()}"))

    # --- Baustelle, Baugrube, Gründung, UG --------------------------------------------
    g = "RB-UG"
    neu("BE", "Baustelleneinrichtung", 5, (), (), "Baustelle", None, g, "Baustelle")
    neu("AUS", "Baugrube ausheben", 8, ("BE",), ("AUS",), "Erdarbeiten", UG, g)    # 3.000 m³, two excavators
    neu("FU", "Streifen- und Einzelfundamente", 5, ("AUS",), ("FU-S", "FU-E"), "Betonarbeiten", UG, g)
    neu("BP", "Bodenplatte und Aufzugsunterfahrt", 7, ("FU",), ("BP", "BP-U"), "Betonarbeiten", UG, g)
    neu("ST-UG", "Kelleraußenwände, Kernwände und Stützen UG", 10, ("BP",),
        ("KW", "KW-U", "STB-W", "STZ-I"), "Betonarbeiten", UG, g, "Betonarbeiten · Stützen und Wände")
    neu("TR-UG", "Treppen UG", 3, ("ST-UG",), ("TR", "TR-L", "TR-P"), "Betonarbeiten", UG, g,
        "Betonarbeiten · Treppen")
    neu("DE-UG", "Decke über UG", 8, ("ST-UG",), ("DE",), "Betonarbeiten", EG, g, "Betonarbeiten · Decken")
    neu("MW-UG", "Mauerwerk UG", 8, ("DE-UG",), ("MW-K",), "Mauerarbeiten", UG, g, "Mauerarbeiten · Mauerwerk")
    neu("ABK", "Abdichtung und Perimeterdämmung Kelleraußenwände", 5, ("ST-UG",), ("ABD-KW",), "Abdichtung", UG, g)
    neu("VER", "Arbeitsraum verfüllen", 5, ("ABK", "DE-UG"), ("VER",), "Erdarbeiten", UG, g)

    # --- Rohbau storey by storey --------------------------------------------------------
    unten, mw_vorher = "DE-UG", "MW-UG"
    for i, gs in enumerate(OBERGESCHOSSE):
        g = f"RB-{gs}"
        oben = i == len(OBERGESCHOSSE) - 1
        vor = (unten, f"TR-{GESCHOSSE[i]}")                 # the slab below and the stairs below
        neu(f"ST-{gs}", f"Stützen und Stahlbetonwände {gs}", ROHBAU_STUETZEN, vor, ("STZ-F", "STZ-I", "STB-W", "AW-B"),
            "Betonarbeiten", gs, g, "Betonarbeiten · Stützen und Wände")
        if oben:
            neu("DA", "Dachdecke, Attika und Aufzugsüberfahrt", ROHBAU_DACH, (f"ST-{gs}",),
                ("DA", "ATT", "AW-UEF", "DACH-UEF"), "Betonarbeiten", gs, g, "Betonarbeiten · Decken")
        else:
            neu(f"TR-{gs}", f"Treppen {gs}", 3, (f"ST-{gs}",), ("TR", "TR-L", "TR-P"), "Betonarbeiten", gs, g,
                "Betonarbeiten · Treppen")
            neu(f"DE-{gs}", f"Decke über {gs}", ROHBAU_DECKE, (f"ST-{gs}",), ("DE",), "Betonarbeiten",
                OBERGESCHOSSE[i + 1], g, "Betonarbeiten · Decken")
        # infill of the long outer walls between the columns, shaft walls in the WCs (≈ 25 m²/d)
        neu(f"MW-{gs}", f"Mauerwerk {gs}", 8, (f"ST-{gs}", mw_vorher), ("AW-M", "MW-S"), "Mauerarbeiten", gs, g,
            "Mauerarbeiten · Mauerwerk")
        unten, mw_vorher = f"DE-{gs}", f"MW-{gs}"

    # --- Dach und Hülle -------------------------------------------------------------------
    g = "HUE"
    neu("DAB", "Dachabdichtung mit Gefälledämmung und Dachausstieg", 12, ("DA",), ("DACH", "DACH-AK", "DACH-A"),
        "Dachabdichtung", OG3, g)
    neu("KLA", "Attikaabdeckung", 4, ("DAB",), ("KL-AT",), "Klempner", OG3, g)
    # duration from the schedule, see _mit_geruest
    neu("GE-AUF", "Fassadengerüst stellen", 1, ("VER", f"ST-{EG}"), (), "Gerüst", None, g, "Gerüst · Fassadengerüst")
    vorher = None
    for i, gs in enumerate(OBERGESCHOSSE):   # windows bottom-up, behind the masonry
        # the scaffold has passed the storey when the columns above stand (the top storey: when it is complete)
        geruest = f"ST-{OBERGESCHOSSE[i + 1]}" if i + 1 < len(OBERGESCHOSSE) else "GE-AUF"
        neu(f"FE-{gs}", f"Fenster {gs}", 5, (f"MW-{gs}", geruest, *((vorher,) if vorher else ())),
            ("F1", "F2", "F3"), "Fenster", gs, g, "Fenster · Fenster")
        vorher = f"FE-{gs}"
    neu("PR", "Pfosten-Riegel-Fassade Eingang", 8, (f"DE-{EG}", f"FE-{EG}"), ("PR", "PR-P", "PR-R", "PR-G", "PR-T"),
        "Fenster", EG, g, "Fenster · Pfosten-Riegel-Fassade")
    neu("AT", "Außentüren", 2, (f"FE-{EG}",), ("AT",), "Metallbau", EG, g, "Metallbau · Außentüren")
    vorher = None
    for gs in reversed(OBERGESCHOSSE):   # WDVS top-down from the scaffold; outer sills before the render
        neu(f"FBA-{gs}", f"Außenfensterbänke {gs}", 3, (f"FE-{gs}", *((f"FBA-{vorher}",) if vorher else ())),
            ("FB-A",), "Klempner", gs, g, "Klempner · Außenfensterbänke")
        extra = ("KLA",) if gs == OG3 else ("PR", "AT") if gs == EG else ()
        # ≈ 40 m²/d with the reveals; EG with the plinth
        neu(f"WD-{gs}", f"WDVS {gs}", {OG3: 12, EG: 11}.get(gs, 9),
            (f"FBA-{gs}", *extra, *((f"WD-{vorher}",) if vorher else ())),
            ("WDVS", "WDVS-L", "WDVS-S"), "WDVS", gs, g, "WDVS · WDVS")
        neu(f"RAF-{gs}", f"Raffstores {gs}", 4, (f"WD-{gs}", *((f"RAF-{vorher}",) if vorher else ())),
            ("RAF",), "Sonnenschutz", gs, g, "Sonnenschutz · Raffstores")
        vorher = gs
    neu("GE-AB", "Fassadengerüst abbauen", 5, (f"WD-{EG}", f"RAF-{EG}"), (), "Gerüst", None, g,
        "Gerüst · Fassadengerüst")

    # --- Ausbau bottom-up, one crew per trade ------------------------------------------------
    for i, gs in enumerate(GESCHOSSE):
        g = f"AB-{gs}"
        # ready for the fit-out: the storey's masonry, its windows; the UG under the slab over UG
        start = ("MW-UG", "DE-UG") if gs == UG else (f"MW-{gs}", f"FE-{gs}")
        dicht = ("DAB",)     # wet trades and finishes only under the sealed roof
        da = set()
        for code, name, gewerk, dauer, bauteile, vor in AUSBAU:
            if gs not in dauer:
                continue
            pred: list[str] = []
            for c in vor:
                if c == "start":
                    pred += start
                elif c == "dicht":
                    pred += dicht
                elif c in da:
                    pred.append(f"{c}-{gs}")
            frueher = [x for x in GESCHOSSE[:i] if x in dauer]
            if frueher and bauteile:          # the same crew on the storey below first (drying is no crew)
                pred.append(f"{code}-{frueher[-1]}")
            if not pred:
                pred += start
            neu(f"{code}-{gs}", f"{name} {gs}", dauer[gs], pred, bauteile, gewerk, gs if bauteile else None, g,
                f"{gewerk} · {name}" if code != "TRO" else f"Estrich trocknen {gs}")
            da.add(code)

    # --- Aufzug, Reinigung, Übergabe ------------------------------------------------------------
    g = "END"
    neu("AZ", "Aufzug montieren und abnehmen", 45, ("DAB", f"FE-{OG3}"), ("AZ",), "Aufzug", UG, g)
    # the last task of every chain in the fit-out
    letzte = [x.key for x in v if x.gruppe and x.gruppe.startswith("AB-")
              and not any(x.key in y.vorgaenger for y in v)]
    neu("IBN", "Inbetriebnahme und Einregulierung Heizung und Lüftung", 10,
        (f"HKR-{OG3}", f"LUA-{OG3}", f"LEU-{OG3}", "AZ"), (), "Heizung", None, g)
    neu("REI", "Bauendreinigung", 10, (*letzte, "IBN", "GE-AB"), (), "Reinigung", None, g)
    neu("MAE", "Restarbeiten und Mängelbeseitigung", 15, ("REI",), (), "Reinigung", None, g)
    neu("UEB", "Abnahme und Übergabe", 5, ("MAE",), (), "Reinigung", None, g)
    return _mit_vorhaltung(_mit_geruest(v))


def _arbeitstage(vorgaenge: list[Vorgang]) -> dict[str, tuple[int, int]]:
    """First and last working day (0 = BAUBEGINN) of every task: forward pass, finish-to-start, Mon–Fri
    (the same as ``bauablauf.terminplan.termine``, counted in working days, without IfcOpenShell)."""
    nach = {x.key: x for x in vorgaenge}
    tage: dict[str, tuple[int, int]] = {}

    def tag(key: str) -> tuple[int, int]:
        if key not in tage:
            x = nach[key]
            a = max((tag(k)[1] + 1 for k in x.vorgaenger), default=0)
            tage[key] = (a, a + x.dauer - 1)
        return tage[key]

    for x in vorgaenge:
        tag(x.key)
    return tage


def _mit_geruest(v: list[Vorgang]) -> list[Vorgang]:
    """Give "Fassadengerüst stellen" (GE-AUF) its length: from its start (after the columns of the EG) to
    GERUEST_NACHLAUF working days after the columns of the top storey. Neither date depends on GE-AUF."""
    tage = _arbeitstage(v)
    dauer = tage[f"ST-{OG3}"][1] + GERUEST_NACHLAUF - tage["GE-AUF"][0] + 1
    return [replace(x, dauer=dauer) if x.key == "GE-AUF" else x for x in v]


def _mit_vorhaltung(v: list[Vorgang]) -> list[Vorgang]:
    """Add "Fassadengerüst vorhalten" (GE-VOR) from the end of GE-AUF to the start of GE-AB. Its duration
    follows from the schedule; GE-AB follows it, so the dates of every other task stay as they are."""
    tage = _arbeitstage(v)
    dauer = max(1, tage["GE-AB"][0] - tage["GE-AUF"][1] - 1)
    vor = Vorgang("GE-VOR", "Fassadengerüst vorhalten", dauer, ("GE-AUF",), (), None, None, "Gerüst", "HUE",
                  "Gerüst · Fassadengerüst")
    i = next(i for i, x in enumerate(v) if x.key == "GE-AB")
    ab = v[i]
    return [*v[:i], vor, replace(ab, vorgaenger=(*ab.vorgaenger, "GE-VOR")), *v[i + 1:]]


VORGAENGE = _vorgaenge()
# weeks the façade scaffold stands (working days of GE-VOR / 5), for the LV item 07.01.0020 (lv.py)
GERUEST_WOCHEN = next(x.dauer for x in VORGAENGE if x.key == "GE-VOR") / 5
