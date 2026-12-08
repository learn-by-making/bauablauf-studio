# SPDX-License-Identifier: GPL-3.0-or-later
"""Background jobs: every button runs the project's command-line scripts in a separate
Blender process (``blender -b --python …``), so the UI stays responsive, the user's scene
is never touched, and the code paths are exactly those of the command line.

A job is a list of steps (commands) run one after another. A timer polls the running
process, reads its log for progress, and redraws the panel."""

import json
import os
import re
import subprocess
import sys
import tempfile
import time
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable

import bpy

LOG_ORDNER = Path(tempfile.gettempdir()) / "bauablauf_4d"


@dataclass
class Schritt:
    titel: str
    befehl: list[str]
    bilder: int = 0  # PNGs this step saves (progress for stills)


@dataclass
class Auftrag:
    art: str  # "analyse" | "app" | "plan" | "render"
    schritte: list[Schritt]
    ifc: str
    ergebnis: str = ""  # file or folder to open when done
    fertig: Callable | None = None  # called with the job when all steps succeeded
    index: int = 0
    status: str = "laeuft"  # laeuft | fertig | fehler | abgebrochen
    meldung: str = ""
    fortschritt: float = 0.0
    log: Path | None = None
    beginn: float = field(default_factory=time.time)
    dauer: float = 0.0
    _proc: subprocess.Popen | None = None
    _logdatei: object = None
    _gelesen: int = 0
    _frames: tuple | None = None
    _frame: int = 0
    _bilder: int = 0

    @property
    def laeuft(self) -> bool:
        return self.status == "laeuft"

    @property
    def schritt_text(self) -> str:
        if not self.laeuft:
            return ""
        n = len(self.schritte)
        return f"{self.schritte[self.index].titel}" + (f" ({self.index + 1}/{n})" if n > 1 else "")


AUFTRAEGE: dict[str, Auftrag] = {}
ANALYSEN: dict[str, dict] = {}  # IFC path → summary of its last analysis


def blender_befehl(skript: Path, *args: str) -> list[str]:
    """A separate background Blender with the user's preferences (so Bonsai is enabled)."""
    # line-buffered stdout, so the log (and the progress read from it) is current
    return [bpy.app.binary_path, "-b", "--python-exit-code", "1",
            "--python-expr", "import sys; sys.stdout.reconfigure(line_buffering=True)",
            "--python", str(skript), "--", *map(str, args)]


def starten(auftrag: Auftrag) -> Auftrag:
    alt = AUFTRAEGE.get(auftrag.art)
    if alt and alt.laeuft:
        raise RuntimeError("Dieser Auftrag läuft bereits.")
    LOG_ORDNER.mkdir(parents=True, exist_ok=True)
    auftrag.log = LOG_ORDNER / f"{auftrag.art}_{time.strftime('%Y%m%d_%H%M%S')}.log"
    AUFTRAEGE[auftrag.art] = auftrag
    _schritt_starten(auftrag)
    if not bpy.app.timers.is_registered(_tick):
        bpy.app.timers.register(_tick, first_interval=0.5, persistent=True)
    return auftrag


def _schritt_starten(a: Auftrag) -> None:
    s = a.schritte[a.index]
    if a._logdatei:
        a._logdatei.close()
    a._logdatei = open(a.log, "ab")
    a._logdatei.write(f"\n===== {s.titel}\n{subprocess.list2cmdline(s.befehl)}\n\n".encode("utf-8"))
    a._logdatei.flush()
    a._frames, a._frame, a._bilder = None, 0, 0
    flags = getattr(subprocess, "CREATE_NO_WINDOW", 0) if sys.platform == "win32" else 0
    a._proc = subprocess.Popen(s.befehl, stdout=a._logdatei, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
                               cwd=str(Path(s.befehl[s.befehl.index("--python") + 1]).parent), creationflags=flags)


def abbrechen(art: str) -> None:
    a = AUFTRAEGE.get(art)
    if a and a.laeuft and a._proc:
        a._proc.kill()
        a._proc.wait()
        _beenden(a, "abgebrochen", "Abgebrochen.")


def _log_neu(a: Auftrag) -> str:
    """New log text since the last poll."""
    try:
        with open(a.log, "rb") as fh:
            fh.seek(a._gelesen)
            daten = fh.read()
            a._gelesen += len(daten)
    except OSError:
        return ""
    return daten.decode("utf-8", errors="replace")


