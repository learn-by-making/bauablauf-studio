# SPDX-License-Identifier: GPL-3.0-or-later
"""Render Bonsai's 4D construction animation headless, with growing elements.

    blender -b --python blender/render_4d.py -- MODEL.ifc OUT_DIR [--stills] [--schnitt] [--fpw=30]
    blender -b --python blender/render_4d.py -- MODEL.ifc OUT_DIR --ansichten

Bonsai loads the IFC and builds its own construction-sequence animation from
the work schedule (elements appear when their task starts, green while in
progress). On top of that, this script makes every element *grow* during its
task: walls and columns rise from the floor, slabs are poured across the
section, ducts, pipes and cable trays run along their length. Elements of the
same task grow one after another, not all at once.

  --stills     5 PNG frames instead of the video (quick check)
  --schnitt    cutaway: hide the façade facing the camera (LVS_Bauteil.Seite =
               Süd/Ost) and the partitions in the southern half, and look from
               near ground level, so the services under the ceilings are visible
  --geschoss=G storey section: hide everything above storey G (its own slab
               included) and look down into it; renders 4 PNGs at dates spread
               over that storey's tasks (or --daten=YYYY-MM-DD,...). G is the storey's
               name as the analysis gives it ("Erdgeschoss", "EG (2)", "Haus/EG" where
               two buildings have an "EG") or its key in LVS_Bauteil.Geschoss ("2OG")
  --schnittmodell[=Q]  section model: cut the whole building with a vertical plane (east–west)
               at the share Q of its depth from the south (default 0.17: through the south
               wing), leave out everything south of it and look at the cut from the south
  --fokus=BA   frame the camera on one construction section: its full name ("Haus BA2") or, if
               unique, the short one ("BA2"); from the plan in the IFC, else LVS_Bauteil.Bauabschnitt
  --video      with --geschoss: render the storey section as a video over the whole
               schedule (same frames as the other clips, so they can be combined)
  --farbe=gewerk  while in construction each element shows its trade colour (the colour of its
               task's trade, bauablauf/gewerke.py, as in the app) instead of Bonsai's green, full
               until the task's end and then its own colour until a next task starts (no fade), and a
               legend of the film's trades sits in the frame; a task named after a lot of one work step
               ("Fenster", gewerke.LOS_STUFE) takes that step's colour; any other trade without a
               colour stays green.
               Default (--farbe=gruen or no option): green, as before
  --fpw=N      frames per real week (default 30)
  --zoom=F     camera F times closer in the perspective views (default 1; e.g. 1.4 for a
               larger building in the frame)
  --wachsen=K  IFC classes that grow, comma-separated (default IfcWall — except walls
               with window openings; e.g.
               IfcWall,IfcColumn,IfcSlab,IfcDuctSegment). Everything else
               simply appears when its task starts.
  --ansichten  stills of the finished model from fixed cameras, no schedule needed:
               01_gesamt_suedost, 02_gesamt_nordwest, 03_ansicht_sued, 04_ansicht_nord
               (orthographic), 05_schnitt (as --schnitt), and 1N_grundriss_<storey> per
               storey (as --geschoss, but only that storey, seen straight from above,
               orthographic, cut 1,10 m above its floor: cut walls and columns dark;
               wall openings, windows and doors in their own colours, step lines on the
               stair flights). Fixed file names, so two runs can be compared.
               For "Bürohaus Ziegelhof" and "Bürohaus Kastanienhof" also 2N_raum_<room> of
               single rooms (an office in the 1. OG, for Kastanienhof one to the courtyard with
               its glazed partition; the WC Damen in the 1. OG; the entrance hall), seen steeply from
               above into the room: storeys above, the room's slab and the suspended
               ceilings left out, so the building services under the slab show.
               For "Bürohaus Kastanienhof" also 06_hof: from above the roof into the courtyard.
  --gelaende=Z with --ansichten: the terrain level for the overall views and elevations
               (default: the top of the see-through bodies such as the excavation pit,
               else the bottom of the model); elevations show the earth below it

An element with LVS_Bauteil.Transparenz (0…1) is drawn with that opacity (e.g. an
excavation pit), like suspended ceilings and glass. Workbench draws see-through
bodies over everything, so --ansichten leaves such elements out of the cutaway and
the plans.

What is decided where: when an element appears, the pieces of split elements, how elements grow,
what --schnitt and --geschoss hide, the storey dates, the box the camera frames and the trade colours
of --farbe=gewerk come from
bauablauf/filmplan.py (no Blender; it gets this file's frame clock and the boxes measured here).
Storeys, buildings, assemblies and sections come from bauablauf/zugehoerigkeit.py. This file does
the Blender work: loading through Bonsai, cutting meshes, keyframes, camera, light and rendering,
plus the fixed cameras and plan colours of --ansichten and its table of demo buildings
(PROJEKT_ANSICHTEN).

This file uses Bonsai's Blender API. Like the whole project it is GPL-3.0-or-later.
"""

import math
import sys
from datetime import datetime
from itertools import groupby
from pathlib import Path
from types import SimpleNamespace

import bmesh
import bpy
from mathutils import Matrix, Vector

args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
ifc_path = Path(args[0]).resolve()
out_dir = Path(args[1]).resolve()
stills_only = "--stills" in args
geschoss_video = "--video" in args
schnitt = "--schnitt" in args
schnittmodell = next((float(a.split("=", 1)[1]) if "=" in a else 0.17 for a in args if a.startswith("--schnittmodell")), None)
ansichten = "--ansichten" in args
fpw = next((int(a.split("=", 1)[1]) for a in args if a.startswith("--fpw=")), 30)
geschoss = next((a.split("=", 1)[1] for a in args if a.startswith("--geschoss=")), None)
fokus = next((a.split("=", 1)[1] for a in args if a.startswith("--fokus=")), None)
wachsen = set(next((a.split("=", 1)[1].split(",") for a in args if a.startswith("--wachsen=")), ["IfcWall"]))
daten = next((a.split("=", 1)[1].split(",") for a in args if a.startswith("--daten=")), None)
zoom = next((float(a.split("=", 1)[1]) for a in args if a.startswith("--zoom=")), 1.0)
gelaende_arg = next((float(a.split("=", 1)[1]) for a in args if a.startswith("--gelaende=")), None)
farbe = next((a.split("=", 1)[1] for a in args if a.startswith("--farbe=")), "gruen")
if farbe not in ("gruen", "gewerk"):
    raise SystemExit(f"--farbe={farbe}: unbekannt. Gültig: gruen, gewerk")
