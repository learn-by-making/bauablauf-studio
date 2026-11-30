"""Check a model and write a one-page report (Markdown) for a reader who does not open it.

    blender -b --python scripts/pruefen.py -- MODEL.ifc [REPORT.md] [--projekt NAME]

Default report: MODEL_Pruefung.md next to the model. Works on any of the demo IFCs;
the comparison with the specification runs for models of a project package with a
``spezifikation.py`` (Ziegelhof, Kastanienhof): the package is the one whose
``spezifikation.NAME`` starts the IfcProject name, or the one given by ``--projekt``
(e.g. ``--projekt hofhaus``).

Contents: elements per IFC class and per Bauteilschlüssel and storey; for those projects
the counts against ``spezifikation`` (rooms, windows or façade elements and doors per type,
columns, acoustic panels; what ``spezifikation.sollzahlen()`` lists where it exists);
elements without Bauteilschlüssel, storey or base quantities; with
cost schedules the quantity per position, positions without elements, elements in no
position; the DIN 276 cost group ``bauablauf/analyse.py`` proposes against the one the
element carries (IfcClassificationReference of a "DIN 276" classification); the ten
largest box overlaps between solid elements of the same trade; for those projects the quantity
per Bauteilschlüssel (one LV position each: count, quantity, unit, cost group, how it is
taken), also written as REPORT_Mengen.csv next to the report; the number of findings.

Types are read from LVS_Bauteil.Typ (set by ``bauablauf.detail``), else from the
element's type object name. Acoustic panels are elements with Typ "AKS".
"""

import importlib
import importlib.util
import pkgutil
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import ifcopenshell  # noqa: E402
import ifcopenshell.util.classification  # noqa: E402
import ifcopenshell.util.element  # noqa: E402
import ifcopenshell.util.pset  # noqa: E402
import numpy as np  # noqa: E402

from bauablauf.analyse import analysieren  # noqa: E402
from bauablauf.modell import PSET_BAUTEIL, PSET_ZUORDNUNG  # noqa: E402

TOLERANZ = 0.01  # m: boxes must overlap by more than this along every axis
OHNE = "–"


def _storey(e):
    """The storey an element is in, also for parts of an assembly (stair, curtain wall)."""
    while e is not None:
        c = ifcopenshell.util.element.get_container(e)
        if c is not None:
            while c is not None and not c.is_a("IfcBuildingStorey"):
                c = ifcopenshell.util.element.get_aggregate(c)
            return c
        e = ifcopenshell.util.element.get_aggregate(e)
    return None


def _typ(e) -> str | None:
    t = ifcopenshell.util.element.get_pset(e, PSET_BAUTEIL, "Typ")
    if t:
        return t
    typ = ifcopenshell.util.element.get_type(e)
    return typ.Name if typ else None


def _kg(e) -> str | None:
    for ref in ifcopenshell.util.classification.get_references(e):
        system = ifcopenshell.util.classification.get_classification(ref)
        if system and (system.Name or "").startswith("DIN 276"):
            return ref.Identification
    return None


def _liste(elemente, n=6) -> str:
    namen = [f"{e.is_a()} „{e.Name}“" for e in elemente[:n]]
    return ", ".join(namen) + (f" … und {len(elemente) - n} weitere" if len(elemente) > n else "")


# --- quantities per position (projects with a specification) ----------------------------------------------------------
STUECK = ("IfcDoor", "IfcWindow", "IfcSanitaryTerminal", "IfcLightFixture", "IfcSpaceHeater", "IfcAirTerminal",
          "IfcFurniture", "IfcTransportElement", "IfcShadingDevice", "IfcStair")