FRAMES = re.compile(r"frames (\d+)\D(\d+)")
FRAME = re.compile(r"(?:Fra:|append frame )(\d+)", re.I)  # Blender 5: "Video append frame N"


def _fortschritt(a: Auftrag) -> None:
    text = _log_neu(a)
    if m := FRAMES.search(text):
        a._frames = (int(m.group(1)), int(m.group(2)))
    for m in FRAME.finditer(text):
        a._frame = max(a._frame, int(m.group(1)))
    a._bilder += text.count("Saved: '")
    s = a.schritte[a.index]
    if s.bilder:
        teil = min(1.0, a._bilder / s.bilder)
    elif a._frames and a._frame:
        f0, f1 = a._frames
        teil = min(1.0, max(0.0, (a._frame - f0) / max(1, f1 - f0)))
    else:
        teil = 0.0
    a.fortschritt = (a.index + teil) / len(a.schritte)


def log_ende(a: Auftrag, zeilen: int = 40) -> str:
    try:
        return "\n".join(a.log.read_text(encoding="utf-8", errors="replace").splitlines()[-zeilen:])
    except OSError:
        return ""


def _fehlertext(a: Auftrag) -> str:
    """A short, understandable reason from the log of a failed step."""
    ende = log_ende(a, 80)
    if "IfcWorkSchedule" in ende and "IndexError" in ende:
        return "Das IFC hat keinen Terminplan (IfcWorkSchedule). Zuerst „Plan übernehmen“."
    if "No module named 'ifcopenshell'" in ende or "No module named 'bonsai'" in ende:
        return "Im Hintergrund-Blender fehlt Bonsai/IfcOpenShell. Bonsai in den Einstellungen aktivieren und speichern."
    if "StopIteration" in ende and "storey" in ende:
        return "Geschoss nicht gefunden."
    zeilen = [z.strip() for z in ende.splitlines() if z.strip()
              and not z.strip().startswith(("Error: script failed", "Error: Not freed", "Blender "))]
    optionen = [z for z in zeilen if z.startswith(("--fokus=", "--geschoss="))]  # render_4d.py's own message
    if optionen:
        return optionen[-1]
    fehler = [z for z in zeilen if re.match(r"^[\w.]*(Error|Exception)\b", z)]
    return fehler[-1] if fehler else (zeilen[-1] if zeilen else "Unbekannter Fehler")


def _beenden(a: Auftrag, status: str, meldung: str) -> None:
    a.status, a.meldung = status, meldung
    a.dauer = time.time() - a.beginn
    if a._logdatei:
        a._logdatei.close()
        a._logdatei = None
    if status == "fertig":
        a.fortschritt = 1.0


def pruefen(a: Auftrag) -> None:
    """Advance one job: progress, next step, finish."""
    if not a.laeuft or a._proc is None:
        return
    _fortschritt(a)
    code = a._proc.poll()
    if code is None:
        return
    _fortschritt(a)
    s = a.schritte[a.index]
    if code != 0:
        _beenden(a, "fehler", f"{s.titel}: {_fehlertext(a)}")
        return
    if a.index + 1 < len(a.schritte):
        a.index += 1
        _schritt_starten(a)
        return
    _beenden(a, "fertig", "")
    if a.fertig:
        try:
            a.fertig(a)
        except Exception as ex:  # a broken result is an error of the job, not of Blender
            a.status, a.meldung = "fehler", f"{type(ex).__name__}: {ex}"


def _neu_zeichnen() -> None:
    wm = bpy.context.window_manager
    for win in getattr(wm, "windows", []):
        for area in win.screen.areas:
            if area.type == "VIEW_3D":
                area.tag_redraw()


def _tick():
    for a in list(AUFTRAEGE.values()):
        pruefen(a)
    try:
        _neu_zeichnen()
    except Exception:
        pass
    return 0.5 if any(a.laeuft for a in AUFTRAEGE.values()) else None