farbe_gewerk = farbe == "gewerk"
if farbe_gewerk and ansichten:
    print("--farbe=gewerk gilt nur für Filme und Standbilder über den Terminplan; --ansichten zeigt das fertige Modell in seinen eigenen Farben")
out_dir.mkdir(parents=True, exist_ok=True)
stem = ifc_path.stem + ("_4D_Schnitt" if schnitt else "_4D_Schnittmodell" if schnittmodell is not None else f"_Geschoss_{geschoss}" if geschoss else "_4D")
if fokus:
    stem = stem.replace(ifc_path.stem, f"{ifc_path.stem}_{fokus}")

import bonsai.tool as tool  # noqa: E402  (available once Bonsai is enabled)
import ifcopenshell.util.date  # noqa: E402
import ifcopenshell.util.element  # noqa: E402
import ifcopenshell.util.sequence  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # the repo, or vendor/ in the add-on
from bauablauf.filmplan import NICHT_ZEIGEN, Filmplan, Masse  # noqa: E402
from bauablauf.zugehoerigkeit import Zugehoerigkeit  # noqa: E402

# Start from an empty scene
bpy.ops.wm.read_homefile(use_empty=True)
bpy.ops.bim.load_project(filepath=str(ifc_path))
ifc = tool.Ifc.get()
print("Geladen:", len([o for o in bpy.data.objects if o.type == "MESH"]), "Bauteile")
scene = bpy.context.scene

# Storey, building and assembly of an element: bauablauf/zugehoerigkeit.py, as in the analysis.
# Its heights are IFC world z in metres; Bonsai may move a far-off (georeferenced) model nearer
# the origin, so the shift is measured once on the loaded elements and added in blender_z().
zug = Zugehoerigkeit(ifc)