SEGMENTE = ("IfcPipeSegment", "IfcDuctSegment", "IfcCableCarrierSegment", "IfcCableSegment")
KOERPER = ("IfcSlab", "IfcColumn", "IfcBeam", "IfcFooting", "IfcStairFlight", "IfcBuildingElementProxy")
# lengths the builder (bauablauf/detail.py) writes into LVS_Mengen.Length: (test, how it is taken)
LAENGEN = [
    (lambda e: e.is_a("IfcCovering") and e.PredefinedType == "SKIRTINGBOARD",
     "Länge der Leiste um den Raum, an Türöffnungen unterbrochen"),
    (lambda e: (e.Name or "").startswith("Innenfensterbank"), "Fensterbreite + 6 cm"),
    (lambda e: (e.Name or "").startswith("Außenfensterbank"), "Fensterbreite + 4 cm"),
    (lambda e: (e.Name or "").startswith("Laibung"),
     "zwei Seiten + Sturz der Öffnung (kein Sturz unter einem Raffstorekasten)"),
    (lambda e: e.is_a("IfcMember"), "Profillänge: Pfosten = Fassadenhöhe, Riegel = Feldbreite"),
    (lambda e: (e.Name or "").endswith(" Sockel"), "Länge der Fassadenlinie"),
    (lambda e: "Abdeckung" in (e.Name or ""), "Länge der Attika"),
    (lambda e: e.is_a("IfcWall"), "Wandlänge"),
    (lambda e: "Belag Lauf" in (e.Name or ""), "Laufbreite × Zahl der Auftritte"),
]


def _menge(e, box) -> tuple:
    """(quantity, unit, source, how it is taken, gross area or None) of one element. Rules in this
    order: pieces; a length the builder wrote; railings and runs; coverings; walls; curtain walls;
    bodies; else pieces."""
    q = ifcopenshell.util.element.get_psets(e, qtos_only=True)

    def wert(name, *qtos):
        for n in qtos or q:
            if name in q.get(n, {}):
                return float(q[n][name]), f"{n}.{name}"
        return None, OHNE

    if e.is_a() in STUECK:
        return 1.0, "St", "Anzahl", "Stück", None
    v, quelle = wert("Length", "LVS_Mengen")
    if v is not None:
        text = next((t for test, t in LAENGEN if test(e)), "Länge, vom Builder beim Bauen gesetzt")
        return v, "m", quelle, text, None
    if e.is_a("IfcRailing"):
        v, quelle = wert("Length")
        return v or 0.0, "m", quelle, "Länge der Geländerlinie im Raum (entlang Lauf und Podest)", None
    if e.is_a() in SEGMENTE:
        v, quelle = wert("Length")
        return v or 0.0, "m", quelle, "Achslänge je gerades Stück (ifc5d)", None
    if e.is_a("IfcCovering"):
        v, quelle = wert("NetArea", "Qto_CoveringBaseQuantities")
        brutto, _ = wert("GrossArea", "Qto_CoveringBaseQuantities")
        d = np.array(box[1]) - np.array(box[0]) if box else None
        if d is not None and d[2] > min(d[0], d[1]):
            text = "Ansichtsfläche je Bauteil (Raumseite, Wandfeld); Öffnungen der Wand jeder Größe ausgeschnitten"
        else:
            text = "Fläche in der Draufsicht: Umriss abzüglich Aussparungen"
        return v or 0.0, "m²", quelle, text, brutto
    if e.is_a("IfcWall"):
        v, quelle = wert("NetSideArea", "Qto_WallBaseQuantities")
        brutto, _ = wert("GrossSideArea", "Qto_WallBaseQuantities")
        return v or 0.0, "m²", quelle, "eine Seitenfläche der Wand nach Abzug der Öffnungen (ifc5d)", brutto
    if e.is_a("IfcCurtainWall"):
        v, quelle = wert("GrossSideArea", "Qto_CurtainWallQuantities")
        return v or 0.0, "m²", quelle, "Länge × Höhe der Fassade", None
    if e.is_a("IfcPlate"):
        v, quelle = wert("NetArea", "Qto_PlateBaseQuantities")
        if v is not None:
            return v, "m²", quelle, "Ansichtsfläche der Füllung (Glas, Paneel) zwischen Pfosten und Riegeln", None
    if e.is_a() in KOERPER:
        v, quelle = wert("NetVolume")
        text = ("Volumen, vom Builder berechnet" if e.is_a("IfcBuildingElementProxy")
                else "Volumen des Körpers nach Abzug der Aussparungen (ifc5d)")
        return v or 0.0, "m³", quelle, text, None
    return 1.0, "St", "Anzahl", "Stück (keine Regel für die Klasse)", None


