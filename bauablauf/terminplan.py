"""Construction schedule (4D): IfcWorkSchedule with tasks linked to the elements they build.

Dates are calculated here, forward from the start date on a Monday–Friday
calendar (finish-to-start links), so the result does not depend on how a
viewer cascades a schedule. The IfcOpenShell API re-cascades dates (and
renumbers tasks) while sequences are being linked, so identifications and
times are written last, directly. A Mon–Fri IfcWorkCalendar is attached too,
so a re-cascade in Bonsai keeps counting working days.

Tasks are linked as outputs (IfcRelAssignsToProduct), which is what Bonsai's
4D animation shows as "being built". Tasks with a ``gruppe`` sit under a
summary task (e.g. one per construction section).
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta

import ifcopenshell
import ifcopenshell.api.control
import ifcopenshell.api.pset
import ifcopenshell.guid
import ifcopenshell.api.sequence
import ifcopenshell.util.date
import ifcopenshell.util.element

from .gewerke import FARBE, LOS_STUFE
from .modell import PSET_BAUTEIL, elemente
from .projekt import Vorgang


@dataclass
class Termin:
    vorgang: Vorgang
    start: date  # first working day
    ende: date  # last working day


def _naechster_arbeitstag(d: date) -> date:
    while d.weekday() >= 5:
        d += timedelta(days=1)
    return d


def _plus_arbeitstage(start: date, tage: int) -> date:
    """Last working day of a task that starts on `start` and lasts `tage` working days."""
    d, rest = start, tage - 1
    while rest > 0:
        d += timedelta(days=1)
        if d.weekday() < 5:
            rest -= 1
    return d


def termine(P) -> dict[str, Termin]:
    """Forward pass in any order; raises on unknown predecessors or cycles."""
    vorgaenge = {v.key: v for v in P.VORGAENGE}
    result: dict[str, Termin] = {}
    in_arbeit: set[str] = set()

    def berechne(key: str) -> Termin:
        if key in result:
            return result[key]
        if key in in_arbeit:
            raise ValueError(f"Zyklus im Terminplan bei {key}")
        in_arbeit.add(key)
        v = vorgaenge[key]
        start = P.BAUBEGINN
        if v.vorgaenger:
            start = max(berechne(k).ende for k in v.vorgaenger) + timedelta(days=1)
        start = _naechster_arbeitstag(start)
        result[key] = Termin(v, start, _plus_arbeitstage(start, v.dauer))
        return result[key]

    for v in P.VORGAENGE:
        berechne(v.key)
    return {v.key: result[v.key] for v in P.VORGAENGE}  # keep the project's order


TERMINPLAN = "Terminplan (Bauablauf-Studio)"  # name of the work schedule aus_plan writes


def folge(f: ifcopenshell.file, vorher, nachher) -> None:
    """Finish-to-start link, written directly: the API's assign_sequence re-cascades
    the whole schedule on every call, which is slow for hundreds of tasks — and our
    dates are written last anyway."""
    f.create_entity("IfcRelSequence", GlobalId=ifcopenshell.guid.new(), RelatingProcess=vorher,
                    RelatedProcess=nachher, SequenceType="FINISH_START")


def aus_plan(f: ifcopenshell.file, plan: dict) -> ifcopenshell.entity_instance:
    """Write a plan from the schedule engine (bauablauf-plan/1) as the model's only
    work schedule: one summary task per construction section, tasks linked to their
    elements by GlobalId, Mon–Fri calendar.

    A split element (task field ``anteile``: an in-situ slab the sketch builds section by
    section) is an output of every task it has a share in; each such task carries its
    shares as ``LVS_Vorgang.Anteile`` = "GlobalId:x0,y0,x1,y1;…" (plan bounds of the share in
    IFC coordinates: the plan's local ones + ``ursprung``), for render_4d.py to cut the element."""
    for alt in f.by_type("IfcWorkSchedule"):
        ifcopenshell.api.sequence.remove_work_schedule(f, work_schedule=alt)
    for alt in f.by_type("IfcWorkPlan"):
        ifcopenshell.api.sequence.remove_work_plan(f, work_plan=alt)
    start = date.fromisoformat(plan["start"])
    work_plan = ifcopenshell.api.sequence.add_work_plan(f, name=f"Bauablauf {plan['projekt']}")
    schedule = ifcopenshell.api.sequence.add_work_schedule(f, name=TERMINPLAN, work_plan=work_plan)
    ifcopenshell.api.sequence.edit_work_schedule(
        f, work_schedule=schedule,
        attributes={"PredefinedType": "PLANNED", "StartTime": datetime.combine(start, time(7)).isoformat()},
    )
    calendar = ifcopenshell.api.sequence.add_work_calendar(f, name="5-Tage-Woche")
    work_time = ifcopenshell.api.sequence.add_work_time(f, work_calendar=calendar, time_type="WorkingTimes")
    pattern = ifcopenshell.api.sequence.assign_recurrence_pattern(f, parent=work_time, recurrence_type="WEEKLY")
    ifcopenshell.api.sequence.edit_recurrence_pattern(f, recurrence_pattern=pattern,
                                                      attributes={"WeekdayComponent": [1, 2, 3, 4, 5]})
    root = ifcopenshell.api.sequence.add_task(f, work_schedule=schedule, name=plan["projekt"], predefined_type="CONSTRUCTION")
    nach_guid = {e.GlobalId: e for e in f.by_type("IfcElement")}
    gruppen, tasks = {}, {}
    for v in plan["vorgaenge"]:
        if v["abschnitt"] not in gruppen:
            gruppen[v["abschnitt"]] = ifcopenshell.api.sequence.add_task(
                f, parent_task=root, name=v["abschnitt"], predefined_type="CONSTRUCTION")
        task = ifcopenshell.api.sequence.add_task(
            f, parent_task=gruppen[v["abschnitt"]], name=v["name"],
            predefined_type="INSTALLATION" if v["gruppe"] == "TGA" else "CONSTRUCTION")
        task.Description = v["gewerk"]
        ifcopenshell.api.sequence.add_task_time(f, task=task)
        ifcopenshell.api.control.assign_control(f, relating_control=calendar, related_objects=[task])
        for gid in v["elemente"]:
            if gid in nach_guid:
                ifcopenshell.api.sequence.assign_product(f, relating_product=nach_guid[gid], related_object=task)
        eigen = {}
        if anteile := anteile_text(v, plan.get("ursprung")):
            eigen["Anteile"] = anteile
        if farbe := eigene_farbe(v["gewerk"], plan.get("farben")):
            eigen["Farbe"] = farbe
        if eigen:
            pset = ifcopenshell.api.pset.add_pset(f, product=task, name="LVS_Vorgang")
            ifcopenshell.api.pset.edit_pset(f, pset=pset, properties=eigen)
        tasks[v["id"]] = task
    for v in plan["vorgaenge"]:
        for vor in v["vor"]:
            folge(f, tasks[vor], tasks[v["id"]])

    def zeiten(task, s: str, e: str, dauer: int | None) -> None:
        tt = task.TaskTime or ifcopenshell.api.sequence.add_task_time(f, task=task)
        tt.ScheduleStart = f"{s}T07:00:00"
        tt.ScheduleFinish = f"{e}T16:00:00"
        tt.DurationType = "WORKTIME"
        if dauer is not None:
            tt.ScheduleDuration = ifcopenshell.util.date.datetime2ifc(timedelta(days=dauer), "IfcDuration")

    root.Identification = "P"
    zeiten(root, plan["start"], plan["ende"], None)
    for i, (name, gruppe) in enumerate(gruppen.items(), 1):
        teil = [v for v in plan["vorgaenge"] if v["abschnitt"] == name]
        gruppe.Identification = f"A{i}"
        zeiten(gruppe, min(v["start"] for v in teil), max(v["ende"] for v in teil), None)
    for v in plan["vorgaenge"]:
        tasks[v["id"]].Identification = v["id"]
        zeiten(tasks[v["id"]], v["start"], v["ende"], v["dauer"])
    return schedule


def eigene_farbe(gewerk: str, farben: dict | None) -> str | None:
    """The project's own colour of a trade from the plan's ``farben`` (#rrggbb), or None: only for a trade
    with a trade colour of its own (gewerke.py) whose colour in the plan differs from it. Written as
    ``LVS_Vorgang.Farbe``, so the film (--farbe=gewerk) shows the colours set in the app. A task named after a lot
    of one work step („Fenster“, gewerke.LOS_STUFE) counts as that step, as in the film."""
    gewerk = gewerk if gewerk in FARBE else LOS_STUFE.get(gewerk, gewerk)
    standard = FARBE.get(gewerk)
    farbe = (farben or {}).get(gewerk)
    if not standard or not isinstance(farbe, str) or not re.fullmatch(r"#[0-9a-fA-F]{6}", farbe):
        return None
    return farbe.lower() if farbe.lower() != standard.lower() else None


def anteile_text(vorgang: dict, ursprung=None) -> str:
    """The task's split elements as "GlobalId:x0,y0,x1,y1;…" in IFC coordinates; "" without any."""
    ox, oy = (list(ursprung or ()) + [0.0, 0.0])[:2]
    teile = []
    for gid, a in sorted((vorgang.get("anteile") or {}).items()):
        x0, y0, x1, y1 = a["bereich"]
        teile.append(f"{gid}:" + ",".join(f"{w:.3f}" for w in (x0 + ox, y0 + oy, x1 + ox, y1 + oy)))
    return ";".join(teile)


def anteile_lesen(text: str) -> dict[str, tuple[float, float, float, float]]:
    """Read LVS_Vorgang.Anteile back: GlobalId → (x0, y0, x1, y1)."""
    out = {}
    for teil in filter(None, (text or "").split(";")):
        gid, _, werte = teil.partition(":")
        out[gid] = tuple(float(w) for w in werte.split(","))
    return out


def vorgang_elemente(f: ifcopenshell.file, v: Vorgang) -> list:
    return [e for key in v.bauteile for e in elemente(f, key, v.geschoss, v.bauabschnitt)]


def pruefen(f: ifcopenshell.file, P) -> list[str]:
    """What is wrong in the link tasks ↔ elements: elements with a Bauteilschlüssel that no task builds
    or more than one does, and tasks that name Bauteilschlüssel but find no element. Empty: all fine.
    A task without Bauteilschlüssel is a pure step (site set-up, drying, handover) and is fine."""
    gebaut: dict[int, list[str]] = {}
    meldungen = []
    for v in P.VORGAENGE:
        els = vorgang_elemente(f, v)
        if v.bauteile and not els:
            meldungen.append(f"{v.key} ({v.name}): kein Element für {', '.join(v.bauteile)}"
                             + (f" im {v.geschoss}" if v.geschoss else ""))
        for e in els:
            gebaut.setdefault(e.id(), []).append(v.key)
    for e in f.by_type("IfcElement"):
        p = ifcopenshell.util.element.get_pset(e, PSET_BAUTEIL)
        if not p or "Bauteilschluessel" not in p:
            continue
        keys = gebaut.get(e.id(), [])
        if len(keys) != 1:
            meldungen.append(f"{p['Bauteilschluessel']} {e.Name}: "
                             + (f"von {len(keys)} Vorgängen gebaut ({', '.join(keys)})" if keys else "von keinem Vorgang gebaut"))
    return meldungen


def schreiben(f: ifcopenshell.file, plan: dict[str, Termin], P) -> ifcopenshell.entity_instance:
    work_plan = ifcopenshell.api.sequence.add_work_plan(f, name=f"Bauablauf {P.PROJEKT_NAME}")
    schedule = ifcopenshell.api.sequence.add_work_schedule(f, name="Terminplan", work_plan=work_plan)
    ifcopenshell.api.sequence.edit_work_schedule(
        f, work_schedule=schedule,
        attributes={"PredefinedType": "PLANNED", "StartTime": datetime.combine(P.BAUBEGINN, time(7)).isoformat()},
    )
    calendar = ifcopenshell.api.sequence.add_work_calendar(f, name="5-Tage-Woche")
    work_time = ifcopenshell.api.sequence.add_work_time(f, work_calendar=calendar, time_type="WorkingTimes")
    pattern = ifcopenshell.api.sequence.assign_recurrence_pattern(f, parent=work_time, recurrence_type="WEEKLY")
    ifcopenshell.api.sequence.edit_recurrence_pattern(
        f, recurrence_pattern=pattern, attributes={"WeekdayComponent": [1, 2, 3, 4, 5]}
    )

    root = ifcopenshell.api.sequence.add_task(
        f, work_schedule=schedule, name=P.PROJEKT_NAME, predefined_type="CONSTRUCTION"
    )
    gruppen = {}
    for key, name in P.GRUPPEN.items():
        gruppen[key] = ifcopenshell.api.sequence.add_task(f, parent_task=root, name=name, predefined_type="CONSTRUCTION")

    tasks = {}
    for key, termin in plan.items():
        v = termin.vorgang
        parent = gruppen[v.gruppe] if v.gruppe else root
        predefined = "INSTALLATION" if v.gewerk in getattr(P, "TGA_GEWERKE", ()) else "CONSTRUCTION"
        task = ifcopenshell.api.sequence.add_task(f, parent_task=parent, name=v.name, predefined_type=predefined)
        task.Description = v.gewerk
        ifcopenshell.api.sequence.add_task_time(f, task=task)
        ifcopenshell.api.control.assign_control(f, relating_control=calendar, related_objects=[task])
        for element in vorgang_elemente(f, v):
            ifcopenshell.api.sequence.assign_product(f, relating_product=element, related_object=task)
        tasks[key] = task

    for v in P.VORGAENGE:
        for vorgaenger in v.vorgaenger:
            folge(f, tasks[vorgaenger], tasks[v.key])

    # Last: our own identifications and dates, untouched by any cascade
    def zeiten(task, start: date, ende: date, dauer: int | None) -> None:
        task_time = task.TaskTime or ifcopenshell.api.sequence.add_task_time(f, task=task)
        task_time.ScheduleStart = datetime.combine(start, time(7)).isoformat()
        task_time.ScheduleFinish = datetime.combine(ende, time(16)).isoformat()
        task_time.DurationType = "WORKTIME"
        if dauer is not None:
            task_time.ScheduleDuration = ifcopenshell.util.date.datetime2ifc(timedelta(days=dauer), "IfcDuration")

    alle = list(plan.values())
    root.Identification = "P"
    zeiten(root, min(t.start for t in alle), max(t.ende for t in alle), None)
    for key, gruppe in gruppen.items():
        teil = [t for t in alle if t.vorgang.gruppe == key]
        gruppe.Identification = key
        zeiten(gruppe, min(t.start for t in teil), max(t.ende for t in teil), None)
    for key, termin in plan.items():
        tasks[key].Identification = key
        zeiten(tasks[key], termin.start, termin.ende, termin.vorgang.dauer)
    return schedule