def _versatz_z() -> float:
    d = sorted(o.matrix_world.translation.z - z for o in bpy.data.objects
               if o.type == "MESH" and (e := tool.Ifc.get_entity(o)) is not None and (z := zug.hoehe_von(e)) is not None)
    return round(d[len(d) // 2], 3) if d else 0.0


VERSATZ_Z = _versatz_z()
if VERSATZ_Z:
    print(f"Bonsai hat das Modell um {VERSATZ_Z:+.3f} m in z verschoben")

# When and which piece: bauablauf/filmplan.py; its clock is frame_of (below, once Bonsai has animated)
plan = Filmplan(ifc, zug, lambda dt: frame_of(dt), VERSATZ_Z)
geschoss_von = plan.geschoss_von


def blender_z(g) -> float:
    """The floor of storey g in Blender z."""
    return plan.boden_z(g)


def storey_key(g):
    """The storey key used in LVS_Bauteil.Geschoss (e.g. "2OG"), from its first element."""
    for rel in getattr(g.storey, "ContainsElements", None) or []:
        for e in rel.RelatedElements:
            return ifcopenshell.util.element.get_pset(e, "LVS_Bauteil", "Geschoss")


storey = None
if geschoss:
    storey = next((g for g in zug.geschosse() if geschoss in (zug.kennung(g), storey_key(g))), None)
    if storey is None:
        gueltig = [zug.kennung(g) for g in zug.geschosse()] + [k for g in zug.geschosse() if (k := storey_key(g))]
        raise SystemExit(f"--geschoss={geschoss}: unbekanntes Geschoss. Gültig: {', '.join(gueltig) or '(keine Geschosse)'}")

abschnitt = None
if fokus:
    try:
        abschnitt = zug.abschnitt_suchen(fokus)
    except ValueError as err:
        raise SystemExit(f"--fokus={fokus}: {err}") from None

if not ansichten:
    work_schedule = ifc.by_type("IfcWorkSchedule")[0]
    # Bonsai sets the viewport's shading while animating; headless there is no
    # viewport, so give it a stand-in and set the render shading ourselves.
    _fake_area = SimpleNamespace(spaces=[SimpleNamespace(shading=SimpleNamespace(color_type="OBJECT"))])
    tool.Blender.get_view3d_area = classmethod(lambda cls, *a, **k: _fake_area)

    # --- Bonsai's own 4D animation ---------------------------------------------
    scene.render.fps = 24
    props = tool.Sequence.get_work_schedule_props()
    root_task = ifcopenshell.util.sequence.get_root_tasks(work_schedule)[0]
    start = ifcopenshell.util.date.ifc2datetime(root_task.TaskTime.ScheduleStart)
    finish = ifcopenshell.util.date.ifc2datetime(root_task.TaskTime.ScheduleFinish)
    tool.Sequence.update_visualisation_date(start, finish)
    props.speed_types = "FRAME_SPEED"
    props.speed_animation_frames = fpw
    props.speed_real_duration = "P1W"
    bpy.ops.bim.visualise_work_schedule_date_range(work_schedule=work_schedule.id())
    settings = tool.Sequence.get_animation_settings()
    print(f"4D: {work_schedule.Name}, {start:%d.%m.%Y} – {finish:%d.%m.%Y}, frames {scene.frame_start}–{scene.frame_end}")


def fcurves_of(obj):
    """Blender 5 keeps F-curves in layered actions (channel bags)."""
    action = obj.animation_data and obj.animation_data.action
    if not action:
        return []
    return [fc for layer in action.layers for strip in layer.strips for bag in strip.channelbags for fc in bag.fcurves]


# Bonsai fades a finished element to white; fade it to its IFC surface colour instead
for obj in bpy.data.objects:
    if not obj.material_slots or not obj.material_slots[0].material:
        continue
    farbe = obj.material_slots[0].material.diffuse_color
    color = {fc.array_index: fc for fc in fcurves_of(obj) if fc.data_path == "color"}
    if len(color) >= 3:
        # a keyframe is "white" when red, green and blue are all 1.0 at that frame
        for i in range(len(color[0].keyframe_points)):
            if all(abs(color[c].keyframe_points[i].co[1] - 1.0) < 1e-6 for c in (0, 1, 2)):
                for c in (0, 1, 2):
                    color[c].keyframe_points[i].co[1] = farbe[c]
        for fc in color.values():
            fc.update()
    obj.color = farbe

# See-through: suspended ceilings show the services above them, glass shows the inside
TRANSPARENT = {("IfcCovering", "CEILING"): 0.25, ("IfcPlate", "CURTAIN_PANEL"): 0.28}
for obj in bpy.data.objects:
    entity = tool.Ifc.get_entity(obj)
    alpha = entity and (TRANSPARENT.get((entity.is_a(), getattr(entity, "PredefinedType", None)))
                        or ifcopenshell.util.element.get_pset(entity, "LVS_Bauteil", "Transparenz"))
    if not alpha:
        continue
    obj.color[3] = alpha
    for fc in fcurves_of(obj):
        if fc.data_path == "color" and fc.array_index == 3:
            for kp in fc.keyframe_points:
                kp.co[1] = alpha
            fc.update()

VERSTECKT = set()  # objects hidden for the whole film (ausblenden): not in the legend of --farbe=gewerk


def ausblenden(obj) -> None:
    """Hide for the whole animation. Bonsai keyframed the visibility and
    keyframes win over the property, so every visibility keyframe becomes "hidden"."""
    VERSTECKT.add(obj.name)
    obj.hide_render = True
    obj.hide_viewport = True
    obj.keyframe_insert(data_path="hide_render", frame=scene.frame_start)
    for fc in fcurves_of(obj):
        if fc.data_path in ("hide_render", "hide_viewport"):
            for kp in fc.keyframe_points:
                kp.co[1] = 1.0
            fc.update()


def frame_of(dt) -> float:
    return settings["start_frame"] + (dt - settings["start"]) / settings["duration"] * settings["total_frames"]


# --- Parts of an assembly follow its task ------------------------------------------
# Bonsai shows an element without a task from the first frame on; the film plan says when such an
# element appears instead (a part with its assembly, other elements at the end of their storey).
if not ansichten:
    beginn = plan.beginn()
    teile = ohne = 0
    for obj in bpy.data.objects:
        entity = tool.Ifc.get_entity(obj) if obj.type == "MESH" else None
        if entity is None or entity.id() not in beginn:
            continue
        ab, wegen = beginn[entity.id()]
        if wegen == "baugruppe":
            teile += 1
        else:
            ohne += 1
        for pfad in ("hide_render", "hide_viewport"):
            setattr(obj, pfad, True)
            obj.keyframe_insert(data_path=pfad, frame=scene.frame_start)
            setattr(obj, pfad, False)
            obj.keyframe_insert(data_path=pfad, frame=round(ab))
        for fc in fcurves_of(obj):
            if fc.data_path in ("hide_render", "hide_viewport"):
                for kp in fc.keyframe_points:
                    kp.interpolation = "CONSTANT"
    print("Teile mit dem Vorgang ihrer Baugruppe:", teile, "· ohne Vorgang, ab Ende ihres Geschosses:", ohne)


# --- Split elements: one piece per section ---------------------------------------
# Bonsai shows a split element (the film plan's pieces) whole at its first task; instead it is cut
# into one object per piece, each shown (and grown) with its own task, and the element itself is
# hidden. A piece is a copy of the element's object: it keeps the IFC entity, so every lookup
# below (--schnitt, --geschoss, framing) treats it as the element.


def zuschneiden(obj, bereich) -> bool:
    """Cut obj's own mesh to the plan bounds (world x0, y0, x1, y1), keep the inside, close the
    cut faces; move the origin to the piece's lower corner so it grows from its own edge.
    False if nothing is left."""
    x0, y0, x1, y1 = bereich
    inv = obj.matrix_world.inverted()
    rot = inv.to_3x3()
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    # (point on the plane, outward normal) in world coordinates; clear_outer removes the outside
    for punkt, normale in (((x0, 0, 0), (-1, 0, 0)), ((x1, 0, 0), (1, 0, 0)), ((0, y0, 0), (0, -1, 0)), ((0, y1, 0), (0, 1, 0))):
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        r = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=inv @ Vector(punkt), plane_no=(rot @ Vector(normale)).normalized(),
                                   clear_outer=True)
        kanten = [e for e in r["geom_cut"] if isinstance(e, bmesh.types.BMEdge) and e.is_boundary]
        if kanten:
            bmesh.ops.holes_fill(bm, edges=kanten, sides=0)
    if not bm.verts:
        bm.free()
        return False
    unten = Vector([min(v.co[i] for v in bm.verts) for i in range(3)])
    bmesh.ops.translate(bm, verts=bm.verts[:], vec=-unten)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    obj.matrix_world = obj.matrix_world @ Matrix.Translation(unten)
    return True


def ebene_schneiden(obj, punkt, normale) -> bool:
    """Cut obj with the plane through `punkt` (world), remove what lies on the side `normale`
    points to and close the cut face. The mesh becomes the object's own first (Bonsai shares
    the mesh of equal elements). False if nothing is left (then obj is hidden)."""
    inv = obj.matrix_world.inverted()
    pts = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    n = Vector(normale)
    if all((p - Vector(punkt)).dot(n) <= 0 for p in pts):
        return True  # wholly on the kept side
    if obj.data.users > 1:
        obj.data = obj.data.copy()
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    r = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=inv @ Vector(punkt),
                               plane_no=(inv.to_3x3() @ n).normalized(), clear_outer=True)
    kanten = [e for e in r["geom_cut"] if isinstance(e, bmesh.types.BMEdge) and e.is_boundary]
    if kanten:
        bmesh.ops.holes_fill(bm, edges=kanten, sides=0)
    leer = not bm.verts
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    if leer:
        ausblenden(obj)
    return not leer


def kappen(obj, z) -> bool:
    """Cut away everything of obj above height z."""
    return ebene_schneiden(obj, (0, 0, z), (0, 0, 1))


