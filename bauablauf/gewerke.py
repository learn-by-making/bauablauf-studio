"""Work steps (Arbeitsstufen) and trades (Gewerke): the one list.

Every work step of the schedule, in the order of work on one storey, with
- `name`        German, as the schedule and the analysis carry it
- `gruppe`      Rohbau, Hülle, TGA or Innenausbau
- `nach`        predecessors on the same section and storey (plans with the catalogue)
- `farbe`       the trade colour (Gewerkfarbe): fixed per work step, the same in every view, chart and film
- `gewerk`      True for the 17 trades of today: the analysis proposes one of them for every element
                (`einordnung.einordnen`); the plan by trade (Gliederung „gewerk“, and every analysis without
                the catalogue) knows only these
- `leistung`    the 17 only: output per crew (2–3 people) and working day, by unit (St = pieces), for plans
                without a catalogue row; fit-out rates as the Ziegelhof demo's schedule (`termine.py`)
- `ersatz`      the 17 only: the catalogue row (`katalog.ART`) an element of this trade gets when no row matches
- `nach_gewerk` the 17 only, where it differs from `nach`: the predecessors in the plan by trade
- `darueber`    predecessors on a storey above (Geschosse darüber), in every plan (not by two-digit cost groups): {step: n} = that step's task n storeys
                above in the same section (the same building without sections); where there are not n storeys above,
                the highest storey of the section that has it (the top slab). The windows wait for the slab two
                storeys above: the shell above them stands before the façade closes the storey

The other modules derive from this list: `analyse.GEWERKE`, `katalog.STUFEN`, `katalog.ALTE_STUFEN`,
`katalog.ERSATZ`, and the app's `app/gewerke.js` (written by `scripts/gewerke_js.py`, never by hand).
Standard library only.

New steps and every predecessor added to an old step are ANNAHME: to be confirmed. All rates are demo
assumptions, not norms.
"""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(frozen=True)
class Stufe:
    name: str
    gruppe: str
    nach: tuple[str, ...]
    farbe: str
    gewerk: bool = False
    leistung: dict[str, float] = field(default_factory=dict)
    ersatz: str | None = None
    nach_gewerk: tuple[str, ...] | None = None
    darueber: dict[str, int] = field(default_factory=dict)


def _gewerk(name, gruppe, nach, farbe, leistung, ersatz, nach_gewerk=None, darueber=None) -> Stufe:
    return Stufe(name, gruppe, tuple(nach), farbe, True, dict(leistung), ersatz,
                 None if nach_gewerk is None else tuple(nach_gewerk), dict(darueber or {}))


def _stufe(name, gruppe, nach, farbe) -> Stufe:
    return Stufe(name, gruppe, tuple(nach), farbe)