def _zahl(v: float, stellen: int = 2) -> str:
    return f"{v:,.{stellen}f}".replace(",", " ").replace(".", ",")


def mengen_je_position(elemente, boxen) -> list[dict]:
    """One row per Bauteilschlüssel: count, summed quantity, unit, cost groups, source, how it is taken.
    `boxen`: {GlobalId: (min, max)} of the analysis (tells wall coverings from floors and ceilings)."""
    je = defaultdict(list)
    for e in elemente:
        k = ifcopenshell.util.element.get_pset(e, PSET_BAUTEIL, "Bauteilschluessel")
        if k:
            je[k].append(e)
    zeilen = []
    for k in sorted(je):
        werte = [_menge(e, boxen.get(e.GlobalId)) for e in je[k]]
        brutto = [w[4] for w in werte if w[4] is not None]
        zeilen.append(dict(
            schluessel=k, beschreibung=je[k][0].Description or "", anzahl=len(werte), menge=sum(w[0] for w in werte),
            einheit="/".join(sorted({w[1] for w in werte})), brutto=sum(brutto) if brutto else None,
            kg=", ".join(sorted({_kg(e) or OHNE for e in je[k]})),
            quelle=", ".join(sorted({w[2] for w in werte})), ermittlung="; ".join(sorted({w[3] for w in werte}))))
    return zeilen


def mengen_csv(zeilen) -> str:
    """Semicolon CSV with decimal commas (as lv.mengenliste_csv)."""
    rows = ["Bauteilschluessel;Beschreibung;Anzahl;Menge;Einheit;Brutto;KG;Quelle;Ermittlung"]
    for z in zeilen:
        menge = f"{z['menge']:.3f}".replace(".", ",")
        brutto = "" if z["brutto"] is None else f"{z['brutto']:.3f}".replace(".", ",")
        rows.append(f"{z['schluessel']};{z['beschreibung']};{z['anzahl']};{menge};{z['einheit']};{brutto};"
                    f"{z['kg']};{z['quelle']};{z['ermittlung']}")
    return "\n".join(rows) + "\n"


def spezifikation_von(projekt: str, paket: str | None = None):
    """The ``spezifikation`` module of the project package `paket` (e.g. "hofhaus"), or else of the package
    whose ``spezifikation.NAME`` starts the IfcProject name `projekt`; None when there is none."""
    import bauablauf.projekte as projekte
    if paket:
        return importlib.import_module(f"bauablauf.projekte.{paket}.spezifikation")
    for m in pkgutil.iter_modules(projekte.__path__):
        if m.ispkg and importlib.util.find_spec(f"bauablauf.projekte.{m.name}.spezifikation") is not None:
            S = importlib.import_module(f"bauablauf.projekte.{m.name}.spezifikation")
            if projekt.startswith(S.NAME):
                return S
    return None


def _soll_ziegelhof(S) -> Counter:
    """Ziegelhof's specification has no ``sollzahlen()``: windows and doors are tuples, type last."""
    raeume = [S.raeume(g) for g in range(len(S.GESCHOSSE))]
    soll = Counter()
    soll["Räume"] = sum(len(r) for r in raeume)
    for g, rr in enumerate(raeume):
        soll.update(f"Fenster {t}" for *_, t in S.fenster(g, rr))
        soll.update(f"Türen {t}" for *_, t in S.tueren(g, rr))
        soll["Akustiksegel"] += len(S.segel(rr))
    fassade = sum(1 for _, y in S.STUETZEN if y in (S.AY["A"], S.AY["D"]))
    soll["Stützen"] = fassade * (len(S.GESCHOSSE) - 1) + (len(S.STUETZEN) - fassade) * len(S.GESCHOSSE)
    return soll