stuecke = {}  # (element id, task id) → its piece
if not ansichten:
    for element, teile in groupby(plan.stuecke(), key=lambda st: st.element):
        original = tool.Ifc.get_object(element)
        if original is None or original.type != "MESH":
            continue
        for teil in teile:
            task, bereich, s, c = teil.vorgang, teil.bereich, teil.anfang, teil.ende
            stueck = original.copy()
            stueck.data = original.data.copy()
            if original.animation_data and original.animation_data.action:
                stueck.animation_data.action = original.animation_data.action.copy()
            for col in original.users_collection:
                col.objects.link(stueck)
            if not zuschneiden(stueck, bereich):
                bpy.data.objects.remove(stueck)
                continue
            stueck.name = f"{original.name} | {task.Name}"
            # visible from its own task on; Bonsai's colour keys of the other tasks are dropped
            for fc in fcurves_of(stueck):
                if fc.data_path in ("hide_render", "hide_viewport"):
                    fc.keyframe_points.clear()
                    fc.keyframe_points.insert(scene.frame_start, 1.0, options={"FAST"}).interpolation = "CONSTANT"
                    fc.keyframe_points.insert(round(s), 0.0, options={"FAST"}).interpolation = "CONSTANT"
                elif fc.data_path == "color":
                    for kp in [kp for kp in fc.keyframe_points if not s - 1 <= kp.co[0] <= c + 1][::-1]:
                        fc.keyframe_points.remove(kp)
                fc.update()
            stuecke[(element.id(), task.id())] = stueck
        ausblenden(original)
    print("Geteilt:", plan.anzahl_geteilt(), "Bauteile in", len(stuecke), "Stücke")
    # a cut piece's bound_box stays the uncut mesh's until the next depsgraph evaluation
    bpy.context.view_layer.update()

# Every IFC object once, with its box (Masse) for the film plan: (element id, task id) for a piece,
# (element id, None) for a whole element
objekte = {}
ist_stueck = set(stuecke.values())
for obj in bpy.data.objects:
    entity = tool.Ifc.get_entity(obj) if obj.type == "MESH" else None
    if entity is not None and obj not in ist_stueck:
        objekte[(entity.id(), None)] = obj
objekte.update(((eid, tid), obj) for (eid, tid), obj in stuecke.items())


def masse_von(obj) -> Masse:
    pts = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    lokal_lo = Vector([min(c[i] for c in obj.bound_box) for i in range(3)])
    lokal_hi = Vector([max(c[i] for c in obj.bound_box) for i in range(3)])
    return Masse(tuple(min(p[i] for p in pts) for i in range(3)), tuple(max(p[i] for p in pts) for i in range(3)),
                 tuple(lokal_hi - lokal_lo), tuple(obj.location))


masse = {key: masse_von(obj) for key, obj in objekte.items()}

# --- Colour while in construction: the trade colour (--farbe=gewerk) ---------------------------
# Bonsai keys its green at the start frame of each task that builds an element and its own colour at the
# task's end; the film plan says what each key becomes (filmplan.farbschluessel), here only the keys change.
if farbe_gewerk and not ansichten:
    umgefaerbt = 0
    for key, obj in objekte.items():
        color = {fc.array_index: fc for fc in fcurves_of(obj) if fc.data_path == "color"}
        if len(color) < 3:
            continue
        punkte = [[color[c].keyframe_points[i] for c in (0, 1, 2)] for i in range(len(color[0].keyframe_points))]
        neu = plan.farbschluessel(key, [(p[0].co[0], tuple(k.co[1] for k in p)) for p in punkte])
        for p, n in zip(punkte, neu):
            if n is None:
                continue
            rgb, interpolation = n
            for c in (0, 1, 2):
                p[c].co[1] = rgb[c]
                if interpolation:
                    p[c].interpolation = interpolation
            umgefaerbt += 1
        for fc in color.values():
            fc.update()
    print("Farbe je Gewerk:", umgefaerbt, "Farbschlüssel")


# --- Grow animation ------------------------------------------------------------
# The film plan says which element grows along which axis and when; here only the scale keys.
gewachsen = 0
for key, axis, anfang, ende in plan.wachsen(masse, wachsen) if not ansichten else ():
    obj = objekte[key]
    obj.scale[axis] = 0.001
    obj.keyframe_insert(data_path="scale", index=axis, frame=anfang)
    obj.scale[axis] = 1.0
    obj.keyframe_insert(data_path="scale", index=axis, frame=ende)
    gewachsen += 1
if not ansichten:
    print("Wachsen:", gewachsen, "Bauteile")

# --- Camera framing from the model's bounding box -----------------------------------
meshes = [o for o in bpy.data.objects if o.type == "MESH" and tool.Ifc.get_entity(o)]
# Rooms and openings are data, not things to see
for o in [o for o in meshes if tool.Ifc.get_entity(o).is_a() in NICHT_ZEIGEN]:
    o.hide_render = True
    o.hide_viewport = True
meshes = [o for o in meshes if tool.Ifc.get_entity(o).is_a() not in NICHT_ZEIGEN]
ausschnitt = plan.ausschnitt(masse, abschnitt)  # the whole model, or one construction section
if abschnitt is not None:
    print(f"Fokus {abschnitt}: {ausschnitt.anzahl} Bauteile im Bild")
lo, hi = Vector(ausschnitt.lo), Vector(ausschnitt.hi)
centre = (lo + hi) / 2
radius = (hi - lo).length / 2


# --- Cutaway ---------------------------------------------------------------------
# What the cutaway hides: the film plan (the façade facing the camera, partitions south of the
# middle of the framed view)
key_von = {obj: key for key, obj in objekte.items()}


def im_schnitt_versteckt(obj) -> bool:
    return plan.im_schnitt_versteckt(key_von[obj], masse, centre.y)


if schnitt:
    versteckt = 0
    for obj in meshes:
        if im_schnitt_versteckt(obj):
            ausblenden(obj)
            versteckt += 1
    print("Schnitt:", versteckt, "Bauteile ausgeblendet")

if schnittmodell is not None and not ansichten:
    # one vertical cut through the whole building; the part south of it is left out
    y_schnitt = lo.y + schnittmodell * (hi.y - lo.y)
    scene.frame_set(scene.frame_end)  # every element at full size
    geschnitten = weg = 0
    for obj in meshes:
        ys = [(obj.matrix_world @ Vector(c)).y for c in obj.bound_box]
        if max(ys) <= y_schnitt:
            ausblenden(obj)
            weg += 1
        elif min(ys) < y_schnitt:
            ebene_schneiden(obj, (0, y_schnitt, 0), (0, -1, 0))
            geschnitten += 1
    print(f"Schnittmodell bei y = {y_schnitt:.2f} m: {geschnitten} Bauteile geschnitten, {weg} ausgeblendet")


# --- Storey section ---------------------------------------------------------------
def ueber_geschoss(obj, storey) -> bool:
    """Above the storey section (the film plan: a higher storey, or the storey's own ceiling)."""
    return plan.ueber_geschoss(key_von[obj], masse, storey)


