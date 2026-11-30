"""Free-form shapes for the demo models: wavy outlines, shells, mounds.

Pure math, no IFC. Outlines are counter-clockwise lists of (x, y); meshes are
(vertices, faces) with faces as index lists, closed so that volumes are valid,
outward-facing (counter-clockwise seen from outside).
"""

from __future__ import annotations

import math


def welle(rx: float, ry: float, amp: float, k: int, phase: float, rot_deg: float, n: int = 40):
    """Closed wavy outline around (0, 0): an ellipse whose radius swings by
    ±`amp` (relative) `k` times around, rotated by `rot_deg`. Counter-clockwise."""
    rot = math.radians(rot_deg)
    pts = []
    for i in range(n):
        t = 2 * math.pi * i / n
        f = 1 + amp * math.sin(k * t + phase)
        x, y = rx * f * math.cos(t), ry * f * math.sin(t)
        pts.append((x * math.cos(rot) - y * math.sin(rot), x * math.sin(rot) + y * math.cos(rot)))
    return pts


def skaliert(pts, faktor: float):
    return [(x * faktor, y * faktor) for x, y in pts]


def segmente(pts):
    """Edges of a closed outline: (start, length, angle in degrees)."""
    out = []
    for i, (x0, y0) in enumerate(pts):
        x1, y1 = pts[(i + 1) % len(pts)]
        out.append(((x0, y0), math.hypot(x1 - x0, y1 - y0), math.degrees(math.atan2(y1 - y0, x1 - x0))))
    return out


def seite(dx: float, dy: float) -> str:
    """Compass side of a direction from the centre (y = north)."""
    w = math.degrees(math.atan2(dy, dx))
    if -135 <= w < -45:
        return "Süd"
    if -45 <= w < 45:
        return "Ost"
    if 45 <= w < 135:
        return "Nord"
    return "West"


def schale(rx: float, ry: float, rz: float, dicke: float, az0: float, az1: float,
           nu: int = 28, nv: int = 10, top_deg: float = 86.0):
    """Shell: the part of an ellipsoid's upper half between azimuths az0..az1
    (degrees, counter-clockwise from +x), `dicke` thick, open where the azimuth
    range leaves a gap. Closed solid: outer and inner surface plus rims."""
    voll = abs((az1 - az0) % 360) < 1e-6 and az1 != az0
    nu_pts = nu if voll else nu + 1
    verts = []

    def ring(sx, sy, sz):
        start = len(verts)
        for j in range(nv + 1):
            e = math.radians(top_deg) * j / nv
            for i in range(nu_pts):
                a = math.radians(az0 + (az1 - az0) * i / nu)
                verts.append((sx * math.cos(e) * math.cos(a), sy * math.cos(e) * math.sin(a), sz * math.sin(e)))
        return start

    o = ring(rx, ry, rz)
    inn = ring(rx - dicke, ry - dicke, rz - dicke)

    def idx(base, i, j):
        return base + j * nu_pts + (i % nu_pts)

    faces = []
    cols = nu if voll else nu  # quads per row
    for j in range(nv):
        for i in range(cols):
            a, b = idx(o, i, j), idx(o, i + 1, j)
            c, d = idx(o, i + 1, j + 1), idx(o, i, j + 1)
            faces.append([a, b, c, d])  # outer, outward
            a, b = idx(inn, i, j), idx(inn, i + 1, j)
            c, d = idx(inn, i + 1, j + 1), idx(inn, i, j + 1)
            faces.append([a, d, c, b])  # inner, facing the inside
    for i in range(cols):  # bottom rim and top rim
        faces.append([idx(o, i, 0), idx(inn, i, 0), idx(inn, i + 1, 0), idx(o, i + 1, 0)])
        faces.append([idx(o, i, nv), idx(o, i + 1, nv), idx(inn, i + 1, nv), idx(inn, i, nv)])
    if not voll:  # side rims at the opening
        for j in range(nv):
            faces.append([idx(o, 0, j), idx(o, 0, j + 1), idx(inn, 0, j + 1), idx(inn, 0, j)])
            faces.append([idx(o, nu, j), idx(inn, nu, j), idx(inn, nu, j + 1), idx(o, nu, j + 1)])
    return verts, faces


def huegel(laenge: float, breite: float, hoehe: float, peak_x: float, peak_y: float,
           sx: float, sy: float, rand: float = 0.3, nx: int = 24, ny: int = 10):
    """Earth mound on a rectangle 0..laenge × 0..breite: flat base, top at least
    `rand` thick, rising to `hoehe` at (peak_x, peak_y) with spreads sx, sy."""
    def z(x, y):
        return rand + hoehe * math.exp(-(((x - peak_x) / sx) ** 2 + ((y - peak_y) / sy) ** 2))

    verts = []
    for j in range(ny + 1):
        for i in range(nx + 1):
            x, y = laenge * i / nx, breite * j / ny
            verts.append((x, y, z(x, y)))
    base = len(verts)
    for j in range(ny + 1):
        for i in range(nx + 1):
            verts.append((laenge * i / nx, breite * j / ny, 0.0))

    def t(i, j):
        return j * (nx + 1) + i

    faces = []
    for j in range(ny):
        for i in range(nx):
            faces.append([t(i, j), t(i + 1, j), t(i + 1, j + 1), t(i, j + 1)])  # top, up
            faces.append([base + t(i, j), base + t(i, j + 1), base + t(i + 1, j + 1), base + t(i + 1, j)])  # bottom
    for i in range(nx):  # south and north sides
        faces.append([base + t(i, 0), base + t(i + 1, 0), t(i + 1, 0), t(i, 0)])
        faces.append([base + t(i + 1, ny), base + t(i, ny), t(i, ny), t(i + 1, ny)])
    for j in range(ny):  # west and east sides
        faces.append([base + t(0, j + 1), base + t(0, j), t(0, j), t(0, j + 1)])
        faces.append([base + t(nx, j), base + t(nx, j + 1), t(nx, j + 1), t(nx, j)])
    return verts, faces
