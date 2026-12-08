"""Checks the one list of work steps and trades (bauablauf/gewerke.py): every step has a name, group,
predecessors and colour; names and colours are unique; every predecessor is a step; the 17 trades of today
stand in it in today's order, with today's groups, predecessors and output rates; each of them has a fallback
row in the catalogue; a new step's group is the one the app derives; and the catalogue and the analysis take
their lists from it.

    pwsh -NoProfile -File scripts\\blender-einzeln.ps1 --python tests\\test_gewerke.py
    python tests\\test_gewerke.py        (without Blender: the check of analyse.GEWERKE is skipped)

Prints OK or the failed checks (exit code 1).
"""

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from bauablauf import gewerke, katalog  # noqa: E402

FEHLER = []


def pruefe(bedingung, text):
    print(("  ok    " if bedingung else "  FEHLER ") + text)
    if not bedingung:
        FEHLER.append(text)


# Today's 17 trades (analyse.GEWERKE, app/engine.js LEISTUNG and NACH before the one list), as they were
HEUTE = [
    ("Gründung", "Rohbau", [], {"m³": 40}),
    ("Rohbau Wände und Stützen", "Rohbau", ["Gründung"], {"m²": 30, "m³": 4, "St": 6}),
    ("Rohbau Decken", "Rohbau", ["Rohbau Wände und Stützen"], {"m³": 25, "m²": 60, "St": 2}),
    ("Dach", "Hülle", ["Rohbau Decken"], {"m²": 150}),
    ("Fassade und Fenster", "Hülle", ["Rohbau Decken"], {"St": 8, "m²": 40}),
    ("Fassadenbekleidung", "Hülle", ["Fassade und Fenster"], {"m²": 35, "St": 10}),
    ("Lüftung", "TGA", ["Fassade und Fenster"], {"m": 35, "St": 20}),
    ("Heizung/Sanitär Rohinstallation", "TGA", ["Fassade und Fenster"], {"m": 60, "St": 15}),
    ("Elektro Rohinstallation", "TGA", ["Fassade und Fenster"], {"m": 80, "St": 30}),
    ("Trockenbau", "Innenausbau", ["Lüftung", "Heizung/Sanitär Rohinstallation", "Elektro Rohinstallation"], {"m²": 25}),
    ("Estrich", "Innenausbau", ["Trockenbau"], {"m²": 90}),
    ("Fliesen", "Innenausbau", ["Estrich"], {"m²": 20}),
    ("Unterdecken", "Innenausbau", ["Estrich"], {"m²": 30}),
    ("Maler", "Innenausbau", ["Unterdecken", "Fliesen", "Trockenbau", "Innenputz"], {"m²": 50}),
    ("Bodenbelag", "Innenausbau", ["Maler", "Estrich"], {"m²": 25}),
    ("Innentüren", "Innenausbau", ["Bodenbelag"], {"St": 5}),
    ("Haustechnik Endmontage", "TGA", ["Maler"], {"St": 30}),
]
# The 17 trades' colours as the line-of-balance chart gave them in this order (17 of its 18)
FARBEN_HEUTE = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#7b4fc9", "#8a5a2b", "#0a8ea0",
                "#c0392b", "#5b6f84", "#b5a000", "#d4529b", "#3d9970", "#ff851b", "#39cccc", "#85144b"]
# The work steps of the catalogue before the one list (katalog.STUFEN), in their order with their predecessors
STUFEN_HEUTE = [
    ("Erdarbeiten", []), ("Gründung", ["Erdarbeiten"]), ("Rohbau Wände und Stützen", ["Gründung"]),
    ("Rohbau Decken", ["Rohbau Wände und Stützen"]), ("Abdichtung (Bauwerk)", ["Rohbau Wände und Stützen"]),
    ("Verfüllung", ["Abdichtung (Bauwerk)"]), ("Mauerwerk (nichttragend)", ["Rohbau Wände und Stützen", "Rohbau Decken"]),
    ("Dach", ["Rohbau Decken"]), ("Dachabdichtung", ["Rohbau Decken", "Dach"]), ("Dachbegrünung", ["Dachabdichtung"]),
    ("Fassade und Fenster", ["Rohbau Decken", "Mauerwerk (nichttragend)"]),
    ("Klempner", ["Dachabdichtung", "Fassade und Fenster"]), ("WDVS / Außenputz", ["Fassade und Fenster"]),
    ("Fassadenbekleidung", ["Fassade und Fenster"]), ("Sonnenschutz", ["WDVS / Außenputz", "Fassadenbekleidung"]),
    ("Lüftung", ["Fassade und Fenster"]), ("Heizung/Sanitär Rohinstallation", ["Fassade und Fenster"]),
    ("Elektro Rohinstallation", ["Fassade und Fenster"]), ("Aufzug", ["Fassade und Fenster", "Elektro Rohinstallation"]),
    ("Innenputz", ["Lüftung", "Heizung/Sanitär Rohinstallation", "Elektro Rohinstallation"]),
    ("Trockenbau", ["Lüftung", "Heizung/Sanitär Rohinstallation", "Elektro Rohinstallation"]),
    ("Estrich", ["Trockenbau", "Innenputz", "Abdichtung (Bauwerk)"]), ("Fliesen", ["Estrich"]), ("Unterdecken", ["Estrich"]),
    ("Betonwerkstein", ["Estrich"]), ("Metallbau (Geländer)", ["Betonwerkstein"]),
    ("Maler", ["Unterdecken", "Fliesen", "Trockenbau", "Innenputz"]), ("Glastrennwände", ["Maler"]),
    ("Bodenbelag", ["Maler", "Estrich"]), ("Innentüren", ["Bodenbelag"]), ("Einbauten", ["Bodenbelag", "Maler"]),
    ("Haustechnik Endmontage", ["Maler"]), ("Außenanlagen", ["Sonnenschutz", "Klempner"]),
]


