# SPDX-License-Identifier: GPL-3.0-or-later
"""Combine 4D clips into one collage video, all running in sync (same schedule, same frames).

    blender -b --python blender/collage.py -- OUT.mp4 GESAMT.mp4 CLIP2.mp4 [CLIP3.mp4 ...]

Layout on 1920 × 1080: the first clip large (2/3 × 2/3, top left), up to five more as
small tiles — two in the right column, three along the bottom:

    ┌─────────────────────┬──────────┐
    │                     │  clip 2  │
    │       clip 1        ├──────────┤
    │                     │  clip 3  │
    ├──────────┬──────────┼──────────┤
    │  clip 4  │  clip 5  │  clip 6  │
    └──────────┴──────────┴──────────┘

Each clip carries its own date and view label, so the tiles explain themselves.
Uses Blender's video sequence editor, so it runs wherever render_4d.py runs.
"""

import sys
from pathlib import Path

import bpy

args = sys.argv[sys.argv.index("--") + 1:]
bild = next((int(a.split("=")[1]) for a in args if a.startswith("--bild=")), None)  # one frame as PNG
bis = next((int(a.split("=")[1]) for a in args if a.startswith("--bis=")), None)  # test: first N frames only
args = [a for a in args if not a.startswith("--")]
out, clips = Path(args[0]).resolve(), [Path(a).resolve() for a in args[1:]]
if not 2 <= len(clips) <= 6:
    raise SystemExit("2 bis 6 Clips")

bpy.ops.wm.read_homefile(use_empty=True)
scene = bpy.context.scene
scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
scene.render.fps = 24
se = scene.sequence_editor_create()
strips = se.strips if hasattr(se, "strips") else se.sequences  # Blender 5 renamed sequences → strips

W, H = 1920, 1080
kachel = (W / 3, H / 3)
# (centre x, centre y measured from the bottom, scale relative to the full frame)
plaetze = [(W / 3, H * 2 / 3, 2 / 3),
           (W * 5 / 6, H * 5 / 6, 1 / 3), (W * 5 / 6, H / 2, 1 / 3),
           (W / 6, H / 6, 1 / 3), (W / 2, H / 6, 1 / 3), (W * 5 / 6, H / 6, 1 / 3)]
if len(clips) <= 3:  # two or three clips: one row of equal tiles instead
    n = len(clips)
    plaetze = [(W / n * (i + 0.5), H / 2, 1 / n) for i in range(n)]

laenge = 0
for i, (clip, (cx, cy, s)) in enumerate(zip(clips, plaetze)):
    strip = strips.new_movie(name=f"clip{i}", filepath=str(clip), channel=i + 1, frame_start=1)
    # the editor keeps the clip at its own pixel size: scale to the tile width
    breite = strip.elements[0].orig_width if len(strip.elements) and strip.elements[0].orig_width else 1280
    strip.transform.scale_x = strip.transform.scale_y = W * s / breite * 0.99  # thin dark seams
    strip.transform.offset_x = cx - W / 2
    strip.transform.offset_y = cy - H / 2
    strip.blend_type = "ALPHA_OVER"
    laenge = max(laenge, strip.frame_final_end - 1)

scene.frame_start, scene.frame_end = 1, min(laenge, bis) if bis else laenge
settings = scene.render.image_settings
if bild:
    scene.frame_set(bild)
    settings.file_format = "PNG"
    scene.render.use_sequencer = True
    scene.render.filepath = str(out.with_suffix(".png"))
    bpy.ops.render.render(write_still=True)
    raise SystemExit(0)
if hasattr(settings, "media_type"):
    settings.media_type = "VIDEO"
settings.file_format = "FFMPEG"
scene.render.ffmpeg.format = "MPEG4"
scene.render.ffmpeg.codec = "H264"
scene.render.ffmpeg.constant_rate_factor = "HIGH"
scene.render.use_sequencer = True
scene.render.filepath = str(out)
bpy.ops.render.render(animation=True)
print("Collage:", out, f"({len(clips)} Clips, {laenge} Bilder)")
