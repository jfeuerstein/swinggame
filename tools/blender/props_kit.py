"""The park and street furniture kit: every fixture the ground plan places (src/world/furniture.js).

  blender -b -P tools/blender/props_kit.py -- assets/models/props.glb [preview_dir]

(Blender 4.2 or later, headless.)  The helpers are in kitlib.py beside this script.  A preview sheet (the second
path) needs the `blkit` render helpers on Blender's path as well; the GLB does not.

One object per kit, named kit_<name>, its origin at the centre of its footprint on the ground, its front
facing Blender -Y (three.js +z).  Materials are named tone_<n>: the game prints each tone in the
current palette's inks, so the colours here are only for the preview sheet.
  0 ink iron   3 paper/white paint   4 lamp glass   6 park green iron   7 wood   8 granite
  9 foliage   10 play red   11 play blue   13 water   14 rubber/net   15 concrete
Sizes are the real ones (NYC Parks standards where there is one), in metres.
"""
import math
import os
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kitlib as bk  # noqa: E402

argv = bk.args()
OUT = argv[0] if argv else 'assets/models/props.glb'
PREVIEW = argv[1] if len(argv) > 1 else None

bk.reset()
TONES = {0: '#2b2d33', 3: '#f1ede2', 4: '#ffe7a8', 6: '#2f5a46', 7: '#a8754a', 8: '#9a958c', 9: '#4f8a4e',
         10: '#d9503c', 11: '#3f7fbf', 13: '#4aa3c8', 14: '#3a3a3a', 15: '#c9c3b6'}
MATS = {t: bk.material('tone_%d' % t, c) for t, c in TONES.items()}
_n = [0]


def nm():
    _n[0] += 1
    return 'part%04d' % _n[0]


def T(ob, tone):
    ob.data.materials.clear()
    ob.data.materials.append(MATS[tone])
    return ob


def B(size, at, tone, rot=None):
    """Box of size (x, y, z) whose base centre is at `at`; rot = (axis, degrees) about that base centre."""
    ob = bk.box(nm(), size, at)
    if rot:
        ob.rotation_euler = [math.radians(rot[1]) if a == rot[0] else 0 for a in 'XYZ']
    return T(ob, tone)


def C(r, h, at, tone, seg=8, top=None, axis='Z'):
    ob = bk.cylinder(nm(), r, h, at, segments=seg, radius_top=top, axis=axis)
    return T(ob, tone)


def S(r, at, tone, seg=10, rings=6, scale=(1, 1, 1)):
    ob = bk.sphere(nm(), r, at, segments=seg, rings=rings)
    ob.scale = scale
    return T(ob, tone)


