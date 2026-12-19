"""The cedar water tower that stands on New York's pre-war roofs, for src/world/roofs.js: a detailed version for the
roofs near the camera (tank_hi) and a light one for the distance (tank_lo).

  blender -b -P tools/blender/roof_kit.py -- assets/models/roof.glb [preview_dir]

(Blender 4.2 or later, headless.)  The helpers are in kitlib.py beside this script.

Real size: a 3.5 m wooden tank, 3.5 m tall, bound with steel hoops, under a conical roof with a hatch and a finial,
on a 3 m steel stand of four legs with cross bracing and two dunnage beams, and a ladder up one side.  The origin is
the roof surface under the middle of the stand.  Materials are named tone_<n> and the game inks each tone:
  0 steel   1 cedar staves   2 hoops   3 roof
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kitlib as bk  # noqa: E402

argv = bk.args()
OUT = argv[0] if argv else 'assets/models/roof.glb'
PREVIEW = argv[1] if len(argv) > 1 else None

bk.reset()
MATS = {t: bk.material('tone_%d' % t, c) for t, c in {0: '#2c3038', 1: '#8a5b3c', 2: '#3a3a40', 3: '#4a4a52'}.items()}
_n = [0]


def T(ob, tone):
    ob.data.materials.clear()
    ob.data.materials.append(MATS[tone])
    return ob


def nm():
    _n[0] += 1
    return 'part%04d' % _n[0]


def C(r, h, at, tone, seg=8, top=None, caps=True):
    ob = T(bk.cylinder(nm(), r, h, at, segments=seg, radius_top=top), tone)
    if not caps:  # an open band: drop the end caps
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if abs(f.normal.z) > .9], context='FACES')
        bm.to_mesh(ob.data)
        bm.free()
    return ob


def B(size, at, tone):
    return T(bk.box(nm(), size, at), tone)


def rod(a, b, r, tone, seg=4):
    a, b = Vector(a), Vector(b)
    d = b - a
    ob = bk.cylinder(nm(), r, d.length, (0, 0, 0), segments=seg)
    ob.data.transform(Matrix.Translation(a) @ Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix().to_4x4())
    ob.data.update()
    return T(ob, tone)


def tower(hi):
    seg = 16 if hi else 8
    R, H0, H1 = 1.75, 3.1, 6.6
    parts = []
    # the stand: four legs, two dunnage beams under the tank, X-bracing on every side
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(B((0.16, 0.16, H0), (sx * 1.0, sy * 1.0, 0), 0) if hi else rod((sx * 1.0, sy * 1.0, 0), (sx * 1.0, sy * 1.0, H0), 0.09, 0, 3))
    if hi:
        for sx in (-1, 1):
            parts.append(B((0.22, 2.6, 0.22), (sx * 1.0, 0, H0 - 0.22), 0))
        for k in range(4):
            a = k * math.pi / 2
            ca, sa = math.cos(a), math.sin(a)
            p0 = Vector((ca - sa, sa + ca, 0)) * 1.0
            p1 = Vector((ca + sa, sa - ca, 0)) * 1.0
            parts.append(rod((p0.x, p0.y, 0.3), (p1.x, p1.y, H0 - 0.3), 0.025, 0, 3))
            parts.append(rod((p1.x, p1.y, 0.3), (p0.x, p0.y, H0 - 0.3), 0.025, 0, 3))
            parts.append(rod((p0.x, p0.y, 1.6), (p1.x, p1.y, 1.6), 0.03, 0, 3))
    # the tank: a floor, the staves, the hoops
    parts.append(C(R, H1 - H0, (0, 0, H0), 1, seg=seg))
    if hi:
        for z in (3.35, 4.0, 4.65, 5.3, 5.95, 6.45):
            parts.append(C(R + 0.03, 0.07, (0, 0, z), 2, seg=seg, caps=False))
    # the roof: a shallow cone with an overhang, a hatch and a finial
    parts.append(C(R + 0.12, 1.0, (0, 0, H1), 3, seg=seg, top=0.06))
    if hi:
        parts.append(C(R + 0.12, 0.06, (0, 0, H1 - 0.04), 3, seg=seg))
        parts.append(bk.sphere(nm(), 0.11, (0, 0, H1 + 0.98), segments=8, rings=5))
        T(parts[-1], 0)
        hatch = B((0.6, 0.5, 0.22), (0, 0, 0), 3)
        hatch.rotation_euler = (math.radians(-27), 0, 0)
        hatch.location = (0, -1.05, H1 + 0.38)
        parts.append(hatch)
        # a ladder up the side, from the roof to the hatch
        for sx in (-0.22, 0.22):
            parts.append(rod((sx, -R - 0.12, 0.0), (sx, -R - 0.12, H1 + 0.3), 0.022, 0, 3))
        for k in range(1, 14):
            z = k * 0.5
            parts.append(rod((-0.22, -R - 0.12, z), (0.22, -R - 0.12, z), 0.014, 0, 3))
    ob = bk.join(parts, 'tank_%s' % ('hi' if hi else 'lo'))
    bk.clean_mesh(ob, 1e-5)
    bk.smooth(ob, 35)
    return ob


KITS = [tower(True), tower(False)]
bk.report(KITS)
if PREVIEW:
    import blkit as pv

    KITS[1].location.x = 5
    pv.studio(KITS)
    pv.camera('three_quarter', KITS, lens=50)
    pv.render(PREVIEW + '/roof.png', label='tank hi / lo', size=640)
    KITS[1].location.x = 0
bk.export_glb(OUT, KITS)