if geschoss:
    hoehe = blender_z(storey)
    versteckt = 0
    for obj in meshes:
        if ueber_geschoss(obj, storey):
            ausblenden(obj)
            versteckt += 1
    print(f"Geschoss {geschoss} ({zug.kennung(storey)}): {versteckt} Bauteile darüber ausgeblendet")
    # Elements of this storey or below that reach higher (a lift running through all storeys)
    # are cut at the next storey's floor level, so nothing sticks out of the section.
    oberkante = min((blender_z(g) for g in zug.geschosse() if blender_z(g) > hoehe + 0.01), default=None)
    if oberkante is not None:
        scene.frame_set(scene.frame_end)  # every element at full size
        gekappt = 0
        for obj in meshes:
            if ueber_geschoss(obj, storey) or max((obj.matrix_world @ Vector(c)).z for c in obj.bound_box) < oberkante + 0.3:
                continue
            if kappen(obj, oberkante):
                gekappt += 1
        print(f"An der Oberkante {oberkante:.2f} m gekappt: {gekappt} Bauteile")
    # dates: spread over the tasks that build this storey
    if not daten:
        try:
            daten = plan.geschoss_daten(storey)
        except ValueError as err:
            raise SystemExit(f"--geschoss={geschoss}: {err}; Daten mit --daten=JJJJ-MM-TT,… angeben") from None

# --- Camera ---------------------------------------------------------------------------
cam_data = bpy.data.cameras.new("Kamera")
cam_data.lens = 35
cam_data.clip_end = radius * 20
cam = bpy.data.objects.new("Kamera", cam_data)
scene.collection.objects.link(cam)
vfov = 2 * math.atan(cam_data.sensor_width * 9 / 16 / 2 / cam_data.lens)


def kamera(richtung, ansicht: str = "gesamt", storey=None) -> None:
    """Place the camera, looking along -`richtung` at the model. ansicht: "gesamt" (from
    above), "schnitt" (near ground level, so ceilings show), "geschoss" (down into
    `storey`), "ortho" (orthographic elevation) or "grundriss" (orthographic, from above)."""
    richtung = Vector(richtung).normalized()
    cam_data.type = "ORTHO" if ansicht in ("ortho", "grundriss") else "PERSP"
    ziel = centre
    if ansicht == "ortho":  # frame width and height of the elevation, 16:9
        breite = abs(richtung.y) * (hi.x - lo.x) + abs(richtung.x) * (hi.y - lo.y)
        cam_data.ortho_scale = max(breite, (hi.z - lo.z) * 16 / 9) * 1.08
        cam.location = centre + richtung * radius * 3
    elif ansicht == "grundriss":
        ziel = Vector((centre.x, centre.y, blender_z(storey)))
        cam_data.ortho_scale = max(hi.x - lo.x, (hi.y - lo.y) * 16 / 9) * 1.08
        cam.location = ziel + richtung * radius * 3
    else:
        cam.location = centre + richtung * (radius / math.tan(vfov / 2) * (0.62 if ansicht == "schnitt" else 0.72))
    if ansicht == "schnitt":
        cam.location.z = lo.z + 1.7  # eye level: looking up into every storey's ceiling zone
    if ansicht == "geschoss":  # look down into the storey, framed on the plan
        ziel = Vector((centre.x, centre.y, blender_z(storey) + 1.0))
        halbe_diagonale = math.hypot(hi.x - lo.x, hi.y - lo.y) / 2
        cam.location = ziel + richtung * (halbe_diagonale / math.tan(vfov / 2) * 0.92)
    if cam_data.type == "PERSP" and ansicht in ("gesamt", "schnitt", "geschoss"):
        cam.location = ziel + (cam.location - ziel) / zoom
    cam.rotation_euler = (ziel - cam.location).to_track_quat("-Z", "Y").to_euler()
    if ansicht == "grundriss":  # north up
        cam.rotation_euler = (0.0, 0.0, 0.0)
    cam_data.clip_end = radius * 20


# From the south-east: above for the overview, near ground level for the cutaway
# (so ceilings show), steeply from above for a storey section
if schnittmodell is not None:  # from the south, a little above: the cut face and every storey behind it
    kamera((0.30, -0.95, 0.40))
else:
    kamera((0.55, -0.80, 0.10 if schnitt else 1.25 if geschoss else 0.42),
           "schnitt" if schnitt else "geschoss" if geschoss else "gesamt", storey if geschoss else None)
scene.camera = cam

# Ground plane so the building does not float
bpy.ops.mesh.primitive_plane_add(size=radius * 8, location=(centre.x, centre.y, lo.z - 0.01))
ground = bpy.context.active_object
ground.name = "Gelände"
ground.color = (0.80, 0.80, 0.77, 1)

# Workbench shadow volumes leak on free-form (mesh) bodies and paint a large dark
# patch onto the ground; with such bodies, rely on cavity shading instead.
def _freiform(obj) -> bool:
    entity = tool.Ifc.get_entity(obj)
    reps = entity.Representation.Representations if entity and entity.Representation else []
    return any(i.is_a("IfcFacetedBrep") or i.is_a("IfcPolygonalFaceSet") for r in reps for i in r.Items)


mit_schatten = not any(_freiform(o) for o in meshes)

scene.render.engine = "BLENDER_WORKBENCH"
shading = scene.display.shading
shading.light = "STUDIO"
shading.color_type = "OBJECT"
shading.show_shadows = mit_schatten
shading.show_cavity = True
shading.cavity_type = "WORLD"
scene.display.shadow_focus = 0.4
scene.render.resolution_x, scene.render.resolution_y = 1280, 720

# Date overlay: Bonsai's text object, pinned to the top-left of the frame
for obj in scene.objects:
    if obj.type == "FONT":
        obj.parent = cam
        obj.location = (-0.98, 0.50, -2.0)
        obj.rotation_euler = (0, 0, 0)
        obj.scale = (0.05, 0.05, 0.05)
        obj.color = (0.1, 0.1, 0.1, 1)
        obj.visible_shadow = False  # an overlay must not cast a shadow into the scene

# --- Render --------------------------------------------------------------------------
# View label under the date, so a clip explains itself (also inside a collage)
label_data = bpy.data.curves.new("Ansichtlabel", type="FONT")
label_data.body = (f"Grundriss-Schnitt {zug.kennung(storey)}" if geschoss else "Schnitt, Fassade Süd/Ost offen" if schnitt
                   else "Schnittmodell" if schnittmodell is not None else "Gesamtansicht")