def _spezifikation(f, elemente, S) -> list[tuple]:
    """(what, target, actual, difference) per count the specification gives."""
    soll = Counter(S.sollzahlen()) if hasattr(S, "sollzahlen") else _soll_ziegelhof(S)
    wort = getattr(S, "FENSTER_WORT", "Fenster")  # windows, or façade elements (curtain wall)
    ist = Counter({"Räume": len(f.by_type("IfcSpace")), "Stützen": len(f.by_type("IfcColumn"))})
    if "Unterzüge" in soll:
        ist["Unterzüge"] = len(f.by_type("IfcBeam"))
    for e in elemente:
        t = _typ(e)
        if ifcopenshell.util.element.get_aggregate(e) is not None:
            pass  # a part (sash or door of a curtain wall element) counts with its whole
        elif e.is_a("IfcWindow") or e.is_a("IfcCurtainWall"):
            ist[f"{wort} {t}"] += 1
        elif e.is_a("IfcDoor") and t:
            ist[f"Türen {t}"] += 1
        if t == "AKS":
            ist["Akustiksegel"] += 1
        if "Deckenplatten" in soll and e.is_a("IfcSlab") and \
                ifcopenshell.util.element.get_pset(e, PSET_BAUTEIL, "Herstellung") == "Fertigteil":
            ist["Deckenplatten"] += 1
    zeilen = []
    for k in sorted(set(soll) | {k for k in ist if k.startswith((wort, "Türen"))}):
        zeilen.append((k, soll[k], ist[k], ist[k] - soll[k]))
    return zeilen


