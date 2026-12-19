"""The street fixtures src/world/streetprops.js places from the street map: lamp posts, signals, hydrants and
subway entrances, each modelled to its real size, in a detailed version for near the camera (<kind>_hi) and a
light one for the distance (<kind>_lo).

  blender -b -P tools/blender/street_kit.py -- assets/models/street.glb [preview_dir]

(Blender 4.2 or later, headless.)  The helpers are in kitlib.py beside this script.

Each object's origin is the foot of the fixture on the pavement; +z in three.js (Blender -Y) points out over the
road.  Materials are named tone_<n> and the game inks each tone:
  0 iron   1 signal housing   2 globe glass (mint)   3 paper white   4 lamp glass   5 hydrant red
  6 railing green   7 red lens   8 amber lens   9 green lens   10 street-name blade
Sizes: the octagonal NYC lamp post, 8.8 m with a 2.6 m davit arm and a cobra head; a signal pole with a 5.2 m
mast arm; the 0.8 m hydrant; a 1.8 m x 3.2 m stair opening with globe lamps on 2.4 m posts.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kitlib as bk  # noqa: E402

argv = bk.args()
OUT = argv[0] if argv else 'assets/models/street.glb'
PREVIEW = argv[1] if len(argv) > 1 else None

bk.reset()
TONES = {0: '#2c3038', 1: '#d9a93a', 2: '#7fdca4', 3: '#f1ede2', 4: '#ffe7a8', 5: '#d9503c', 6: '#2f5a46',
         7: '#d23a2a', 8: '#f0a22a', 9: '#3ac27a', 10: '#2f7a4e'}
MATS = {t: bk.material('tone_%d' % t, c) for t, c in TONES.items()}
_n = [0]


def nm():
    _n[0] += 1
    return 'part%04d' % _n[0]


def T(ob, tone):
    ob.data.materials.clear()
    ob.data.materials.append(MATS[tone])
    return ob


def B(size, at, tone, rx=0.0, rz=0.0):
    ob = bk.box(nm(), size, at)
    ob.rotation_euler = (math.radians(rx), 0, math.radians(rz))
    return T(ob, tone)


def C(r, h, at, tone, seg=8, top=None, axis='Z'):
    return T(bk.cylinder(nm(), r, h, at, segments=seg, radius_top=top, axis=axis), tone)


def rod(a, b, r0, r1, tone, seg=6):
    """A tapered rod from point a to point b."""
    a, b = Vector(a), Vector(b)
    d = b - a
    ob = bk.cylinder(nm(), r0, d.length, (0, 0, 0), segments=seg, radius_top=r1)
    rot = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix().to_4x4()
    ob.data.transform(Matrix.Translation(a) @ rot)
    ob.data.update()
    return T(ob, tone)


def curve(p0, p1, p2, r0, r1, tone, n=6, seg=6):
    """A quadratic Bezier arm made of short tapered rods."""
    pts = [Vector(p0) * (1 - t) ** 2 + Vector(p1) * 2 * (1 - t) * t + Vector(p2) * t * t for t in (k / n for k in range(n + 1))]
    return [rod(pts[k], pts[k + 1], r0 + (r1 - r0) * k / n, r0 + (r1 - r0) * (k + 1) / n, tone, seg) for k in range(n)]


def lathe(profile, tone, seg=12):
    """Turn a (radius, height) profile about z."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        rings.append([bm.verts.new((math.cos(2 * math.pi * i / seg) * r, math.sin(2 * math.pi * i / seg) * r, z)) for i in range(seg)])
    for a, b in zip(rings, rings[1:]):
        for i in range(seg):
            bm.faces.new((a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = bk.new_object(nm(), bm)
    bk.smooth(ob, 50)
    return T(ob, tone)


def blob(centre, radii, tone, tilt=0.0, seg=10, rings=6):
    """An ellipsoid: the lamp hoods and lenses.  `tilt` dips its -y end by that many degrees."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    bmesh.ops.scale(bm, vec=radii, verts=bm.verts)
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(tilt), 3, 'X'), verts=bm.verts)
    bmesh.ops.translate(bm, vec=centre, verts=bm.verts)
    ob = bk.new_object(nm(), bm)
    bk.smooth(ob, 180)
    return T(ob, tone)


def kit(name, parts):
    ob = bk.join(parts, name)
    bk.clean_mesh(ob, 1e-5)
    bk.smooth(ob, 40)
    return ob


KITS = []

# ---- lamp post: an octagonal steel pole on a flared base, a davit arm curving out over the road, a cobra head
lamp = [lathe([(0.27, 0), (0.25, 0.12), (0.19, 0.2), (0.17, 0.95), (0.2, 1.0), (0.2, 1.06), (0.15, 1.1)], 0, seg=8),
        C(0.14, 7.2, (0, 0, 1.1), 0, seg=8, top=0.085)]
lamp += curve((0, 0, 7.9), (0, -0.15, 9.0), (0, -2.55, 8.95), 0.075, 0.05, 0)
lamp += [blob((0, -2.95, 8.86), (0.19, 0.5, 0.12), 0, tilt=4),  # the cobra head's hood
         blob((0, -2.98, 8.8), (0.14, 0.38, 0.05), 4, tilt=4),  # its glass bowl, just proud of the hood
         rod((0, -2.5, 8.93), (0, -2.62, 8.9), 0.07, 0.09, 0)]  # the slip-fitter collar
KITS.append(kit('lamp_hi', lamp))
KITS.append(kit('lamp_lo', [C(0.15, 8.0, (0, 0, 0), 0, seg=4, top=0.08), B((0.1, 2.6, 0.1), (0, -1.3, 8.85), 0),
                            B((0.34, 0.9, 0.18), (0, -2.95, 8.74), 4, rx=4)]))

# ---- signal: a pole with a mast arm over the road, a three-lens head on the arm and one on the pole,
# a pedestrian signal, and the green street-name blades on top
def head(x, y, z, face):
    """A signal head centred at (x, y, z) whose lenses face +x (face = 1) or -x (face = -1)."""
    parts = [B((0.32, 0.36, 1.05), (x, y, z - 0.525), 1)]
    for k, tone in enumerate((7, 8, 9)):
        zz = z + 0.33 - k * 0.33
        parts.append(C(0.1, 0.03, (x + face * 0.175, y, zz - 0.1), tone, seg=10, axis='X'))
        parts.append(B((0.2, 0.24, 0.025), (x + face * 0.26, y, zz + 0.11), 1))  # visor
    parts.append(B((0.04, 0.5, 1.2), (x - face * 0.18, y, z - 0.6), 0))  # backplate
    return parts


sig = [lathe([(0.26, 0), (0.24, 0.1), (0.18, 0.18), (0.16, 0.8), (0.19, 0.85), (0.15, 0.9)], 0, seg=8),
       C(0.15, 5.6, (0, 0, 0.9), 0, seg=8, top=0.11)]
sig += [rod((0, 0, 6.0), (0, -5.3, 6.0), 0.1, 0.06, 0, seg=6), rod((0, 0, 5.2), (0, -1.8, 5.95), 0.045, 0.04, 0, seg=5)]
sig += head(0, -4.6, 5.75, 1) + head(0.2, 0, 3.9, 1)
sig += [B((0.3, 0.3, 0.32), (-0.24, 0, 2.75), 1), B((0.025, 0.22, 0.22), (-0.4, 0, 2.8), 3)]  # pedestrian signal
sig += [B((1.2, 0.03, 0.24), (0, 0, 6.55), 10), B((0.03, 1.2, 0.24), (0, 0, 6.85), 10),
        B((1.24, 0.035, 0.03), (0, 0, 6.79), 3), B((0.035, 1.24, 0.03), (0, 0, 7.09), 3)]
KITS.append(kit('signal_hi', sig))
KITS.append(kit('signal_lo', [C(0.15, 6.1, (0, 0, 0), 0, seg=4, top=0.11), B((0.12, 5.2, 0.12), (0, -2.6, 5.94), 0),
                              B((0.34, 0.36, 1.05), (0, -4.6, 5.2), 1), B((0.32, 0.32, 0.85), (0.2, 0, 3.05), 1),
                              B((1.2, 0.04, 0.24), (0, 0, 6.55), 10)]))

# ---- hydrant: a lathe-turned barrel with its bonnet, two hose nozzles and the pumper nozzle facing the road
hyd = [lathe([(0.17, 0), (0.17, 0.05), (0.12, 0.08), (0.115, 0.5), (0.135, 0.53), (0.135, 0.58), (0.12, 0.6),
              (0.1, 0.68), (0.05, 0.73), (0.035, 0.8)], 5, seg=12)]
hyd += [C(0.045, 0.28, (0, 0, 0.385), 3, seg=8, axis='X'), C(0.06, 0.14, (0, -0.15, 0.365), 3, seg=8, axis='Y')]
KITS.append(kit('hydrant_hi', hyd))
KITS.append(kit('hydrant_lo', [C(0.13, 0.62, (0, 0, 0), 5, seg=6, top=0.1), C(0.045, 0.28, (0, 0, 0.385), 5, seg=4, axis='X')]))

# ---- subway entrance: the stair opening with its first steps catching the light, iron railings on three sides,
# and a globe lamp on a post at each front corner
W, L = 1.8, 3.2
sub = [B((W, L, 0.02), (0, 0, 0.0), 0)]
for k in range(7):  # step nosings, dropping away into the dark
    sub.append(B((W - 0.1, 0.05, 0.015), (0, -L / 2 + 0.35 + k * 0.4, 0.021), 3))
for side in (1, -1):
    x = side * (W / 2 + 0.05)
    sub += [rod((x, -L / 2, 0), (x, -L / 2, 1.05), 0.03, 0.03, 6), rod((x, L / 2, 0), (x, L / 2, 1.05), 0.03, 0.03, 6),
            rod((x, -L / 2, 1.05), (x, L / 2, 1.05), 0.035, 0.035, 6), rod((x, -L / 2, 0.55), (x, L / 2, 0.55), 0.02, 0.02, 6)]
    sub += [rod((x, -L / 2 + 0.4 * k, 0.05), (x, -L / 2 + 0.4 * k, 1.05), 0.012, 0.012, 6, seg=4) for k in range(1, 8)]
    sub += [lathe([(0.07, 0), (0.05, 0.1), (0.04, 2.2), (0.06, 2.28)], 0, seg=6)]
    sub[-1].location = (x, -L / 2, 0)
    globe = bk.sphere(nm(), 0.18, (x, -L / 2, 2.27), segments=10, rings=6)
    sub.append(T(globe, 2))
sub += [rod((-W / 2 - 0.05, L / 2, 1.05), (W / 2 + 0.05, L / 2, 1.05), 0.035, 0.035, 6),
        rod((-W / 2 - 0.05, L / 2, 0.55), (W / 2 + 0.05, L / 2, 0.55), 0.02, 0.02, 6),
        B((1.1, 0.04, 0.3), (0, L / 2 + 0.03, 0.62), 0), B((0.9, 0.045, 0.12), (0, L / 2 + 0.035, 0.71), 3)]  # name plate
KITS.append(kit('subway_hi', sub))
KITS.append(kit('subway_lo', [B((W, L, 0.02), (0, 0, 0), 0), B((0.08, L, 1.05), (W / 2 + 0.05, 0, 0), 6),
                              B((0.08, L, 1.05), (-W / 2 - 0.05, 0, 0), 6), B((W + 0.18, 0.08, 1.05), (0, L / 2, 0), 6),
                              C(0.05, 2.2, (W / 2 + 0.05, -L / 2, 0), 0, seg=4), C(0.05, 2.2, (-W / 2 - 0.05, -L / 2, 0), 0, seg=4),
                              blob((W / 2 + 0.05, -L / 2, 2.4), (0.18, 0.18, 0.18), 2, seg=6, rings=4),
                              blob((-W / 2 - 0.05, -L / 2, 2.4), (0.18, 0.18, 0.18), 2, seg=6, rings=4)]))

for o in list(bpy.data.objects):
    if o.type == 'MESH' and not any(o.name.startswith(k) for k in ('lamp_', 'signal_', 'hydrant_', 'subway_')):
        bpy.data.objects.remove(o)

bk.report(KITS)
if PREVIEW:
    import blkit as pv

    pv.studio(KITS)
    shots = []
    for o in KITS:
        for p_ in KITS:
            p_.hide_render = p_ is not o
        pv.camera('three_quarter', [o], lens=50)
        path = '%s/%s.png' % (PREVIEW, o.name)
        pv.render(path, label=o.name, size=320)
        shots.append(path)
    for p_ in KITS:
        p_.hide_render = False
    pv.sheet(shots, PREVIEW + '/sheet.png', cols=4)
bk.export_glb(OUT, KITS)