label = bpy.data.objects.new("Ansichtlabel", label_data)
scene.collection.objects.link(label)
label.parent = cam
label.location = (-0.98, 0.43, -2.0)
label.scale = (0.035, 0.035, 0.035)
label.color = (0.1, 0.1, 0.1, 1)
label.visible_shadow = False

# Legend of --farbe=gewerk: a square and the name per trade of the film, in the order of work, in rows
# along the bottom of the frame on a light strip (like the app's legend); a column at the side would
# cover the building with more than about twelve trades
if farbe_gewerk and not ansichten:
    # only the trades of what the film shows (not what --schnitt, --geschoss or --schnittmodell hide)
    eintraege = plan.legende({key for key, obj in objekte.items() if obj.name not in VERSTECKT
                              and tool.Ifc.get_entity(obj).is_a() not in NICHT_ZEIGEN})
    RAND_X, BREITE, ZEILE, GROESSE, QUADRAT = -0.99, 1.98, 0.036, 0.022, 0.018
    stuecke_legende = []
    for name, farbe in eintraege:
        q = bpy.data.meshes.new(f"Legende {name}")
        q.from_pydata([(0, 0, 0), (QUADRAT, 0, 0), (QUADRAT, QUADRAT, 0), (0, QUADRAT, 0)], [], [(0, 1, 2, 3)])
        quadrat = bpy.data.objects.new(f"Legende {name}", q)
        text = bpy.data.objects.new(f"Legende Text {name}", bpy.data.curves.new(f"Legende Text {name}", type="FONT"))
        text.data.body = name
        for obj, groesse, c in ((quadrat, 1.0, farbe), (text, GROESSE, (0.1, 0.1, 0.1))):
            scene.collection.objects.link(obj)
            obj.parent = cam
            obj.scale = (groesse,) * 3
            obj.color = (*c, 1)
            obj.visible_shadow = False
        stuecke_legende.append((quadrat, text))
    bpy.context.view_layer.update()  # the texts' widths
    x, zeile, plaetze = RAND_X, 0, []
    for quadrat, text in stuecke_legende:
        breite = QUADRAT + 0.008 + text.dimensions.x + 0.03
        if x + breite > RAND_X + BREITE and x > RAND_X:
            x, zeile = RAND_X, zeile + 1
        plaetze.append((quadrat, text, x, zeile))
        x += breite
    zeilen = zeile + 1 if stuecke_legende else 0
    unten = -0.565
    for quadrat, text, x, zeile in plaetze:
        y = unten + 0.012 + (zeilen - 1 - zeile) * ZEILE
        quadrat.location = (x, y, -2.0)
        text.location = (x + QUADRAT + 0.008, y + 0.002, -2.0)
    if zeilen:
        hoehe = zeilen * ZEILE + 0.012
        p = bpy.data.meshes.new("Legende Fläche")
        p.from_pydata([(-1.05, 0, 0), (1.05, 0, 0), (1.05, hoehe, 0), (-1.05, hoehe, 0)], [], [(0, 1, 2, 3)])
        flaeche = bpy.data.objects.new("Legende Fläche", p)
        scene.collection.objects.link(flaeche)
        flaeche.parent = cam
        flaeche.location = (0.0, unten - 0.02, -2.003)
        flaeche.color = (0.93, 0.93, 0.91, 1)
        flaeche.visible_shadow = False
    print("Legende:", len(eintraege), "Gewerke in", zeilen, "Zeile(n)")

