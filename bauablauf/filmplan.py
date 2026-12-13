"""Filmplan: what the 4D film decides about *when* and *which piece*, without Blender.

    plan = Filmplan(f, zug, bild_von, versatz_z)
    plan.beginn()    # {element id: Beginn(bild, wegen)}: elements without a task of their own
    plan.stuecke()   # [Stueck]: split elements, one piece per task (Blender cuts them)
    plan.wachsen(masse, klassen)  # [(key, axis, start, end)]: how elements grow during their task
    plan.im_schnitt_versteckt(key, masse, mitte_y)  # hidden in the cutaway
    plan.ueber_geschoss(key, masse, g) / unter_geschoss(...)  # hidden in a storey section
    plan.geschoss_daten(g)  # 4 dates over the tasks of storey g
    plan.ausschnitt(masse, abschnitt)  # Ausschnitt(lo, hi, anzahl): what the camera frames
    plan.farbe_im_bau(key, bild)  # --farbe=gewerk: linear RGB of an object while in construction, or None
    plan.legende()  # --farbe=gewerk: [(trade, linear RGB)] of the film, in the order of work

Time is in frames: `bild_von(datetime) → frame` is the film's clock (blender/render_4d.py gives
Bonsai's). Geometry comes from Blender as plain boxes (`Masse`), keyed by
`(element id, task id)` for a piece of a split element and `(element id, None)` otherwise.
Needs only ifcopenshell, `zugehoerigkeit.py`, `terminplan.anteile_lesen` and the trade colours of
`gewerke.py`.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import NamedTuple

import ifcopenshell
import ifcopenshell.util.date
import ifcopenshell.util.element
import ifcopenshell.util.sequence

from .gewerke import FARBE, LOS_STUFE, STUFEN
from .terminplan import anteile_lesen
from .zugehoerigkeit import Zugehoerigkeit

# Rooms and openings are data, not things to see
NICHT_ZEIGEN = ("IfcSpace", "IfcOpeningElement")

# Growing: linear services along their longest local axis, slabs and coverings poured across
# (local x), everything else rises (local z). Columns before walls, segments first.
LINEAR = ("IfcDuctSegment", "IfcPipeSegment", "IfcCableCarrierSegment")
SWEEP = ("IfcSlab", "IfcCovering")
ZUERST = {"IfcColumn": 0, "IfcWall": 1, "IfcDuctSegment": 0, "IfcPipeSegment": 0, "IfcCableCarrierSegment": 0}
MIN_BILDER = 2  # a task grows its elements over at least this many frames
GRUEN = (0.0, 1.0, 0.0)  # Bonsai's colour of an element under construction (its default colour scheme)


@dataclass
class Masse:
    """An object's box as Blender measures it."""
    lo: tuple  # (x, y, z) world box, Blender z
    hi: tuple
    groesse: tuple  # size of the local box (the object's own axes)
    ort: tuple  # the object's location


class Beginn(NamedTuple):
    bild: float  # frame the element appears
    wegen: str  # "baugruppe": with its assembly's first task · "geschoss": when its storey's last task ends


@dataclass
class Stueck:
    """One piece of a split element: the share one task builds."""
    element: object
    vorgang: object  # the IfcTask
    bereich: tuple  # plan bounds (x0, y0, x1, y1), IFC coordinates
    anfang: float  # frames of the task
    ende: float


class Ausschnitt(NamedTuple):
    lo: tuple  # (x, y, z) world box of the framed objects, Blender z
    hi: tuple
    anzahl: int  # objects in it