def pruefen(pfad: Path, csv: Path | None = None, paket: str | None = None) -> list[str]:
    """The report's lines. For models of a project with a specification (found from the project name, or
    the package `paket`) and with `csv`, the quantities per position go there too."""
    f = ifcopenshell.open(str(pfad))
    elemente = [e for e in f.by_type("IfcElement") if not e.is_a("IfcFeatureElement")]
    projekt = f.by_type("IfcProject")[0].Name or pfad.stem
    S = spezifikation_von(projekt, paket)
    storeys = sorted(f.by_type("IfcBuildingStorey"), key=lambda s: s.Elevation or 0.0)
    namen = {s.id(): (s.Name or "?") for s in storeys}
    spalten = [namen[s.id()] for s in storeys]
    geschoss = {e.id(): _storey(e) for e in elemente}
    befunde = 0
    out = [f"# Prüfbericht {projekt}", "",
           f"`{pfad.name}`, {f.schema}: {len(elemente)} Bauteile, {len(f.by_type('IfcSpace'))} Räume, "
           f"{len(storeys)} Geschosse.", ""]

    # 1. per class and per Bauteilschlüssel, per storey
    tab = defaultdict(Counter)
    schl = defaultdict(Counter)
    for e in elemente:
        s = geschoss[e.id()]
        g = namen[s.id()] if s else OHNE
        tab[e.is_a()][g] += 1
        k = ifcopenshell.util.element.get_pset(e, PSET_BAUTEIL, "Bauteilschluessel")
        if k:
            schl[g][k] += 1
    kopf = spalten + ([OHNE] if any(OHNE in c for c in tab.values()) else [])
    out += ["## Bauteile je Klasse und Geschoss",
            "| Klasse | " + " | ".join(kopf) + " | Summe |", "|---|" + "---:|" * (len(kopf) + 1)]
    for cls in sorted(tab):
        out.append(f"| {cls} | " + " | ".join(str(tab[cls][g] or "") for g in kopf) + f" | {sum(tab[cls].values())} |")
    out += ["", "**Bauteilschlüssel je Geschoss:**", ""]
    for g in kopf:
        if schl[g]:
            out.append(f"- {g}: " + ", ".join(f"{k} {n}" for k, n in sorted(schl[g].items())))
    out.append("")

    # 2. against the specification
    if S is not None:
        zeilen = _spezifikation(f, elemente, S)
        out += [f"## {S.NAME.split()[-1]}: Anzahlen gegen die Spezifikation", "| | Soll | Ist | Differenz |",
                "|---|---:|---:|---:|"]
        out += [f"| {k} | {s} | {i} | {d:+d} |" for k, s, i, d in zeilen]
        abw = sum(1 for *_, d in zeilen if d)
        befunde += abw
        out += ["", f"{abw} Abweichungen.", ""]

    # 3. completeness
    template = ifcopenshell.util.pset.get_template("IFC4" if f.schema == "IFC4" else f.schema)

    def hat_qto_vorlage(cls):
        """True when IFC4 defines base quantities with a length, area or volume for the class."""
        k = cls[3:]
        vorlagen = [template.get_by_name(n) for n in (f"Qto_{k}BaseQuantities", f"Qto_{k}Quantities")]
        return any(q.TemplateType in ("Q_LENGTH", "Q_AREA", "Q_VOLUME")
                   for v in vorlagen if v for q in v.HasPropertyTemplates)

    ohne_schl = [e for e in elemente if not ifcopenshell.util.element.get_pset(e, PSET_BAUTEIL, "Bauteilschluessel")]
    ohne_gesch = [e for e in elemente if geschoss[e.id()] is None]
    ohne_qto, keine_vorlage = [], Counter()
    for e in elemente:
        if not hat_qto_vorlage(e.is_a()):
            keine_vorlage[e.is_a()] += 1
        elif not any(n.startswith("Qto_") for n in ifcopenshell.util.element.get_psets(e, qtos_only=True)):
            ohne_qto.append(e)
    out += ["## Vollständigkeit"]
    for titel, liste in (("ohne Bauteilschlüssel", ohne_schl), ("ohne Geschoss", ohne_gesch),
                         ("ohne Basismengen", ohne_qto)):
        out.append(f"- {titel}: {len(liste)}" + (f" ({_liste(liste)})" if liste else ""))
        befunde += len(liste)
    if keine_vorlage:
        out.append("- IFC4 kennt keine geometrischen Basismengen für: " + ", ".join(f"{k} ({n})" for k, n in sorted(keine_vorlage.items()))
                   + " (kein Befund)")
    out.append("")

    # 4. cost schedules
    if f.by_type("IfcCostSchedule"):
        oz_elemente = defaultdict(list)
        for e in elemente:
            for oz in (ifcopenshell.util.element.get_pset(e, PSET_ZUORDNUNG, "OZ") or "").split(";"):
                if oz:
                    oz_elemente[oz].append(e)
        positionen, verknuepft = [], set()
        for item in f.by_type("IfcCostItem"):
            if item.IsNestedBy:  # a title, not a position
                continue
            produkte = [p for rel in item.Controls for p in rel.RelatedObjects]
            verknuepft.update(p.id() for p in produkte)
            menge = sum(float(q[3]) for q in (item.CostQuantities or ()))
            positionen.append((item.Identification or "?", menge, bool(produkte or oz_elemente.get(item.Identification))))
        positionen.sort(key=lambda p: [int(x) if x.isdigit() else x for x in p[0].split(".")])
        zugeordnet = verknuepft | {e.id() for liste in oz_elemente.values() for e in liste}
        leer = [oz for oz, _, ok in positionen if not ok]
        frei = [e for e in elemente if e.id() not in zugeordnet]
        out += [f"## Positionen ({len(positionen)} in {len(f.by_type('IfcCostSchedule'))} Kostenplänen)"]
        for i in range(0, len(positionen), 5):
            out.append("- " + " · ".join(f"{oz} {m:,.3f}".replace(",", " ") for oz, m, _ in positionen[i:i + 5]))
        out += ["", f"- Positionen ohne Bauteile: {len(leer)}" + (f" ({', '.join(leer[:10])})" if leer else ""),
                f"- Bauteile in keiner Position: {len(frei)}" + (f" ({_liste(frei)})" if frei else ""), ""]
        befunde += len(leer) + len(frei)

    # 5. cost groups and overlaps, from the analysis
    a = analysieren(f)
    nach_id = {e.GlobalId: e for e in elemente}
    diff = Counter()
    verglichen = 0
    for z in a["elemente"]:
        e = nach_id.get(z["id"])
        kg = _kg(e) if e else None
        if kg is None:
            continue
        verglichen += 1
        if kg != z["kg"]:
            diff[(z["klasse"], kg, z["kg"])] += 1
    out += ["## Kostengruppe: getragen gegen Vorschlag der Analyse"]
    if not verglichen:
        out += ["Keine Bauteile mit DIN-276-Klassifikation im Modell.", ""]
    else:
        out += [f"{verglichen} Bauteile verglichen, {sum(diff.values())} abweichend.", ""]
        if diff:
            out += ["| Klasse | getragen | Vorschlag | Anzahl |", "|---|---|---|---:|"]
            out += [f"| {c} | {k} | {v} | {n} |" for (c, k, v), n in diff.most_common(10)]
            if len(diff) > 10:
                out.append(f"| … {len(diff) - 10} weitere Kombinationen | | | |")
            out.append("")
        befunde += sum(diff.values())

    je_gewerk = defaultdict(list)
    for z in a["elemente"]:  # elements the analysis has no rule for form a group of their own
        je_gewerk["ohne Regel" if "keine Regel" in z["grund"] else z["gewerk"]].append(z)
    paare = []
    for gewerk, zz in je_gewerk.items():
        lo = np.array([z["min"] for z in zz])
        hi = np.array([z["max"] for z in zz])
        for i in range(len(zz) - 1):
            ueber = np.minimum(hi[i], hi[i + 1:]) - np.maximum(lo[i], lo[i + 1:])
            treffer = np.all(ueber > TOLERANZ, axis=1)
            for j in np.nonzero(treffer)[0]:
                paare.append((float(np.prod(ueber[j])), gewerk, zz[i], zz[i + 1 + j]))
    paare.sort(key=lambda p: -p[0])
    out += [f"## Überschneidungen (Hüllquader, gleiches Gewerk, > {TOLERANZ * 100:g} cm): {len(paare)}"]
    if paare:
        out += ["| m³ | Gewerk | Bauteil | Bauteil |", "|---:|---|---|---|"]
        out += [f"| {v:.3f} | {g} | {x['klasse']} „{x['name']}“ | {y['klasse']} „{y['name']}“ |"
                for v, g, x, y in paare[:10]]
        out.append("")
    befunde += len(paare)

    # 6. quantities per position, projects with a specification only (no findings)
    if S is not None:
        zeilen = mengen_je_position(elemente, {z["id"]: (z["min"], z["max"]) for z in a["elemente"]})
        out += ["", "## Mengen je Position",
                "Je Bauteilschlüssel eine Position. Die Menge ist die Summe der Mengen im Modell; „Quelle“ nennt "
                "die Größe, „Ermittlung“ wie sie entsteht.", "",
                "| Schlüssel | Anzahl | Menge | Einheit | KG | Quelle | Ermittlung |", "|---|---:|---:|---|---|---|---|"]
        out += [f"| {z['schluessel']} | {z['anzahl']} | {_zahl(z['menge'])} | {z['einheit']} | {z['kg']} | "
                f"{z['quelle']} | {z['ermittlung']} |" for z in zeilen]
        out.append("")
        if csv is not None:
            csv.write_text(mengen_csv(zeilen), encoding="utf-8")
            out += [f"Als CSV: `{csv.name}`.", ""]

    out += [f"**Befunde: {befunde}**"]
    return out


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    paket = None
    if "--projekt" in args:
        i = args.index("--projekt")
        paket = args[i + 1]
        del args[i:i + 2]
    modell = Path(args[0]).resolve()
    bericht = Path(args[1]) if len(args) > 1 else modell.with_name(f"{modell.stem}_Pruefung.md")
    zeilen = pruefen(modell, bericht.with_name(f"{bericht.stem}_Mengen.csv"), paket)
    bericht.write_text("\n".join(zeilen) + "\n", encoding="utf-8")
    print("\n".join(zeilen))
    print(f"\nBericht: {bericht} ({len(zeilen)} Zeilen)")