def gruppe_wie_die_app(name, gruppe_alt, nach, gesehen=None):
    """app/engine.js faecher (gruppeVon): the trade's own group, else the first predecessor's that has one, else Rohbau."""
    gesehen = set() if gesehen is None else gesehen
    if name in gruppe_alt:
        return gruppe_alt[name]
    if name in gesehen:
        return ""
    gesehen.add(name)
    return next((g for g in (gruppe_wie_die_app(v, gruppe_alt, nach, gesehen) for v in nach.get(name, [])) if g), "") or "Rohbau"


def main():
    S = gewerke.STUFEN
    print("== jede Stufe")
    pruefe(gewerke.GRUPPEN == ("Rohbau", "Hülle", "TGA", "Innenausbau"), "die vier Gruppen in heutiger Reihenfolge")
    pruefe(all(s.name and s.gruppe in gewerke.GRUPPEN for s in S), f"alle {len(S)} Stufen haben Name und Gruppe")
    pruefe(all(isinstance(s.nach, tuple) for s in S), "jede Stufe hat Vorgänger (Liste, auch leer)")
    pruefe(all(re.fullmatch(r"#[0-9a-f]{6}", s.farbe) for s in S), "jede Stufe hat eine Farbe #rrggbb")
    pruefe(len({s.name for s in S}) == len(S), "Namen eindeutig")
    pruefe(len({s.farbe for s in S}) == len(S), "Farben eindeutig")
    namen = {s.name for s in S}
    pruefe(all(v in namen for s in S for v in s.nach + (s.nach_gewerk or ())), "jeder Vorgänger ist eine Stufe")
    pruefe(all(S.index(gewerke.STUFE[v]) < S.index(s) for s in S for v in s.nach), "jeder Vorgänger steht davor")

    print("== die 17 Gewerke von heute")
    alt = [s for s in S if s.gewerk]
    pruefe([s.name for s in alt] == [h[0] for h in HEUTE], "die 17 in heutiger Reihenfolge")
    pruefe([s.gruppe for s in alt] == [h[1] for h in HEUTE], "mit heutigen Gruppen")
    pruefe([list(s.nach if s.nach_gewerk is None else s.nach_gewerk) for s in alt] == [h[2] for h in HEUTE],
           "mit heutigen Vorgängern (Gliederung nach Gewerk)")
    pruefe([s.leistung for s in alt] == [h[3] for h in HEUTE], "mit heutigen Leistungswerten je Einheit")
    pruefe([s.farbe for s in alt] == FARBEN_HEUTE, "mit den Farben des Linienplans in dieser Reihenfolge")
    pruefe(all(s.ersatz in katalog.ART for s in alt), "jedes hat eine Ersatzzeile im Katalog")
    pruefe(all(not s.leistung and s.ersatz is None and s.nach_gewerk is None for s in S if not s.gewerk),
           "neue Stufen haben weder Leistung noch Ersatzzeile")
    gruppe_alt = {s.name: s.gruppe for s in alt}
    nach = {s.name: list(s.nach) for s in S}
    falsch = [s.name for s in S if not s.gewerk and s.gruppe != gruppe_wie_die_app(s.name, gruppe_alt, nach)]
    pruefe(not falsch, "neue Stufen: Gruppe wie die App sie ableitet " + ", ".join(falsch))

    print("== abgeleitet")
    pruefe([(n, list(v)) for n, v in katalog.STUFEN] == STUFEN_HEUTE, "katalog.STUFEN wie bisher")
    pruefe(list(katalog.ALTE_STUFEN) == [h[0] for h in HEUTE], "katalog.ALTE_STUFEN = die 17")
    pruefe(katalog.ERSATZ == {s.name: s.ersatz for s in alt}, "katalog.ERSATZ aus der Liste")
    pruefe([{k: v for k, v in s.items() if k != "farbe"} for s in katalog.stufen_json()]
           == [{"name": n, "nach": v, **({} if n in gruppe_alt else {"neu": True})} for n, v in STUFEN_HEUTE],
           "stufen_json wie bisher, dazu die Farbe")
    pruefe([s["farbe"] for s in katalog.stufen_json()] == [s.farbe for s in S], "stufen_json trägt die Farbe")
    sys.path.insert(0, str(ROOT / "scripts"))
    import gewerke_js
    datei = ROOT / "app" / "gewerke.js"
    ist = datei.read_text(encoding="utf-8").replace("\r\n", "\n") if datei.exists() else ""
    pruefe(ist == gewerke_js.text(), "app/gewerke.js ist aktuell (sonst: python scripts/gewerke_js.py)")
    js = gewerke_js.text()
    pruefe(js.startswith("// erzeugt") and "nicht von Hand ändern" in js.splitlines()[0], "app/gewerke.js: Kopfzeile „erzeugt“")
    pruefe(all(f'"name": "{s.name}"' in js and f'"farbe": "{s.farbe}"' in js for s in S), "app/gewerke.js: jede Stufe mit Farbe")
    try:
        from bauablauf import analyse
    except ImportError as e:  # ifcopenshell only in Blender
        print(f"  --    analyse.GEWERKE übersprungen ({e})")
    else:
        pruefe(analyse.GEWERKE == [(h[0], h[1]) for h in HEUTE], "analyse.GEWERKE = die 17 mit Gruppe")

    if FEHLER:
        print(f"{len(FEHLER)} FEHLER")
        sys.exit(1)
    print("OK")


main()