def lathe(profile, at, tone, seg=8):
    """A solid of revolution from [(radius, height), ...], bottom to top."""
    bm = bmesh.new()
    rings = []
    for (r, h) in profile:
        ring = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), h)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if profile[0][0] > 1e-4:
        bm.faces.new(list(reversed(rings[0])))
    if profile[-1][0] > 1e-4:
        bm.faces.new(rings[-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = bk.new_object(nm(), bm)
    ob.location = at
    bk.smooth(ob, 50)
    return T(ob, tone)


def side_frame(points, thick, at, tone):
    """A flat cast-iron end frame: an outline in the YZ plane, `thick` wide in X."""
    bm = bmesh.new()
    vs0 = [bm.verts.new((-thick / 2, y, z)) for (y, z) in points]
    vs1 = [bm.verts.new((thick / 2, y, z)) for (y, z) in points]
    bm.faces.new(vs0)
    bm.faces.new(list(reversed(vs1)))
    n = len(points)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((vs0[i], vs0[j], vs1[j], vs1[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = bk.new_object(nm(), bm)
    ob.location = at
    return T(ob, tone)


def kit(name, parts):
    for o in parts:
        bk.apply_transforms(o, location=True)
    ob = bk.join(parts, 'kit_' + name)
    bk.clean_mesh(ob)
    return ob


KITS = []

# ---- bench: the 1939 World's Fair bench of every city park, 1.8 m, iron ends and oak slats, facing -Y
parts = []
end = [(-0.3, 0.0), (-0.2, 0.0), (-0.2, 0.4), (0.2, 0.0), (0.3, 0.0), (0.3, 0.86), (0.22, 0.88), (0.2, 0.46), (-0.3, 0.46)]
for x in (-0.82, 0.82):
    parts.append(side_frame(end, 0.06, (x, 0, 0), 6))
for i, y in enumerate((-0.25, -0.1, 0.05)):
    parts.append(B((1.86, 0.13, 0.04), (0, y, 0.44), 7))
for i, z in enumerate((0.58, 0.76)):
    parts.append(B((1.86, 0.035, 0.12), (0, 0.22 + (z - 0.56) * 0.3, z), 7, ('X', -16)))
KITS.append(kit('bench', parts))

# ---- park lamp: the cast-iron post with an acorn globe, 3.9 m
KITS.append(kit('lamp', [
    lathe([(0.17, 0), (0.17, 0.12), (0.1, 0.25), (0.07, 0.62), (0.06, 3.2), (0.09, 3.3)], (0, 0, 0), 0, 6),
    lathe([(0.09, 3.3), (0.21, 3.45), (0.22, 3.62), (0.12, 3.82), (0.0, 3.9)], (0, 0, 0), 4, 8),
]))

# ---- litter basket: the green wire basket on the corner of every path
KITS.append(kit('bin', [
    C(0.27, 0.8, (0, 0, 0), 6, 8, top=0.31),
    C(0.26, 0.01, (0, 0, 0.8), 14, 8),
]))

# ---- cafe table with two chairs (Bryant Park green)
parts = [C(0.06, 0.72, (0, 0, 0), 6, 6), C(0.25, 0.03, (0, 0, 0), 6, 6), C(0.38, 0.03, (0, 0, 0.72), 6, 10)]
for sx in (-1, 1):
    x = 0.72 * sx
    for dy in (-0.18, 0.18):
        parts.append(B((0.4, 0.03, 0.44), (x, dy, 0), 6))
    parts.append(B((0.42, 0.42, 0.03), (x, 0, 0.44), 6))
    parts.append(B((0.03, 0.42, 0.42), (x + 0.2 * sx, 0, 0.47), 6))
KITS.append(kit('table', parts))

# ---- granite planter with a clipped hedge, along a plaza's kerb
KITS.append(kit('planter', [
    B((2.2, 0.9, 0.58), (0, 0, 0), 8),
    B((2.28, 0.98, 0.06), (0, 0, 0.56), 15),
    B((1.95, 0.68, 0.42), (0, 0, 0.62), 9),          # a clipped boxwood hedge
]))

# ---- bollard
KITS.append(kit('bollard', [lathe([(0.13, 0), (0.13, 0.82), (0.1, 0.9), (0.0, 0.93)], (0, 0, 0), 0, 10)]))

# ---- climbing frame: a 1.5 m deck under a pitched roof, a slide off one side and a ladder up the other
parts = []
for x in (-1.3, 1.3):
    for y in (-1.3, 1.3):
        parts.append(C(0.07, 3.0, (x, y, 0), 10, 8))
parts.append(B((2.8, 2.8, 0.1), (0, 0, 1.5), 11))
for y in (-1.38, 1.38):
    parts.append(B((2.7, 0.06, 0.06), (0, y, 2.3), 10))
    for x in (-0.9, -0.3, 0.3, 0.9):
        parts.append(B((0.04, 0.04, 0.8), (x, y, 1.6), 0))
roof = bk.cylinder(nm(), 2.2, 0.9, (0, 0, 3.0), segments=4, radius_top=0.0)
roof.rotation_euler = (0, 0, math.radians(45))
parts.append(T(roof, 11))
slide = B((0.75, 3.4, 0.06), (2.85, 0, 0.0), 10, ('X', 0))
slide.rotation_euler = (0, math.radians(26), 0)
slide.location = (1.4 + 1.5, 0, 0.75)
parts.append(slide)
for sy in (-0.42, 0.42):
    rail = B((3.4, 0.05, 0.25), (2.85, sy, 0.75), 10)
    rail.rotation_euler = (0, math.radians(26), 0)
    parts.append(rail)
for y in (-0.35, 0.35):
    parts.append(B((0.06, 0.06, 1.6), (-1.6, y, 0), 0))
for z in (0.3, 0.7, 1.1):
    parts.append(B((0.04, 0.76, 0.04), (-1.6, 0, z), 0))
KITS.append(kit('climber', parts))

# ---- swings: an A-frame 2.4 m high, two seats on chains
parts = []
for x in (-2.0, 2.0):
    for sy in (-1, 1):
        leg = B((0.08, 0.08, 2.6), (x, 0, 0), 0)
        leg.rotation_euler = (math.radians(17 * sy), 0, 0)
        leg.location = (x, -0.75 * sy, 0)
        parts.append(leg)
parts.append(C(0.06, 4.2, (0, 0, 2.38), 10, 8, axis='X'))
for x in (-0.9, 0.9):
    for dx in (-0.22, 0.22):
        parts.append(B((0.02, 0.02, 1.95), (x + dx, 0, 0.45), 0))
    parts.append(B((0.5, 0.2, 0.04), (x, 0, 0.43), 14))
KITS.append(kit('swings', parts))

# ---- spray shower: an arch of pipe over a painted splash pad
parts = [C(1.4, 0.02, (0, 0, 0), 11, 12)]
for i in range(6):
    a0, a1 = math.pi * i / 6, math.pi * (i + 1) / 6
    x0, z0, x1, z1 = -0.9 * math.cos(a0), 0.9 + 1.2 * math.sin(a0), -0.9 * math.cos(a1), 0.9 + 1.2 * math.sin(a1)
    L = math.hypot(x1 - x0, z1 - z0)
    seg = B((L + 0.03, 0.09, 0.09), ((x0 + x1) / 2, 0, (z0 + z1) / 2 - 0.045), 11)
    seg.rotation_euler = (0, -math.atan2(z1 - z0, x1 - x0), 0)
    parts.append(seg)
for x in (-0.9, 0.9):
    parts.append(C(0.05, 0.92, (x, 0, 0), 11, 8))
KITS.append(kit('spray', parts))

# ---- basketball hoop: post behind the baseline, backboard 1.8 x 1.05, rim at 3.05 m, facing -Y (the court)
KITS.append(kit('hoop', [
    C(0.08, 3.4, (0, 1.1, 0), 0, 8),
    B((0.1, 1.05, 0.1), (0, 0.55, 3.3), 0),
    B((1.8, 0.05, 1.05), (0, 0.02, 2.9), 3),
    B((0.6, 0.06, 0.45), (0, -0.01, 3.0), 10),
    lathe([(0.23, 3.04), (0.23, 3.06), (0.21, 3.06), (0.21, 3.04)], (0, -0.28, 0), 10, 12),
    lathe([(0.21, 2.66), (0.22, 2.7), (0.22, 3.04)], (0, -0.28, 0), 14, 8),
]))

# ---- tennis net: posts 12.8 m apart, 1.07 m at the posts, white band, centre strap
KITS.append(kit('net', [
    C(0.04, 1.07, (-6.4, 0, 0), 0, 6), C(0.04, 1.07, (6.4, 0, 0), 0, 6),
    B((12.8, 0.02, 0.85), (0, 0, 0.12), 14),
    B((12.8, 0.04, 0.08), (0, 0, 0.96), 3),
    B((0.05, 0.03, 0.9), (0, 0, 0.0), 3),
]))
# ---- volleyball net: 2.43 m
KITS.append(kit('vnet', [
    C(0.05, 2.55, (-5.0, 0, 0), 0, 6), C(0.05, 2.55, (5.0, 0, 0), 0, 6),
    B((10.0, 0.02, 0.9), (0, 0, 1.45), 14),
    B((10.0, 0.04, 0.07), (0, 0, 2.36), 3),
]))

# ---- one-wall handball wall: 6.1 m wide, 4.9 m high, the court in front of it (-Y)
KITS.append(kit('wall', [
    B((6.1, 0.3, 4.75), (0, 0.15, 0), 15),
    B((6.25, 0.4, 0.15), (0, 0.15, 4.75), 8),
    B((6.1, 0.31, 0.12), (0, 0.15, 0.0), 8),
]))

# ---- mooring bollard on a pier edge
KITS.append(kit('mooring', [lathe([(0.17, 0), (0.15, 0.32), (0.24, 0.36), (0.24, 0.44), (0.0, 0.47)], (0, 0, 0), 0, 10)]))

# ---- waterfront lamp: the riverside post with a lantern
KITS.append(kit('pierlamp', [
    lathe([(0.15, 0), (0.15, 0.4), (0.08, 0.5), (0.06, 4.2), (0.1, 4.28)], (0, 0, 0), 0, 8),
    lathe([(0.1, 4.28), (0.2, 4.4), (0.2, 4.85), (0.27, 4.92), (0.0, 5.1)], (0, 0, 0), 4, 6),
    C(0.03, 0.15, (0, 0, 5.08), 0, 6),
]))

# ---- car park light: 9 m pole, two heads on a cross arm
KITS.append(kit('pole', [
    C(0.13, 9.0, (0, 0, 0), 0, 8, top=0.08),
    C(0.25, 0.5, (0, 0, 0), 15, 8),
    B((2.6, 0.1, 0.1), (0, 0, 8.9), 0),
    B((0.7, 0.4, 0.14), (-1.3, 0, 8.8), 4), B((0.7, 0.4, 0.14), (1.3, 0, 8.8), 4),
]))

# ---- parking attendant's booth
KITS.append(kit('booth', [
    B((2.2, 1.8, 1.0), (0, 0, 0), 3),
    B((2.2, 1.8, 1.25), (0, 0, 1.0), 4),
    B((2.6, 2.2, 0.2), (0, 0, 2.25), 0),
    B((0.9, 0.04, 1.9), (0.4, -0.91, 0), 0),
]))

# ---- fountain: a granite basin of radius 1 (the game scales it to the real one) with a bowl and a jet
KITS.append(kit('fountain', [
    lathe([(1.0, 0), (1.0, 0.5), (0.9, 0.5), (0.9, 0.38), (0.0, 0.38)], (0, 0, 0), 8, 16),
    C(0.9, 0.01, (0, 0, 0.36), 13, 16),
    lathe([(0.12, 0.3), (0.1, 0.9), (0.32, 1.05), (0.0, 1.1)], (0, 0, 0), 8, 8),
    lathe([(0.05, 1.1), (0.0, 1.7)], (0, 0, 0), 13, 5),
]))

# ---- boulder: a glacial erratic, the schist outcrops of the uptown parks
bm = bmesh.new()
bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0)
for i, v in enumerate(bm.verts):
    k = 0.78 + 0.35 * abs(math.sin(i * 12.9898) * 43758.5453 % 1)
    v.co = Vector((v.co.x * 1.4 * k, v.co.y * 1.05 * k, max(-0.2, v.co.z) * 0.7 * k))
ob = bk.new_object(nm(), bm)
bk.flat_faces(ob)
KITS.append(kit('boulder', [T(ob, 8)]))

# ---- headstones: an upright slab, a cross and a little obelisk
KITS.append(kit('stone', [
    B((0.62, 0.16, 0.72), (0, 0, 0), 8),
    C(0.31, 0.16, (0, 0.08, 0.57), 8, 10, axis='Y'),
    B((0.8, 0.4, 0.08), (0, 0, 0), 15),
]))
KITS.append(kit('cross', [B((0.14, 0.14, 1.1), (0, 0, 0), 8), B((0.55, 0.15, 0.14), (0, 0, 0.72), 8), B((0.5, 0.4, 0.12), (0, 0, 0), 15)]))
KITS.append(kit('obelisk', [B((0.6, 0.6, 0.3), (0, 0, 0), 15), C(0.22, 1.5, (0, 0, 0.3), 8, 4, top=0.12), C(0.12, 0.15, (0, 0, 1.8), 8, 4, top=0.0)]))

# ---- rooftop cooling tower, 1 m on a side (the game stretches it to the real footprint): louvred box, fan
parts = [B((1.0, 1.0, 0.8), (0, 0, 0), 15)]
parts.append(B((1.03, 1.03, 0.08), (0, 0, 0.36), 8))
parts.append(C(0.36, 0.22, (0, 0, 0.8), 0, 6))
KITS.append(kit('cooling', parts))

# ---- a clipped shrub for the medians and planting beds
bm = bmesh.new()
bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.8)
for i, v in enumerate(bm.verts):
    k = 0.88 + 0.2 * abs(math.sin(i * 78.233) * 12543.21 % 1)
    v.co = Vector((v.co.x * k, v.co.y * k, (max(-0.1, v.co.z) + 0.1) * 0.75 * k))
ob = bk.new_object(nm(), bm)
bk.flat_faces(ob)
KITS.append(kit('shrub', [T(ob, 9)]))

# ---- drinking fountain: the cast-iron pedestal with a bowl
KITS.append(kit('drinker', [
    lathe([(0.2, 0), (0.2, 0.06), (0.12, 0.12), (0.1, 0.78), (0.2, 0.84), (0.24, 0.92), (0.0, 0.92)], (0, 0, 0), 6, 10),
]))

for o in bpy.data.objects:
    if o.type == 'MESH' and not o.name.startswith('kit_'):
        bpy.data.objects.remove(o)

bk.report(KITS)
print('tris', {o.name: bk.tri_count([o]) for o in KITS})
if PREVIEW:
    # one small render a kit, gathered on one sheet (render helpers from the blkit library)
    import blkit as pv

    pv.studio(KITS)
    shots = []
    for o in KITS:
        for p_ in KITS:
            p_.hide_render = p_ is not o
        pv.camera('three_quarter', [o], lens=50)
        path = '%s/%s.png' % (PREVIEW, o.name)
        pv.render(path, label=o.name[4:], size=320)
        shots.append(path)
    for p_ in KITS:
        p_.hide_render = False
    pv.sheet(shots, PREVIEW + '/sheet.png', cols=6)
bk.export_glb(OUT, KITS)