# One line per step. A new step's group is the one of its work: roof sealing, roof greening and the roof edge
# (Klempner) belong to the envelope, the plaster to the fit-out, the lift to the services. The outdoor works (KG 500)
# fit none of the four groups; Hülle is the least wrong (outside the building, after the façade and its scaffold).
STUFEN: list[Stufe] = [
    _stufe("Erdarbeiten", "Rohbau", [], "#664444"),  # ANNAHME new
    _gewerk("Gründung", "Rohbau", ["Erdarbeiten"], "#2a78d6", {"m³": 40}, "beton.fundament", nach_gewerk=[]),  # ANNAHME + Erdarbeiten
    _gewerk("Rohbau Wände und Stützen", "Rohbau", ["Gründung"], "#eb6834", {"m²": 30, "m³": 4, "St": 6}, "beton.wand"),
    _gewerk("Rohbau Decken", "Rohbau", ["Rohbau Wände und Stützen"], "#1baf7a", {"m³": 25, "m²": 60, "St": 2}, "beton.decke"),
    _stufe("Abdichtung (Bauwerk)", "Rohbau", ["Rohbau Wände und Stützen"], "#225544"),  # ANNAHME new
    _stufe("Verfüllung", "Rohbau", ["Abdichtung (Bauwerk)"], "#bbaa99"),  # ANNAHME new
    _stufe("Mauerwerk (nichttragend)", "Rohbau", ["Rohbau Wände und Stützen", "Rohbau Decken"], "#aa5555"),  # ANNAHME new
    _gewerk("Dach", "Hülle", ["Rohbau Decken"], "#eda100", {"m²": 150}, "dach.abdichtung"),
    _stufe("Dachabdichtung", "Hülle", ["Rohbau Decken", "Dach"], "#663377"),  # ANNAHME new
    _stufe("Dachbegrünung", "Hülle", ["Dachabdichtung"], "#99bb66"),  # ANNAHME new
    _gewerk("Fassade und Fenster", "Hülle", ["Rohbau Decken", "Mauerwerk (nichttragend)"], "#e87ba4",  # ANNAHME + Mauerwerk
            {"St": 8, "m²": 40}, "fenster.fenster", nach_gewerk=["Rohbau Decken"],
            darueber={"Rohbau Decken": 2}),  # the shell two storeys above stands first
    _stufe("Klempner", "Hülle", ["Dachabdichtung", "Fassade und Fenster"], "#33bbff"),  # ANNAHME new
    _stufe("WDVS / Außenputz", "Hülle", ["Fassade und Fenster"], "#ccaa66"),  # ANNAHME new
    _gewerk("Fassadenbekleidung", "Hülle", ["Fassade und Fenster"], "#008300", {"m²": 35, "St": 10}, "vhf.bekleidung"),
    _stufe("Sonnenschutz", "Hülle", ["WDVS / Außenputz", "Fassadenbekleidung"], "#ee9977"),  # ANNAHME new
    _gewerk("Lüftung", "TGA", ["Fassade und Fenster"], "#7b4fc9", {"m": 35, "St": 20}, "lueftung.kanal"),
    _gewerk("Heizung/Sanitär Rohinstallation", "TGA", ["Fassade und Fenster"], "#8a5a2b", {"m": 60, "St": 15}, "sanitaer.wasser"),
    _gewerk("Elektro Rohinstallation", "TGA", ["Fassade und Fenster"], "#0a8ea0", {"m": 80, "St": 30}, "elektro.trasse"),
    _stufe("Aufzug", "TGA", ["Fassade und Fenster", "Elektro Rohinstallation"], "#445500"),  # ANNAHME new
    _stufe("Innenputz", "Innenausbau", ["Lüftung", "Heizung/Sanitär Rohinstallation", "Elektro Rohinstallation"], "#bb99bb"),  # ANNAHME new
    _gewerk("Trockenbau", "Innenausbau", ["Lüftung", "Heizung/Sanitär Rohinstallation", "Elektro Rohinstallation"], "#c0392b",
            {"m²": 25}, "trockenbau.wand"),
    _gewerk("Estrich", "Innenausbau", ["Trockenbau", "Innenputz", "Abdichtung (Bauwerk)"], "#5b6f84",  # ANNAHME + Innenputz, Abdichtung
            {"m²": 90}, "estrich.estrich", nach_gewerk=["Trockenbau"]),
    _gewerk("Fliesen", "Innenausbau", ["Estrich"], "#b5a000", {"m²": 20}, "fliesen.wand"),
    _gewerk("Unterdecken", "Innenausbau", ["Estrich"], "#d4529b", {"m²": 30}, "trockenbau.unterdecke"),
    _stufe("Betonwerkstein", "Innenausbau", ["Estrich"], "#aa7711"),  # ANNAHME new
    _stufe("Metallbau (Geländer)", "Innenausbau", ["Betonwerkstein"], "#006622"),  # ANNAHME new
    _gewerk("Maler", "Innenausbau", ["Unterdecken", "Fliesen", "Trockenbau", "Innenputz"], "#3d9970", {"m²": 50}, "maler.wand"),  # + Innenputz (drying gap)
    _stufe("Glastrennwände", "Innenausbau", ["Maler"], "#cc99ee"),  # ANNAHME new
    _gewerk("Bodenbelag", "Innenausbau", ["Maler", "Estrich"], "#ff851b", {"m²": 25}, "bodenbelag.elastisch"),  # + Estrich (drying gap)
    _gewerk("Innentüren", "Innenausbau", ["Bodenbelag"], "#39cccc", {"St": 5}, "tischler.innentuer"),
    _stufe("Einbauten", "Innenausbau", ["Bodenbelag", "Maler"], "#ff6677"),  # ANNAHME new
    _gewerk("Haustechnik Endmontage", "TGA", ["Maler"], "#85144b", {"St": 30}, "tga.sonstiges"),
    _stufe("Außenanlagen", "Hülle", ["Sonnenschutz", "Klempner"], "#668800"),  # ANNAHME new: after the façade and the roof edge (scaffold gone)
]

GRUPPEN = ("Rohbau", "Hülle", "TGA", "Innenausbau")                      # the four groups, in this order
STUFE = {s.name: s for s in STUFEN}
# --- derived: the 17 trades of today ---------------------------------------------------
GEWERKE = [(s.name, s.gruppe) for s in STUFEN if s.gewerk]                 # (name, group) in the order of work
LEISTUNG = {s.name: dict(s.leistung) for s in STUFEN if s.gewerk}         # trade → {unit: rate}
NACH = {s.name: list(s.nach if s.nach_gewerk is None else s.nach_gewerk) for s in STUFEN if s.gewerk}
DARUEBER = {s.name: dict(s.darueber) for s in STUFEN if s.darueber}       # work step → {predecessor: storeys above}
ERSATZ = {s.name: s.ersatz for s in STUFEN if s.gewerk}                   # trade → fallback catalogue row
FARBE = {s.name: s.farbe for s in STUFEN}                                 # work step → trade colour

# A schedule from elsewhere may name its tasks after lots (Lose, Vergabeeinheiten), not work steps. For the
# colour only (the film with --farbe=gewerk; no plan reads it), a lot name that belongs to exactly one work
# step takes that step's colour. A lot of several steps (Betonarbeiten: Gründung, walls, slabs; Heizung,
# Sanitär, Elektro: rough-in and final fitting; Putz: inside or outside; Tischler: doors and built-ins;
# Mauerarbeiten: load-bearing or not; Metallbau: doors and railings) keeps no colour.
LOS_STUFE = {
    "Abdichtung": "Abdichtung (Bauwerk)",  # waterproofing of the building; the roof's is Dachabdichtung
    "Fenster": "Fassade und Fenster",
    "WDVS": "WDVS / Außenputz",
}
