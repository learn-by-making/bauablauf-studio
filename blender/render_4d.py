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
               over that storey's tasks (or --daten=YYYY-MM-DD,...)
  --schnittmodell[=Q]  section model: cut the whole building with a vertical plane (east–west)
               at the share Q of its depth from the south (default 0.17: through the south
               wing), leave out everything south of it and look at the cut from the south
  --fokus=BA   frame the camera on one construction section (LVS_Bauteil.Bauabschnitt)
  --video      with --geschoss: render the storey section as a video over the whole
               schedule (same frames as the other clips, so they can be combined)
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

This file uses Bonsai's Blender API. Like the whole project it is GPL-3.0-or-later.
"""

import math
import sys
from datetime import datetime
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
out_dir.mkdir(parents=True, exist_ok=True)
stem = ifc_path.stem + ("_4D_Schnitt" if schnitt else "_4D_Schnittmodell" if schnittmodell is not None else f"_Geschoss_{geschoss}" if geschoss else "_4D")
if fokus:
    stem = stem.replace(ifc_path.stem, f"{ifc_path.stem}_{fokus}")

import bonsai.tool as tool  # noqa: E402  (available once Bonsai is enabled)
import ifcopenshell.util.date  # noqa: E402
import ifcopenshell.util.element  # noqa: E402
import ifcopenshell.util.sequence  # noqa: E402

# Start from an empty scene
bpy.ops.wm.read_homefile(use_empty=True)
bpy.ops.bim.load_project(filepath=str(ifc_path))
ifc = tool.Ifc.get()
print("Geladen:", len([o for o in bpy.data.objects if o.type == "MESH"]), "Bauteile")
scene = bpy.context.scene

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

def ausblenden(obj) -> None:
    """Hide for the whole animation. Bonsai keyframed the visibility and
    keyframes win over the property, so every visibility keyframe becomes "hidden"."""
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
# A plan written by Bauablauf-Studio names the assembly (a curtain wall, a stair) as the task's
# output, not its parts (mullions, panels, glass, doors). Bonsai shows an element without a task
# from the first frame on, so the whole façade would stand before the shell is built. A part
# without a task of its own is shown from its assembly's first task on. Any other element without
# a task (furniture such as a kitchenette, which no trade builds) appears when the last task of
# its storey ends, instead of hovering in the air from the start.
if not ansichten:
    beginn = {}  # element id → frame its first task starts
    for task in ifc.by_type("IfcTask"):
        if not task.TaskTime:
            continue
        s = frame_of(ifcopenshell.util.date.ifc2datetime(task.TaskTime.ScheduleStart))
        for e in ifcopenshell.util.sequence.get_task_outputs(task):
            beginn[e.id()] = min(s, beginn.get(e.id(), s))
    ende_im = {}  # storey id → frame its last task ends
    for task in ifc.by_type("IfcTask"):
        if not task.TaskTime:
            continue
        c = frame_of(ifcopenshell.util.date.ifc2datetime(task.TaskTime.ScheduleFinish))
        for e in ifcopenshell.util.sequence.get_task_outputs(task):
            st = ifcopenshell.util.element.get_container(e)
            if st is not None:
                ende_im[st.id()] = max(c, ende_im.get(st.id(), c))
    teile = ohne = 0
    for obj in bpy.data.objects:
        entity = tool.Ifc.get_entity(obj) if obj.type == "MESH" else None
        if entity is None or entity.id() in beginn or entity.is_a() in ("IfcSpace", "IfcOpeningElement"):
            continue
        eltern = ifcopenshell.util.element.get_aggregate(entity)
        while eltern is not None and eltern.id() not in beginn:
            eltern = ifcopenshell.util.element.get_aggregate(eltern)
        if eltern is not None:
            ab = beginn[eltern.id()]
            teile += 1
        else:
            st = ifcopenshell.util.element.get_container(entity)
            if st is None or st.id() not in ende_im:
                continue
            ab = ende_im[st.id()]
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
# An in-situ slab the sketch builds section by section is an output of several tasks, each with
# its share's plan bounds in LVS_Vorgang.Anteile ("GlobalId:x0,y0,x1,y1;…", IFC coordinates).
# Bonsai shows such an element whole at its first task; instead it is cut into one object per
# share, each shown (and grown) with its own task, and the element itself is hidden.
# A piece is a copy of the element's object: it keeps the IFC entity, so every lookup below
# (--schnitt, --geschoss, framing) treats it as the element.


def anteile_von(task) -> dict:
    text = ifcopenshell.util.element.get_pset(task, "LVS_Vorgang", "Anteile") or ""
    out = {}
    for teil in filter(None, text.split(";")):
        gid, _, werte = teil.partition(":")
        out[gid] = [float(w) for w in werte.split(",")]
    return out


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
    geteilt = {}  # element id → [(task, bounds)]
    for task in ifc.by_type("IfcTask"):
        if not task.TaskTime:
            continue
        anteile = anteile_von(task)
        for e in ifcopenshell.util.sequence.get_task_outputs(task) if anteile else ():
            if e.GlobalId in anteile:
                geteilt.setdefault(e.id(), []).append((task, anteile[e.GlobalId]))
    for eid, teile in geteilt.items():
        original = tool.Ifc.get_object(ifc.by_id(eid))
        if original is None or original.type != "MESH" or len(teile) < 2:
            continue
        for task, bereich in teile:
            s = frame_of(ifcopenshell.util.date.ifc2datetime(task.TaskTime.ScheduleStart))
            c = frame_of(ifcopenshell.util.date.ifc2datetime(task.TaskTime.ScheduleFinish))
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
            stuecke[(eid, task.id())] = stueck
        ausblenden(original)
    print("Geteilt:", len(geteilt), "Bauteile in", len(stuecke), "Stücke")


# --- Grow animation ------------------------------------------------------------


LINEAR = ("IfcDuctSegment", "IfcPipeSegment", "IfcCableCarrierSegment")
SWEEP = ("IfcSlab", "IfcCovering")
ZUERST = {"IfcColumn": 0, "IfcWall": 1, "IfcDuctSegment": 0, "IfcPipeSegment": 0, "IfcCableCarrierSegment": 0}


def grow_axis(obj, entity) -> int:
    """0 = local X, 2 = local Z. Linear services grow along their longest local axis."""
    if entity.is_a() in SWEEP:
        return 0
    if entity.is_a() in LINEAR:
        lo = Vector([min(c[i] for c in obj.bound_box) for i in range(3)])
        hi = Vector([max(c[i] for c in obj.bound_box) for i in range(3)])
        size = hi - lo
        return max(range(3), key=lambda i: size[i])
    return 2


gewachsen = 0
for task in ifc.by_type("IfcTask") if not ansichten else ():
    outputs = ifcopenshell.util.sequence.get_task_outputs(task)
    if not outputs or not task.TaskTime:
        continue
    s = frame_of(ifcopenshell.util.date.ifc2datetime(task.TaskTime.ScheduleStart))
    c = frame_of(ifcopenshell.util.date.ifc2datetime(task.TaskTime.ScheduleFinish))
    items = [(e, stuecke.get((e.id(), task.id())) or tool.Ifc.get_object(e)) for e in outputs]
    # Walls with window openings do not grow: a rising wall would slice through its windows
    items = [(e, o) for e, o in items if o is not None and any(e.is_a(k) for k in wachsen)
             and not (e.is_a("IfcWall") and any(rel.RelatedOpeningElement.HasFillings
                                                and any(fill.RelatedBuildingElement.is_a("IfcWindow")
                                                        for fill in rel.RelatedOpeningElement.HasFillings)
                                                for rel in e.HasOpenings))]
    if not items:
        continue
    # Columns before walls, segments before terminals; then sweep across the section
    items.sort(key=lambda eo: (ZUERST.get(eo[0].is_a(), 2), round(eo[1].location.x, 1), round(eo[1].location.y, 1)))
    n = len(items)
    dauer = max(c - s, 2)
    for i, (entity, obj) in enumerate(items):
        anfang = s + (0.6 * dauer * i / (n - 1) if n > 1 else 0)
        ende = anfang + (0.4 * dauer if n > 1 else dauer)
        axis = grow_axis(obj, entity)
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
NICHT_ZEIGEN = ("IfcSpace", "IfcOpeningElement")
for o in [o for o in meshes if tool.Ifc.get_entity(o).is_a() in NICHT_ZEIGEN]:
    o.hide_render = True
    o.hide_viewport = True
meshes = [o for o in meshes if tool.Ifc.get_entity(o).is_a() not in NICHT_ZEIGEN]
rahmen = [o for o in meshes if not fokus
          or ifcopenshell.util.element.get_pset(tool.Ifc.get_entity(o), "LVS_Bauteil", "Bauabschnitt") == fokus]
pts = [o.matrix_world @ Vector(c) for o in rahmen for c in o.bound_box]
lo = Vector([min(p[i] for p in pts) for i in range(3)])
hi = Vector([max(p[i] for p in pts) for i in range(3)])
centre = (lo + hi) / 2
radius = (hi - lo).length / 2


def container_of(entity):
    """The spatial container, also for parts of an assembly (stair flights, curtain wall members)."""
    while entity is not None:
        container = ifcopenshell.util.element.get_container(entity)
        if container is not None:
            return container
        entity = ifcopenshell.util.element.get_aggregate(entity)
    return None


# --- Cutaway ---------------------------------------------------------------------
# A model can mark what to hide (LVS_Bauteil.Schnitt = "ausblenden" / "sichtbar").
# Without any marks, partitions in the southern half (with paint and doors) are hidden as well.
markiert = any(ifcopenshell.util.element.get_pset(tool.Ifc.get_entity(o), "LVS_Bauteil", "Schnitt")
               for o in meshes)


def im_schnitt_versteckt(obj) -> bool:
    entity = tool.Ifc.get_entity(obj)
    marke = ifcopenshell.util.element.get_pset(entity, "LVS_Bauteil", "Schnitt")
    fassade = ifcopenshell.util.element.get_pset(entity, "LVS_Bauteil", "Seite") in ("Süd", "Ost")
    mitte_y = sum((obj.matrix_world @ Vector(c)).y for c in obj.bound_box) / 8
    # without marks: partitions in the southern half, with their paint and doors
    ausbau = ((entity.is_a("IfcWall") and entity.PredefinedType == "PARTITIONING")
              or (entity.is_a("IfcCovering") and entity.PredefinedType == "CLADDING")
              or (entity.is_a("IfcDoor") and not fassade))
    trennwand = not markiert and ausbau and mitte_y < centre.y
    return (fassade or trennwand or marke == "ausblenden") and marke != "sichtbar"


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
def storey_key(s_):
    """The storey key used in LVS_Bauteil.Geschoss (e.g. "2OG"), from its first element."""
    for rel in s_.ContainsElements:
        for e in rel.RelatedElements:
            return ifcopenshell.util.element.get_pset(e, "LVS_Bauteil", "Geschoss")


def ueber_geschoss(obj, storey) -> bool:
    """Above the storey section: in a higher storey, or the storey's own ceiling or roof
    (a slab or covering more than 2 m above its floor; floors, screed and seating tiers
    stay visible, suspended ceilings too: they are see-through)."""
    entity = tool.Ifc.get_entity(obj)
    container = container_of(entity)
    oben = container is not None and container.Elevation > storey.Elevation + 0.01
    unten = min((obj.matrix_world @ Vector(c)).z for c in obj.bound_box)
    eigene_decke = (container == storey and entity.is_a() in ("IfcSlab", "IfcCovering")
                    and unten > storey.Elevation + 2.0
                    and not (entity.is_a("IfcCovering") and entity.PredefinedType == "CEILING"))  # see-through
    return oben or eigene_decke


if geschoss:
    # G is the storey key used in LVS_Bauteil.Geschoss (e.g. "2OG") or the storey name
    storey = next(s_ for s_ in ifc.by_type("IfcBuildingStorey") if geschoss in (s_.Name, storey_key(s_)))
    hoehe = storey.Elevation
    versteckt = 0
    for obj in meshes:
        if ueber_geschoss(obj, storey):
            ausblenden(obj)
            versteckt += 1
    print(f"Geschoss {geschoss} ({storey.Name}): {versteckt} Bauteile darüber ausgeblendet")
    # Elements of this storey or below that reach higher (a lift running through all storeys)
    # are cut at the next storey's floor level, so nothing sticks out of the section.
    oberkante = min((s_.Elevation for s_ in ifc.by_type("IfcBuildingStorey") if s_.Elevation > hoehe + 0.01), default=None)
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
        tasks = [t for t in ifc.by_type("IfcTask") if t.TaskTime and any(
            ifcopenshell.util.element.get_container(e) == storey for e in ifcopenshell.util.sequence.get_task_outputs(t))]
        t0 = min(ifcopenshell.util.date.ifc2datetime(t.TaskTime.ScheduleStart) for t in tasks)
        t1 = max(ifcopenshell.util.date.ifc2datetime(t.TaskTime.ScheduleFinish) for t in tasks)
        daten = [(t0 + (t1 - t0) * q).date().isoformat() for q in (0.12, 0.40, 0.70, 1.0)]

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
        ziel = Vector((centre.x, centre.y, storey.Elevation))
        cam_data.ortho_scale = max(hi.x - lo.x, (hi.y - lo.y) * 16 / 9) * 1.08
        cam.location = ziel + richtung * radius * 3
    else:
        cam.location = centre + richtung * (radius / math.tan(vfov / 2) * (0.62 if ansicht == "schnitt" else 0.72))
    if ansicht == "schnitt":
        cam.location.z = lo.z + 1.7  # eye level: looking up into every storey's ceiling zone
    if ansicht == "geschoss":  # look down into the storey, framed on the plan
        ziel = Vector((centre.x, centre.y, storey.Elevation + 1.0))
        plan = math.hypot(hi.x - lo.x, hi.y - lo.y) / 2
        cam.location = ziel + richtung * (plan / math.tan(vfov / 2) * 0.92)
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
label_data.body = (f"Grundriss-Schnitt {storey.Name}" if geschoss else "Schnitt, Fassade Süd/Ost offen" if schnitt
                   else "Schnittmodell" if schnittmodell is not None else "Gesamtansicht")
label = bpy.data.objects.new("Ansichtlabel", label_data)
scene.collection.objects.link(label)
label.parent = cam
label.location = (-0.98, 0.43, -2.0)
label.scale = (0.035, 0.035, 0.035)
label.color = (0.1, 0.1, 0.1, 1)
label.visible_shadow = False

if ansichten:
    scene.render.image_settings.file_format = "PNG"
    label.location = (-0.98, 0.50, -2.0)  # no date above it

    def zeigen(verstecken) -> None:
        for obj in meshes:
            obj.hide_render = bool(verstecken(obj))

    def durchsichtig(obj) -> bool:
        return bool(ifcopenshell.util.element.get_pset(tool.Ifc.get_entity(obj), "LVS_Bauteil", "Transparenz"))

    def unter_geschoss(obj, storey) -> bool:
        container = container_of(tool.Ifc.get_entity(obj))
        return container is not None and container.Elevation < storey.Elevation - 0.01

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
    if (ifc.by_type("IfcProject")[0].Name or "").startswith("Bürohaus Kastanienhof"):
        # into the courtyard (Kastanienhof only): from above the north-east inner corner of the roof, steeply
        # down onto the yard and the south and west courtyard façades
        zeigen(durchsichtig)
        erde.hide_render = True
        cam_data.type = "PERSP"
        ziel = Vector((centre.x - 3.5, centre.y - 3.5, 1.5))
        cam.location = Vector((centre.x + 9.0, centre.y + 9.0, hi.z + 10.0))
        cam.rotation_euler = (ziel - cam.location).to_track_quat("-Z", "Y").to_euler()
        bild("06_hof", "Blick in den Hof von Nordosten")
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

    for i, st in enumerate(sorted(ifc.by_type("IfcBuildingStorey"), key=lambda s_: s_.Elevation or 0.0)):
        zeigen(lambda o: ueber_geschoss(o, st) or unter_geschoss(o, st) or durchsichtig(o))
        for linien, flug in stufen:
            linien.hide_render = flug.hide_render
        kamera((0.0, 0.0, 1.0), "grundriss", st)
        # a real cut: the camera clips everything above the cut height. A clipped body shows no
        # cap, so every body crossing the cut gets a cut copy of its mesh, closed at the cut
        # (doors and windows stay open: lintels above them are gone). Cut walls and columns turn
        # dark, cut windows and doors take their plan colours.
        schnitt_z = st.Elevation + SCHNITTHOEHE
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
        bild(f"{10 + i}_grundriss_{storey_key(st) or st.Name}", f"Grundriss-Schnitt {st.Name}",
             tiefe=cam_data.clip_start + 0.01)
        for obj, farbe, daten_ in geschnitten:
            kopie = obj.data
            obj.color, obj.data = farbe, daten_
            bpy.data.meshes.remove(kopie)
    for linien, _ in stufen:
        linien.hide_render = True
    cam_data.clip_start = 0.1

    # single rooms (Ziegelhof, Kastanienhof): IfcSpace number, expected name, file, label, side the camera looks
    # from (+1 north, -1 south: Ziegelhof from the side away from the room's windows, so the inside of the façade
    # shows; the Kastanienhof office from the courtyard side, so its glazed partition to the corridor shows)
    RAUMBILDER = [("1OG.04", "Büro 2P", "20_raum_buero_1OG", "Raum 1OG.04 Büro 2P, von oben (Decke ausgeblendet)", 1),
                  ("1OG.18", "WC Damen", "21_raum_wc_damen_1OG", "Raum 1OG.18 WC Damen, von oben (Decke ausgeblendet)",
                   -1),
                  ("EG.02", "Eingangshalle", "22_raum_eingangshalle_EG",
                   "Raum EG.02 Eingangshalle, von oben (Decke ausgeblendet)", 1)]
    projekt = ifc.by_type("IfcProject")[0].Name or ""
    # Kastanienhof: the precast slab over a storey belongs to that storey, so it is left out here too
    decke_im_geschoss = projekt.startswith("Bürohaus Kastanienhof")
    if decke_im_geschoss:
        RAUMBILDER = [("1OG.38", "Büro 2P", "20_raum_buero_hof_1OG",
                       "Raum 1OG.38 Büro 2P zum Hof, von oben (Decke ausgeblendet)", 1),
                      ("1OG.14", "WC Damen", "21_raum_wc_damen_1OG", "Raum 1OG.14 WC Damen, von oben (Decke ausgeblendet)",
                       -1),
                      ("EG.34", "Eingangshalle", "22_raum_eingangshalle_EG",
                       "Raum EG.34 Eingangshalle, von oben (Decke ausgeblendet)", -1)]
    if projekt.startswith(("Bürohaus Ziegelhof", "Bürohaus Kastanienhof")):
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

        for nummer, name, datei, text, von in RAUMBILDER:
            o = raum_objekte.get(nummer)
            space = tool.Ifc.get_entity(o) if o else None
            if space is None or space.LongName != name:
                print("Raum fehlt:", nummer, name)
                continue
            st = ifcopenshell.util.element.get_aggregate(space)
            r_lo, r_hi = box(o)

            def weg(obj, st=st, r_lo=r_lo, r_hi=r_hi) -> bool:
                e = tool.Ifc.get_entity(obj)
                if ueber_geschoss(obj, st) or unter_geschoss(obj, st) or durchsichtig(obj):
                    return True
                if e.is_a("IfcCovering") and e.PredefinedType == "CEILING":
                    return True
                lo_, hi_ = box(obj)
                if (decke_im_geschoss and e.is_a("IfcSlab") and e.PredefinedType in ("FLOOR", "ROOF")
                        and lo_.z > st.Elevation + 1.0):
                    return True
                return any(hi_[i] < r_lo[i] - RAND or lo_[i] > r_hi[i] + RAND for i in (0, 1))

            zeigen(weg)
            cam_data.type = "PERSP"
            ziel = Vector(((r_lo.x + r_hi.x) / 2, (r_lo.y + r_hi.y) / 2, st.Elevation + 0.8))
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