def warten(art: str, zeitlimit: float = 3600) -> Auftrag:
    """Block until the job is done (for scripts and tests; the UI uses the timer)."""
    a = AUFTRAEGE[art]
    ende = time.time() + zeitlimit
    while a.laeuft and time.time() < ende:
        pruefen(a)
        time.sleep(0.3)
    if a.laeuft:
        abbrechen(art)
    return a


def oeffnen(pfad: str | Path) -> None:
    """Open a file or folder with the system's default program (HTML → browser)."""
    if bpy.app.background or os.environ.get("BAUABLAUF_NICHT_OEFFNEN"):
        print("Bauablauf: würde öffnen:", pfad)
        return
    bpy.ops.wm.path_open(filepath=str(pfad))


# --- Analysis summary ------------------------------------------------------------------

def zusammenfassen(analyse: dict, ifc: str) -> dict:
    """The few numbers the panel shows, from an analysis (bauablauf-analyse/1).
    Defensive: the analysis format may grow."""
    el = analyse.get("elemente", [])
    n = len(el)
    geschosse = analyse.get("geschosse", [])
    # the names render_4d.py --geschoss takes: with the building ("Haus/EG") where another
    # building has a storey of that name (as bauablauf/zugehoerigkeit.py kennung)
    gebaeude_je_name = {}
    for g in geschosse:
        gebaeude_je_name.setdefault(g.get("name"), set()).add(g.get("gebaeude"))
    namen = []
    for g in sorted(geschosse, key=lambda g: g.get("hoehe", 0)):
        name = g.get("name")
        if name and len(gebaeude_je_name[name]) > 1:
            name = f"{g.get('gebaeude')}/{name}"
        if name and name not in namen:
            namen.append(name)
    stat = analyse.get("statistik", {})
    gewerke = sorted(((k, v.get("anzahl", 0)) for k, v in stat.items()), key=lambda kv: -kv[1])
    mit_kg = sum(1 for e in el if e.get("kg"))
    sicher = sum(1 for e in el if e.get("sicherheit") == "hoch")
    mittel = sum(1 for e in el if e.get("sicherheit") == "mittel")
    pruefen_ = sum(1 for e in el if e.get("sicherheit") == "niedrig")
    kg = Counter((e.get("kg") or "?")[:1] + "00" for e in el if e.get("kg"))
    gebaeude = []
    for gb in analyse.get("gebaeude", []):
        opt = {o.get("id"): o for o in gb.get("optionen", [])}.get(gb.get("empfohlen"), {})
        art = "Viertel" if opt.get("art") == "viertel" else ""
        gebaeude.append({"name": gb.get("gebaeude", "Gebäude"), "flaeche": gb.get("flaeche", 0),
                         "abschnitte": opt.get("k", 1), "art": art,
                         "geschnitten": opt.get("geschnitten_je_geschoss", opt.get("geschnitten", 0))})
    return {"ifc": ifc, "projekt": analyse.get("projekt", ""), "elemente": n,
            "geschosse": len({(g.get("gebaeude"), g.get("name")) for g in geschosse}), "geschoss_namen": namen,
            "gewerke": len(gewerke), "top_gewerke": gewerke[:6], "mit_kg": mit_kg, "kg_sicher": sicher, "kg_mittel": mittel,
            "kg_pruefen": pruefen_, "kg_gruppen": sorted(kg.items()), "gebaeude": gebaeude,
            "positionen": len(analyse.get("positionen", []))}


def analyse_laden(json_pfad: Path, ifc: str) -> dict:
    z = zusammenfassen(json.loads(Path(json_pfad).read_text(encoding="utf-8")), ifc)
    z["json"] = str(json_pfad)
    ANALYSEN[ifc] = z
    return z


_GEPRUEFT: set[str] = set()


def zusammenfassung(ifc, json_pfad: Path | None = None) -> dict | None:
    """The summary for this IFC: from this session, or from an analysis JSON written
    earlier next to it (newer than the IFC)."""
    if not ifc:
        return None
    if str(ifc) in ANALYSEN:
        return ANALYSEN[str(ifc)]
    if json_pfad and str(json_pfad) not in _GEPRUEFT:
        _GEPRUEFT.add(str(json_pfad))
        try:
            if json_pfad.is_file() and json_pfad.stat().st_mtime >= Path(ifc).stat().st_mtime:
                return analyse_laden(json_pfad, str(ifc))
        except Exception:
            pass
    return None