if ansichten:
    # Demo buildings with stills of their own, by project name (IfcProject.Name starts with the key).
    # raumbilder: single rooms: IfcSpace number, expected name, file, label, side the camera looks from
    #   (+1 north, -1 south: Ziegelhof from the side away from the room's windows, so the inside of the façade
    #   shows; the Kastanienhof office from the courtyard side, so its glazed partition to the corridor shows).
    # decke_im_geschoss: the precast slab over a storey belongs to that storey, so the room stills leave it out.
    # hof: a view into the courtyard from above the north-east inner corner of the roof, steeply down onto the
    #   yard and the south and west courtyard façades: target and camera relative to the model's middle.
    PROJEKT_ANSICHTEN = {
        "Bürohaus Ziegelhof": {
            "raumbilder": [("1OG.04", "Büro 2P", "20_raum_buero_1OG", "Raum 1OG.04 Büro 2P, von oben (Decke ausgeblendet)", 1),
                           ("1OG.18", "WC Damen", "21_raum_wc_damen_1OG",
                            "Raum 1OG.18 WC Damen, von oben (Decke ausgeblendet)", -1),
                           ("EG.02", "Eingangshalle", "22_raum_eingangshalle_EG",
                            "Raum EG.02 Eingangshalle, von oben (Decke ausgeblendet)", 1)],
            "decke_im_geschoss": False,
            "hof": None},
        "Bürohaus Kastanienhof": {
            "raumbilder": [("1OG.38", "Büro 2P", "20_raum_buero_hof_1OG",
                            "Raum 1OG.38 Büro 2P zum Hof, von oben (Decke ausgeblendet)", 1),
                           ("1OG.14", "WC Damen", "21_raum_wc_damen_1OG",
                            "Raum 1OG.14 WC Damen, von oben (Decke ausgeblendet)", -1),
                           ("EG.34", "Eingangshalle", "22_raum_eingangshalle_EG",
                            "Raum EG.34 Eingangshalle, von oben (Decke ausgeblendet)", -1)],
            "decke_im_geschoss": True,
            # ziel: x, y from the middle, z absolute; kamera: x, y from the middle, z above the model's top
            "hof": {"datei": "06_hof", "text": "Blick in den Hof von Nordosten",
                    "ziel": (-3.5, -3.5, 1.5), "kamera": (9.0, 9.0, 10.0)}},
    }
    projekt = ifc.by_type("IfcProject")[0].Name or ""
    eigene = next((v for k, v in PROJEKT_ANSICHTEN.items() if projekt.startswith(k)), None)

    scene.render.image_settings.file_format = "PNG"
    label.location = (-0.98, 0.50, -2.0)  # no date above it

    def zeigen(verstecken) -> None:
        for obj in meshes:
            obj.hide_render = bool(verstecken(obj))

    def durchsichtig(obj) -> bool:
        return bool(ifcopenshell.util.element.get_pset(tool.Ifc.get_entity(obj), "LVS_Bauteil", "Transparenz"))

    def unter_geschoss(obj, storey) -> bool:
        return plan.unter_geschoss(key_von[obj], masse, storey)

    def bild(datei: str, text: str, tiefe: float = 2.0) -> None:
        label_data.body = text
        if cam_data.type == "ORTHO":  # the label sits in the camera's frame: scale it with the view
            label.location = (-0.47 * cam_data.ortho_scale, 0.245 * cam_data.ortho_scale, -tiefe)
            label.scale = (0.02 * cam_data.ortho_scale,) * 3
        else:
            label.location, label.scale = (-0.98, 0.50, -2.0), (0.035, 0.035, 0.035)
        scene.render.filepath = str(out_dir / f"{datei}.png")
        bpy.ops.render.render(write_still=True)
        print("Bild:", scene.render.filepath)

    # A light background, so the labels read and the elevations are not dark
    if scene.world is None:
        scene.world = bpy.data.worlds.new("Hintergrund")
    scene.world.color = (0.86, 0.88, 0.90)
    # Terrain: the overall views and elevations stand on the ground, not on the bottom of the excavation.
    # The see-through earth bodies (excavation pit, backfill) mark it; they are left out of these views.
    oben_erde = [max((o.matrix_world @ Vector(c)).z for c in o.bound_box) for o in meshes if durchsichtig(o)]
    gelaende = gelaende_arg if gelaende_arg is not None else max(oben_erde) if oben_erde else lo.z - 0.01
    # Elevations look horizontally: the ground plane is edge-on there, so a block of earth below the
    # terrain hides what is underground. Smaller than the camera distance, so the camera is outside it.
    seite = 4 * radius
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(centre.x, centre.y, (lo.z - 0.02 + gelaende - 0.002) / 2))
    erde = bpy.context.active_object
    erde.name = "Erdreich"
    erde.scale = (seite, seite, gelaende - 0.002 - (lo.z - 0.02))
    erde.color = (0.70, 0.67, 0.61, 1)
    erde.hide_render = True
    ansicht_liste = [("01_gesamt_suedost", (0.55, -0.80, 0.42), "gesamt", "Gesamtansicht von Südosten"),
                     ("02_gesamt_nordwest", (-0.55, 0.80, 0.42), "gesamt", "Gesamtansicht von Nordwesten"),
                     ("03_ansicht_sued", (0.0, -1.0, 0.0), "ortho", "Ansicht Süd"),
                     ("04_ansicht_nord", (0.0, 1.0, 0.0), "ortho", "Ansicht Nord")]
    ground.location.z = gelaende
    farbraum = scene.view_settings.view_transform
    for datei, richtung, art, text in ansicht_liste:
        zeigen(durchsichtig)
        erde.hide_render = art != "ortho"
        scene.view_settings.view_transform = "Standard" if art == "ortho" else farbraum  # elevations: brighter
        kamera(richtung, art)
        bild(datei, text)
    if eigene and eigene["hof"]:  # into the courtyard
        hof = eigene["hof"]
        zeigen(durchsichtig)
        erde.hide_render = True
        cam_data.type = "PERSP"
        ziel = Vector((centre.x + hof["ziel"][0], centre.y + hof["ziel"][1], hof["ziel"][2]))
        cam.location = Vector((centre.x + hof["kamera"][0], centre.y + hof["kamera"][1], hi.z + hof["kamera"][2]))
        cam.rotation_euler = (ziel - cam.location).to_track_quat("-Z", "Y").to_euler()
        bild(hof["datei"], hof["text"])
    erde.hide_render = True
    scene.view_settings.view_transform = farbraum
    ground.location.z = lo.z - 0.01  # cutaway and plans: as before (the cutaway looks from below the terrain)
    zeigen(lambda o: im_schnitt_versteckt(o) or durchsichtig(o))
    kamera((0.55, -0.80, 0.10), "schnitt")
    bild("05_schnitt", "Schnitt, Fassade Süd/Ost offen")
    shading.light = "FLAT"  # plans: plain colours (the studio light from above washes them out)
    scene.view_settings.view_transform = "Standard"
    shading.show_shadows = False  # plans: no cast shadows on the floor, no cavity edges on it
    shading.show_cavity = False
    SCHNITTHOEHE = 1.10  # plan cut above the storey's floor: walls, columns and windows are cut
    POCHE = {"IfcWall": 0.12, "IfcColumn": 0.12, "IfcCovering": 0.50}  # cut bodies: linear colour × factor
    # cut windows, doors and post-and-rail parts: own colours, so they read in the dark wall line
    PLANFARBE = {"IfcWindow": (0.35, 0.62, 0.92), "IfcPlate": (0.35, 0.62, 0.92), "IfcMember": (0.20, 0.38, 0.62),
                 "IfcDoor": (0.80, 0.42, 0.16)}
    # step lines: a thin dark bar on every riser of a flight (children of the flight, so they follow it;
    # the bars above the cut are clipped with it)
    stufen = []
    for obj in meshes:
        e = tool.Ifc.get_entity(obj)
        if not (e.is_a("IfcStairFlight") and e.NumberOfRisers and e.RiserHeight and e.TreadLength):
            continue
        n, h, g = e.NumberOfRisers, e.RiserHeight, e.TreadLength
        breite = max(c[1] for c in obj.bound_box)
        v, f = [], []
        for k in range(n):
            x0, x1, z = k * g - 0.012, k * g + 0.012, (k + 1) * h
            q = len(v)
            v += [(x0, 0, z), (x1, 0, z), (x1, breite, z), (x0, breite, z),
                  (x0, 0, z + 0.004), (x1, 0, z + 0.004), (x1, breite, z + 0.004), (x0, breite, z + 0.004)]
            f += [(q + a, q + b, q + c, q + d) for a, b, c, d in
                  ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7))]
        me = bpy.data.meshes.new(f"Stufenlinien {obj.name}")
        me.from_pydata(v, [], f)
        linien = bpy.data.objects.new(me.name, me)
        scene.collection.objects.link(linien)
        linien.parent = obj
        linien.matrix_parent_inverse = Matrix.Identity(4)
        linien.color = (0.12, 0.12, 0.12, 1)
        linien.hide_render = True
        stufen.append((linien, obj))

    def schneiden(obj, z: float):
        """A copy of the object's mesh cut at world height z: everything above removed, the cut
        closed with faces (the cap the camera clipping does not draw). Openings stay open."""
        welt = obj.matrix_world
        inv = welt.inverted()
        me = obj.data.copy()
        bm = bmesh.new()
        bm.from_mesh(me)
        ergebnis = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:],
                                          plane_co=inv @ Vector((0, 0, z)),
                                          plane_no=(welt.to_3x3().transposed() @ Vector((0, 0, 1))).normalized(),
                                          clear_outer=True)
        kanten = [k for k in ergebnis["geom_cut"] if isinstance(k, bmesh.types.BMEdge)]
        if kanten:
            bmesh.ops.holes_fill(bm, edges=kanten, sides=0)
        bm.to_mesh(me)
        bm.free()
        return me

    for i, st in enumerate(sorted(zug.geschosse(), key=lambda g: (g.hoehe_m, g.storey.id()))):
        zeigen(lambda o: ueber_geschoss(o, st) or unter_geschoss(o, st) or durchsichtig(o))
        for linien, flug in stufen:
            linien.hide_render = flug.hide_render
        kamera((0.0, 0.0, 1.0), "grundriss", st)
        # a real cut: the camera clips everything above the cut height. A clipped body shows no
        # cap, so every body crossing the cut gets a cut copy of its mesh, closed at the cut
        # (doors and windows stay open: lintels above them are gone). Cut walls and columns turn
        # dark, cut windows and doors take their plan colours.
        schnitt_z = blender_z(st) + SCHNITTHOEHE
        cam_data.clip_start = cam.location.z - schnitt_z
        geschnitten = []
        for obj in meshes:
            zs = [(obj.matrix_world @ Vector(c)).z for c in obj.bound_box]
            if obj.hide_render or not min(zs) < schnitt_z < max(zs):
                continue
            geschnitten.append((obj, tuple(obj.color), obj.data))
            obj.data = schneiden(obj, schnitt_z - 0.002)
            klasse = tool.Ifc.get_entity(obj).is_a()
            faktor = POCHE.get(klasse)
            if faktor:
                obj.color = (*(k * faktor for k in obj.color[:3]), obj.color[3])
            elif klasse in PLANFARBE:
                obj.color = (*PLANFARBE[klasse], obj.color[3])
        bild(f"{10 + i}_grundriss_{storey_key(st) or st.name}", f"Grundriss-Schnitt {zug.kennung(st)}",
             tiefe=cam_data.clip_start + 0.01)
        for obj, farbe, daten_ in geschnitten:
            kopie = obj.data
            obj.color, obj.data = farbe, daten_
            bpy.data.meshes.remove(kopie)
    for linien, _ in stufen:
        linien.hide_render = True
    cam_data.clip_start = 0.1

    # single rooms (the demo buildings in PROJEKT_ANSICHTEN)
    if eigene:
        decke_im_geschoss = eigene["decke_im_geschoss"]
        raum_objekte = {}
        for o in bpy.data.objects:
            e = tool.Ifc.get_entity(o) if o.type == "MESH" else None
            if e is not None and e.is_a("IfcSpace"):
                raum_objekte[e.Name] = o
        shading.light = "STUDIO"
        shading.show_cavity = True
        scene.view_settings.view_transform = farbraum
        hfov = 2 * math.atan(math.tan(vfov / 2) * 16 / 9)
        RAND = 1.5  # m of the neighbourhood shown around the room

        def box(obj):
            pts = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
            return (Vector([min(p[i] for p in pts) for i in range(3)]), Vector([max(p[i] for p in pts) for i in range(3)]))

        for nummer, name, datei, text, von in eigene["raumbilder"]:
            o = raum_objekte.get(nummer)
            space = tool.Ifc.get_entity(o) if o else None
            if space is None or space.LongName != name:
                print("Raum fehlt:", nummer, name)
                continue
            st = geschoss_von(space)
            r_lo, r_hi = box(o)

            def weg(obj, st=st, r_lo=r_lo, r_hi=r_hi) -> bool:
                e = tool.Ifc.get_entity(obj)
                if ueber_geschoss(obj, st) or unter_geschoss(obj, st) or durchsichtig(obj):
                    return True
                if e.is_a("IfcCovering") and e.PredefinedType == "CEILING":
                    return True
                lo_, hi_ = box(obj)
                if (decke_im_geschoss and e.is_a("IfcSlab") and e.PredefinedType in ("FLOOR", "ROOF")
                        and lo_.z > blender_z(st) + 1.0):
                    return True
                return any(hi_[i] < r_lo[i] - RAND or lo_[i] > r_hi[i] + RAND for i in (0, 1))

            zeigen(weg)
            cam_data.type = "PERSP"
            ziel = Vector(((r_lo.x + r_hi.x) / 2, (r_lo.y + r_hi.y) / 2, blender_z(st) + 0.8))
            breite, tiefe_ = r_hi.x - r_lo.x + 2 * RAND, r_hi.y - r_lo.y + 2 * RAND
            abstand = max(breite / 2 / math.tan(hfov / 2), tiefe_ / 2 / math.tan(vfov / 2)) * 1.05 + 1.5
            cam.location = ziel + Vector((0.15 * von, 0.35 * von, 1.0)).normalized() * abstand
            cam.rotation_euler = (ziel - cam.location).to_track_quat("-Z", "Y").to_euler()
            bild(datei, text)