class Filmplan:
    def __init__(self, f: ifcopenshell.file, zug: Zugehoerigkeit, bild_von, versatz_z: float = 0.0):
        self.f = f
        self.zug = zug
        self.bild_von = bild_von
        self.versatz_z = versatz_z
        self._geschoss = {}
        self._markiert = None
        self._baut = None

    # --- helpers ---
    def geschoss_von(self, e):
        if e.id() not in self._geschoss:
            self._geschoss[e.id()] = self.zug.geschoss_von(e)
        return self._geschoss[e.id()]

    def _start(self, task) -> float:
        return self.bild_von(ifcopenshell.util.date.ifc2datetime(task.TaskTime.ScheduleStart))

    def _ende(self, task) -> float:
        return self.bild_von(ifcopenshell.util.date.ifc2datetime(task.TaskTime.ScheduleFinish))

    def boden_z(self, g) -> float:
        """The floor of storey g in Blender z."""
        return g.hoehe_m + self.versatz_z

    def _entity(self, key):
        return self.f.by_id(key[0])

    def _vorgaenge(self) -> list:
        """Every task with a time."""
        return [t for t in self.f.by_type("IfcTask") if t.TaskTime]

    # --- when an element appears ---
    def beginn(self) -> dict[int, Beginn]:
        """Elements without a task of their own that the film must still time (Bonsai would show
        them from the first frame). A part of an assembly (a mullion, a pane, a flight) appears with
        the first task of the first whole up its chain that has one. Any other element without a
        task (a kitchenette no trade builds) appears when the last task of its storey ends; in a
        storey without tasks it is left as Bonsai shows it. Rooms and openings are left out."""
        erster = {}  # element id → frame its first task starts
        for task in self._vorgaenge():
            s = self._start(task)
            for e in ifcopenshell.util.sequence.get_task_outputs(task):
                erster[e.id()] = min(s, erster.get(e.id(), s))
        ende_im = {}  # (building, storey) → frame its last task ends
        for task in self._vorgaenge():
            c = self._ende(task)
            for e in ifcopenshell.util.sequence.get_task_outputs(task):
                g = self.geschoss_von(e)
                ende_im[g.gebaeude, g.name] = max(c, ende_im.get((g.gebaeude, g.name), c))
        out = {}
        for e in self.f.by_type("IfcProduct"):
            if e.id() in erster or e.is_a() in NICHT_ZEIGEN:
                continue
            ganzes = next((x for x in self.zug.kette_von(e)[1:] if x.id() in erster), None)
            if ganzes is not None:
                out[e.id()] = Beginn(erster[ganzes.id()], "baugruppe")
                continue
            g = self.geschoss_von(e)
            if (g.gebaeude, g.name) in ende_im:
                out[e.id()] = Beginn(ende_im[g.gebaeude, g.name], "geschoss")
        return out

    # --- split elements ---
    def _anteile(self) -> dict[int, list]:
        """Element id → [(task, bounds)] for every element a timed task has a share of
        (LVS_Vorgang.Anteile)."""
        geteilt = {}
        for task in self._vorgaenge():
            anteile = anteile_lesen(ifcopenshell.util.element.get_pset(task, "LVS_Vorgang", "Anteile") or "")
            for e in ifcopenshell.util.sequence.get_task_outputs(task) if anteile else ():
                if e.GlobalId in anteile:
                    geteilt.setdefault(e.id(), []).append((task, anteile[e.GlobalId]))
        return geteilt

    def anzahl_geteilt(self) -> int:
        """Elements with at least one share (also those the film leaves whole)."""
        return len(self._anteile())

    def stuecke(self) -> list[Stueck]:
        """An in-situ slab the plan builds section by section is an output of several tasks, each
        with its share's plan bounds. The film shows it as one piece per share, each with its own
        task. An element with a single share stays whole."""
        out = []
        for eid, teile in self._anteile().items():
            if len(teile) < 2:
                continue
            for task, bereich in teile:
                out.append(Stueck(self.f.by_id(eid), task, bereich, self._start(task), self._ende(task)))
        return out

    # --- growing ---
    def wachsen(self, masse: dict, klassen) -> list[tuple]:
        """How the elements of each task grow: [(key, axis, start frame, end frame)], axis 0/1/2 =
        local x/y/z of the object. Only elements of `klassen` (IFC classes) grow, and not walls
        with a window (a rising wall would slice through it). Elements of one task grow one after
        another: columns before walls, segments first, then across the section (by x, then y, on
        0,1 m); each starts at i × 0,6 of the task and takes 0,4 of it, one alone the whole task.
        A piece grows with its own task."""
        out = []
        for task in self.f.by_type("IfcTask"):
            outputs = ifcopenshell.util.sequence.get_task_outputs(task)
            if not outputs or not task.TaskTime:
                continue
            s, c = self._start(task), self._ende(task)
            items = []
            for e in outputs:
                key = (e.id(), task.id()) if (e.id(), task.id()) in masse else (e.id(), None)
                if key in masse and any(e.is_a(k) for k in klassen) and not _mit_fenster(e):
                    items.append((e, key))
            if not items:
                continue
            items.sort(key=lambda ek: (ZUERST.get(ek[0].is_a(), 2), round(masse[ek[1]].ort[0], 1),
                                       round(masse[ek[1]].ort[1], 1)))
            n = len(items)
            dauer = max(c - s, MIN_BILDER)
            for i, (e, key) in enumerate(items):
                anfang = s + (0.6 * dauer * i / (n - 1) if n > 1 else 0)
                ende = anfang + (0.4 * dauer if n > 1 else dauer)
                out.append((key, _achse(e, masse[key]), anfang, ende))
        return out

        # --- colour while in construction (--farbe=gewerk) ---
    def _gewerk(self, task) -> str | None:
        """The trade of a task (Description, the suffix „(…)“ of a step split by Vergabeeinheit cut
        off) if it has a trade colour, else None. A lot name of one work step (gewerke.LOS_STUFE) counts
        as that step."""
        name = task.Description or ""
        for n in (name, re.sub(r" \([^)]*\)$", "", name)):
            if n in FARBE:
                return n
        return LOS_STUFE.get(name)

    def farbe(self, task) -> tuple | None:
        """The colour of a task in the film, linear RGB: the project's own colour (LVS_Vorgang.Farbe, written
        from the app's plan), else the trade colour (gewerke.py) of its trade, else None for a trade without
        one (Bonsai's green stays)."""
        g = self._gewerk(task)
        eigen = ifcopenshell.util.element.get_pset(task, "LVS_Vorgang", "Farbe") if g else None
        if isinstance(eigen, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", eigen):
            return _linear(eigen)
        return _linear(FARBE[g]) if g else None

    def farbe_im_bau(self, key, bild: float | None = None) -> tuple | None:
        """The colour of an object while its task builds it (--farbe=gewerk), linear RGB, or None (Bonsai's
        green stays). A piece (element id, task id) takes its own task's; a whole element (element id, None)
        the one of its tasks that starts at frame `bild` (Bonsai keys its green at round(start)), without
        `bild` its first; None when no task of the element starts there."""
        eid, tid = key
        if self._baut is None:  # element id → its timed tasks, by start
            self._baut = {}
            for t in sorted(self._vorgaenge(), key=self._start):
                for e in ifcopenshell.util.sequence.get_task_outputs(t):
                    self._baut.setdefault(e.id(), []).append(t)
        tasks = self._baut.get(eid, [])
        if tid is not None:
            tasks = [t for t in tasks if t.id() == tid]
        elif bild is not None:
            tasks = [t for t in tasks if round(self._start(t)) == round(bild)]
        return self.farbe(tasks[0]) if tasks else None

    def farbschluessel(self, key, schluessel) -> list[tuple | None]:
        """--farbe=gewerk: what becomes of an object's colour keys [(frame, linear RGB)] as Bonsai sets them (green at
        the start of each task that builds it, its own colour at the task's end): per key None (stays) or (linear RGB,
        interpolation). A green key whose task has a colour (farbe_im_bau) takes it and holds it (CONSTANT) until the
        next key, the end of the task: the trade colour stands full while the task builds, then the end colour; no
        fade. The end key after it holds its colour (CONSTANT) too, so an element built by a second task keeps its
        own colour until that task starts instead of blending into the next trade colour. A key that stays keeps
        Bonsai's fade (green, or a trade without a colour)."""
        out, umgefaerbt = [], False
        for bild_i, rgb in schluessel:
            gruen = all(abs(c - g) < 1e-6 for c, g in zip(rgb, GRUEN))
            neu = self.farbe_im_bau(key, bild_i) if gruen else None
            davor, umgefaerbt = umgefaerbt, neu is not None
            if neu is not None:
                out.append((neu, "CONSTANT"))
            elif davor and not gruen:
                # the key at the end of a recoloured task: Blender's interpolation of a key governs the segment up to
                # the next one, so it holds the element's own colour until a next task starts (no blend into it)
                out.append((tuple(rgb), "CONSTANT"))
            else:
                out.append(None)
        return out

    def legende(self, sichtbar=None) -> list[tuple[str, tuple]]:
        """The trades of the film that have a colour, each once, in the order of work (gewerke.py):
        [(trade, linear RGB)]. Only timed tasks that build something count; with `sichtbar` (the keys of
        the objects the film shows: not hidden by --schnitt, --geschoss or --schnittmodell) only tasks that
        build one of them: a piece (element id, task id) counts for its own task, a whole element for each."""
        da = {}
        for t in self._vorgaenge():
            outputs = ifcopenshell.util.sequence.get_task_outputs(t)
            if sichtbar is not None:
                outputs = [e for e in outputs if (e.id(), t.id()) in sichtbar or (e.id(), None) in sichtbar]
            if outputs and (g := self._gewerk(t)) and g not in da:
                da[g] = self.farbe(t)
        reihe = [s.name for s in STUFEN]
        return sorted(da.items(), key=lambda x: reihe.index(x[0]))

    # --- framing ---
    def ausschnitt(self, masse: dict, abschnitt: str | None) -> Ausschnitt:
        """The box the camera frames: every object except rooms and openings, or with a
        construction section (`--fokus`) only the objects of elements built in it (a piece counts
        with its own box, like every object of its element)."""
        boxen = [m for key, m in masse.items()
                 if self._entity(key).is_a() not in NICHT_ZEIGEN
                 and (abschnitt is None or any(a.name == abschnitt for a in self.zug.abschnitte_von(self._entity(key))))]
        lo = tuple(min(m.lo[i] for m in boxen) for i in range(3))
        hi = tuple(max(m.hi[i] for m in boxen) for i in range(3))
        return Ausschnitt(lo, hi, len(boxen))

    # --- cutaway ---
    def im_schnitt_versteckt(self, key, masse: dict, mitte_y: float) -> bool:
        """Hidden in the cutaway: the façade facing the camera (LVS_Bauteil.Seite Süd/Ost) and,
        in a model without marks (LVS_Bauteil.Schnitt), the partitions with their paint and
        doors whose centre lies south of `mitte_y` (the middle of the framed view). Schnitt =
        „ausblenden“ hides, „sichtbar“ keeps."""
        if self._markiert is None:
            self._markiert = any(_pset(self._entity(k), "Schnitt") for k in masse
                                 if self._entity(k).is_a() not in NICHT_ZEIGEN)
        e = self._entity(key)
        marke = _pset(e, "Schnitt")
        fassade = _pset(e, "Seite") in ("Süd", "Ost")
        ausbau = ((e.is_a("IfcWall") and e.PredefinedType == "PARTITIONING")
                  or (e.is_a("IfcCovering") and e.PredefinedType == "CLADDING")
                  or (e.is_a("IfcDoor") and not fassade))
        m = masse[key]
        trennwand = not self._markiert and ausbau and (m.lo[1] + m.hi[1]) / 2 < mitte_y
        return (fassade or trennwand or marke == "ausblenden") and marke != "sichtbar"

    # --- storey section ---
    def ueber_geschoss(self, key, masse: dict, g) -> bool:
        """Above the section of storey g: in a higher storey, or g's own ceiling or roof (a slab or
        covering starting more than 2 m above its floor; floors, screed and seating tiers stay,
        suspended ceilings too: they are see-through)."""
        e = self._entity(key)
        eigenes = self.geschoss_von(e)
        oben = eigenes.hoehe_m > g.hoehe_m + 0.01
        eigene_decke = ((eigenes.gebaeude, eigenes.name) == (g.gebaeude, g.name)
                        and e.is_a() in ("IfcSlab", "IfcCovering")
                        and masse[key].lo[2] > self.boden_z(g) + 2.0
                        and not (e.is_a("IfcCovering") and e.PredefinedType == "CEILING"))
        return oben or eigene_decke

    def unter_geschoss(self, key, masse: dict, g) -> bool:
        """In a lower storey than g."""
        return self.geschoss_von(self._entity(key)).hoehe_m < g.hoehe_m - 0.01

    def geschoss_daten(self, g) -> list[str]:
        """Four dates (ISO) spread over the tasks that build storey g: at 0,12, 0,40, 0,70 and
        the end of their span. ValueError if no task builds in g."""
        tasks = [t for t in self._vorgaenge() if any(
            (x := self.geschoss_von(e)).gebaeude == g.gebaeude and x.name == g.name
            for e in ifcopenshell.util.sequence.get_task_outputs(t))]
        if not tasks:
            raise ValueError("kein Vorgang baut in diesem Geschoss")
        t0 = min(ifcopenshell.util.date.ifc2datetime(t.TaskTime.ScheduleStart) for t in tasks)
        t1 = max(ifcopenshell.util.date.ifc2datetime(t.TaskTime.ScheduleFinish) for t in tasks)
        return [(t0 + (t1 - t0) * q).date().isoformat() for q in (0.12, 0.40, 0.70, 1.0)]


def _linear(hex_: str) -> tuple:
    """#rrggbb (sRGB, as the app shows it) → linear RGB, as Blender's object colour takes it."""
    k = [int(hex_[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in k)


def _pset(e, name):
    return ifcopenshell.util.element.get_pset(e, "LVS_Bauteil", name)


def _mit_fenster(e) -> bool:
    return e.is_a("IfcWall") and any(rel.RelatedOpeningElement.HasFillings
                                     and any(fill.RelatedBuildingElement.is_a("IfcWindow")
                                             for fill in rel.RelatedOpeningElement.HasFillings)
                                     for rel in e.HasOpenings)


def _achse(e, m: Masse) -> int:
    if e.is_a() in SWEEP:
        return 0
    if e.is_a() in LINEAR:
        return max(range(3), key=lambda i: m.groesse[i])
    return 2