elif geschoss and not geschoss_video:
    scene.render.image_settings.file_format = "PNG"
    for tag in daten:
        scene.frame_set(int(round(frame_of(datetime.fromisoformat(tag + "T12:00:00")))))
        scene.render.filepath = str(out_dir / f"{stem}_{tag}.png")
        bpy.ops.render.render(write_still=True)
elif stills_only:
    span = scene.frame_end - scene.frame_start
    for i, share in enumerate((0.15, 0.35, 0.55, 0.75, 1.0)):
        scene.frame_set(int(scene.frame_start + share * span))
        scene.render.filepath = str(out_dir / f"{stem}_stand_{i + 1}.png")
        scene.render.image_settings.file_format = "PNG"
        bpy.ops.render.render(write_still=True)
else:
    image_settings = scene.render.image_settings
    if hasattr(image_settings, "media_type"):  # Blender 5: video is its own media type
        image_settings.media_type = "VIDEO"
    image_settings.file_format = "FFMPEG"
    scene.render.ffmpeg.format = "MPEG4"
    scene.render.ffmpeg.codec = "H264"
    scene.render.ffmpeg.constant_rate_factor = "HIGH"
    scene.render.filepath = str(out_dir / f"{stem}.mp4")
    bpy.ops.render.render(animation=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(out_dir / f"{stem}.blend"))

print("Fertig:", out_dir)
