"""The pedestrians src/world/crowd.js walks along the pavements: four builds (casual, long coat, dress, hoodie with a
backpack), each in a detailed version for near the camera (ped_<n>_hi) and a light one for the distance (ped_<n>_lo).

  blender -b -P tools/blender/people_kit.py -- assets/models/people.glb [preview_dir]

(Blender 4.2 or later, headless.)  The helpers are in kitlib.py beside this script.

The figures are 1.75 m tall, standing on the origin, facing Blender -Y (three.js +z).  They are not rigged: the game
swings the legs and arms in its vertex shader, about the hips and the shoulders, so every piece belongs to one part,
and the material name says which and what colour it takes: ped_<part>_<tone>.
  parts  0 body   1 left leg   2 right leg   3 left arm   4 right arm   (left is -x)
  tones  0 trousers   1 shirt or coat   2 skin   3 ground shadow   4 hair   5 shoes   6 bag   7 trim (a darker shirt)
The game picks each person's shirt, trousers, skin and hair from its palettes, so the colours here are only previews.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kitlib as bk  # noqa: E402

argv = bk.args()
OUT = argv[0] if argv else 'assets/models/people.glb'
PREVIEW = argv[1] if len(argv) > 1 else None

bk.reset()
PREVIEW_TONES = ['#2b3150', '#e8452c', '#e0b08a', '#1a1a1a', '#3b2618', '#22222a', '#6c8a3a', '#a33020']
MATS = {}


def mat(part, tone):
    key = (part, tone)
    if key not in MATS:
        MATS[key] = bk.material('ped_%d_%d' % key, PREVIEW_TONES[tone])
    return MATS[key]


_n = [0]


def obj(bm, part, tone, smooth=60):
    _n[0] += 1
    ob = bk.new_object('p%04d' % _n[0], bm)
    ob.data.materials.append(mat(part, tone))
    bk.smooth(ob, smooth)
    return ob


def ring_pt(a, rx, ry, p):
    c, s = math.cos(a), math.sin(a)
    e = 2.0 / p
    return rx * math.copysign(abs(c) ** e, c), ry * math.copysign(abs(s) ** e, s)


def loft(sections, n, part, tone, cap0=True, cap1=True, p=2.0, smooth=60):
    """Rings stacked along a path: each section is (x, y, z, rx, ry), an ellipse (or, with p > 2, a rounded box)
    lying flat at that height.  The ends are closed with a fan, or left open where another piece hides them."""
    bm = bmesh.new()
    rings = []
    for x, y, z, rx, ry in sections:
        rings.append([bm.verts.new((x + px, y + py, z)) for px, py in
                      (ring_pt(2 * math.pi * (i + 0.5) / n, rx, ry, p) for i in range(n))])
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    for cap, r, (x, y, z, _, _) in ((cap0, rings[0], sections[0]), (cap1, rings[-1], sections[-1])):
        if cap:
            c = bm.verts.new((x, y, z))
            for i in range(n):
                bm.faces.new((r[i], r[(i + 1) % n], c))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj(bm, part, tone, smooth)


def blob(centre, radii, part, tone, seg=8, rings=5, rot=0.0):
    """An ellipsoid (heads, hands, shoes, hair), `rot` degrees about x."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    bmesh.ops.scale(bm, vec=radii, verts=bm.verts)
    if rot:
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(rot), 3, 'X'), verts=bm.verts)
    bmesh.ops.translate(bm, vec=centre, verts=bm.verts)
    return obj(bm, part, tone, 180)


def disc(r, n, centre):
    bm = bmesh.new()
    c = bm.verts.new(centre)
    vs = [bm.verts.new((centre[0] + r * math.cos(2 * math.pi * i / n), centre[1] + r * math.sin(2 * math.pi * i / n), centre[2]))
          for i in range(n)]
    for i in range(n):
        bm.faces.new((c, vs[i], vs[(i + 1) % n]))
    return obj(bm, 0, 3, 180)


class Q:
    """Segment counts for a level of detail."""
    def __init__(self, hi):
        self.limb = 8 if hi else 4
        self.body = 10 if hi else 6
        self.head = (10, 6) if hi else (6, 4)
        self.hair = (10, 6) if hi else (6, 3)
        self.small = (6, 4) if hi else (4, 2)
        self.hi = hi


def legs(q, tone=0, r=1.0, shoe=5):
    """Trouser legs (or bare legs, tone 2) from the hip to the ankle, and a shoe on each."""
    out = []
    for part, side in ((1, -1), (2, 1)):
        x = side * 0.095
        secs = [(x, 0, 0.93, 0.085 * r, 0.085 * r), (x, 0.0, 0.74, 0.078 * r, 0.08 * r), (x, 0.0, 0.5, 0.058 * r, 0.062 * r),
                (x, 0.006, 0.3, 0.054 * r, 0.058 * r), (x, 0.0, 0.1, 0.045 * r, 0.048 * r)]
        if not q.hi:
            secs = [secs[0], secs[2], secs[4]]
        out.append(loft(secs, q.limb, part, tone, cap0=False))
        out.append(blob((x, -0.045, 0.045), (0.052, 0.125, 0.05), part, shoe, *q.small))
    return out


def arms(q, sleeve=1, short=False, cuff=None):
    """Arms hanging from the shoulder (the pivot at 1.42 m): a sleeve, a forearm and a mitten hand."""
    out = []
    for part, side in ((3, -1), (4, 1)):
        sh, el, wr = (side * 0.205, 0.0, 1.41), (side * 0.235, 0.012, 1.12), (side * 0.245, -0.004, 0.87)
        dome = [(sh[0], 0, 1.478, 0.026, 0.026), (sh[0], 0, 1.462, 0.056, 0.054)]  # the round of the shoulder
        if not q.hi:
            secs = [dome[1], (sh[0], 0, 1.42, 0.064, 0.062), (el[0], el[1], el[2], 0.05, 0.05), (wr[0], wr[1], wr[2], 0.04, 0.04)]
            out.append(loft(secs, q.limb, part, sleeve))
        elif short:
            out.append(loft(dome + [(sh[0], 0, 1.43, 0.07, 0.068), (side * 0.222, 0.006, 1.24, 0.062, 0.06)], q.limb, part, sleeve,
                            cap1=False))
            secs = [(side * 0.22, 0.006, 1.27, 0.046, 0.046), (el[0], el[1], el[2], 0.042, 0.042), (wr[0], wr[1], wr[2], 0.034, 0.034)]
            out.append(loft(secs, q.limb, part, 2, cap0=False, cap1=False))
        else:
            secs = dome + [(sh[0], 0, 1.43, 0.066, 0.064), (el[0], el[1], el[2], 0.054, 0.054), (wr[0], wr[1], wr[2] + 0.02, 0.047, 0.047)]
            out.append(loft(secs, q.limb, part, sleeve, cap1=not cuff))
            if cuff is not None:
                out.append(loft([(wr[0], wr[1], wr[2] + 0.05, 0.05, 0.05), (wr[0], wr[1], wr[2] - 0.0, 0.05, 0.05)], q.limb, part, cuff,
                                cap0=False))
        out.append(blob((wr[0], -0.006, 0.81), (0.032, 0.042, 0.062), part, 2, *q.small))
    return out


def torso(q, tone=1, slim=1.0, hips=0):
    """Hips (in the trousers) and the shirt from the waistband to the collar."""
    s = slim
    out = [] if not q.hi else [loft([(0, 0.004, 0.84, 0.165 * s, 0.112), (0, 0.004, 0.93, 0.165 * s, 0.112), (0, 0.004, 0.99, 0.157 * s, 0.104)],
                q.body, 0, hips, cap1=False)]
    secs = [(0, 0.004, 0.96 if q.hi else 0.86, 0.16 * s, 0.106), (0, 0.006, 1.1, 0.152 * s, 0.098), (0, 0.0, 1.27, 0.172 * s, 0.108),
            (0, 0.008, 1.39, 0.19 * s, 0.1), (0, 0.012, 1.45, 0.13 * s, 0.085), (0, 0.012, 1.48, 0.065, 0.058)]
    if not q.hi:
        secs = [secs[0], secs[2], secs[3], secs[5]]
    out.append(loft(secs, q.body, 0, tone, cap0=False))
    return out


def head(q, nose=True):
    out = [loft([(0, 0.012, 1.46, 0.048, 0.046), (0, 0.006, 1.57, 0.046, 0.044)], 6 if q.hi else 4, 0, 2, cap0=False, cap1=False),
           blob((0, 0.004, 1.648), (0.097, 0.108, 0.118), 0, 2, *q.head)]
    if nose and q.hi:
        out.append(blob((0, -0.104, 1.632), (0.018, 0.024, 0.026), 0, 2, 4, 3))
    return out


def hair_short(q):
    return [blob((0, 0.022, 1.674), (0.104, 0.112, 0.112), 0, 4, *q.hair)]


def hair_long(q):
    out = [blob((0, 0.03, 1.66), (0.108, 0.116, 0.13), 0, 4, *q.hair),
           loft([(0, 0.05, 1.64, 0.1, 0.075), (0, 0.06, 1.5, 0.095, 0.06), (0, 0.055, 1.4, 0.07, 0.04)], q.body, 0, 4, cap0=False)]
    if q.hi:
        out.append(blob((0, 0.11, 1.74), (0.052, 0.05, 0.05), 0, 4, *q.small))
    return out


def beanie(q, tone=0):
    out = [blob((0, 0.016, 1.705), (0.108, 0.118, 0.096), 0, tone, *q.hair)]
    if q.hi:
        out.append(loft([(0, 0.012, 1.64, 0.109, 0.119), (0, 0.012, 1.69, 0.111, 0.121)], q.body, 0, 7, cap0=False, cap1=False))
    return out


def cap_brim(q, tone=0):
    return [blob((0, 0.014, 1.7), (0.106, 0.115, 0.078), 0, tone, *q.hair),
            blob((0, -0.12, 1.695), (0.085, 0.07, 0.012), 0, tone, *q.small, rot=-6)]


def build(b, q):
    shadow = [disc(0.36, 10 if q.hi else 6, (0.04, -0.05, 0.012))]
    if b == 0:  # casual: a t-shirt with a darker collar, jeans, sneakers, short hair
        parts = legs(q) + torso(q) + arms(q, short=True) + head(q) + hair_short(q)
        if q.hi:
            parts.append(loft([(0, 0.012, 1.44, 0.075, 0.066), (0, 0.012, 1.47, 0.066, 0.06)], q.body, 0, 7, cap0=False, cap1=False))
    elif b == 1:  # long coat flaring to the knee, a turned-up collar, a beanie
        parts = legs(q, r=0.92) + torso(q, slim=1.04) + arms(q, cuff=7 if q.hi else None) + head(q) + beanie(q)
        coat = [(0, 0.004, 1.0, 0.172, 0.118), (0, 0.008, 0.8, 0.19, 0.135), (0, 0.012, 0.56, 0.212, 0.15)]
        parts.append(loft(coat, q.body, 0, 1, cap0=False, cap1=False, p=2.3))
        if q.hi:  # the turned-up collar and the belt
            parts.append(loft([(0, 0.012, 1.43, 0.095, 0.08), (0, 0.016, 1.53, 0.078, 0.07)], q.body, 0, 7, cap0=False, cap1=False))
            parts.append(loft([(0, 0.004, 1.02, 0.176, 0.121), (0, 0.004, 1.06, 0.174, 0.12)], q.body, 0, 7, cap0=False, cap1=False))
    elif b == 2:  # a dress with an a-line skirt, bare legs, a shoulder bag, long hair in a bun
        parts = legs(q, tone=2, r=0.8) + torso(q, slim=0.92, hips=1) + arms(q, short=True) + head(q) + hair_long(q)
        skirt = [(0, 0.004, 1.0, 0.15, 0.1), (0, 0.006, 0.82, 0.2, 0.15), (0, 0.01, 0.52, 0.27, 0.21)]
        parts.append(loft(skirt, q.body, 0, 0, cap0=False, cap1=False))
        parts.append(loft([(0.2, 0.02, 1.04, 0.035, 0.08), (0.2, 0.02, 0.86, 0.04, 0.1)], 6 if q.hi else 4, 0, 6, p=4))  # the bag
        if q.hi:  # its strap, over the far shoulder
            parts.append(loft([(-0.12, 0.0, 1.43, 0.03, 0.105), (0.05, 0.0, 1.22, 0.026, 0.112), (0.19, 0.02, 1.05, 0.02, 0.09)], 4, 0, 6,
                              cap0=False, cap1=False))
    else:  # hoodie with the hood down, a kangaroo pocket, a backpack and a cap
        parts = legs(q) + torso(q, slim=1.05) + arms(q, cuff=7 if q.hi else None) + head(q) + cap_brim(q)
        if q.hi:
            parts.append(blob((0, 0.085, 1.47), (0.13, 0.075, 0.075), 0, 1, *q.small))  # the hood, bunched at the nape
        parts.append(loft([(0, 0.16, 0.98, 0.15, 0.075), (0, 0.17, 1.2, 0.16, 0.085), (0, 0.16, 1.38, 0.14, 0.07)], q.body, 0, 6, p=3.2))
        if q.hi:
            parts.append(blob((0, -0.1, 1.04), (0.105, 0.022, 0.055), 0, 7, 6, 3))  # pocket
            for side in (-1, 1):  # straps over the shoulders
                parts.append(loft([(side * 0.1, 0.13, 1.42, 0.026, 0.03), (side * 0.11, 0.0, 1.47, 0.026, 0.03),
                                   (side * 0.11, -0.105, 1.34, 0.026, 0.025), (side * 0.12, -0.1, 1.16, 0.026, 0.025)], 4, 0, 6,
                                  cap0=False, cap1=False, p=4))
    ob = bk.join(parts + shadow, 'ped_%d_%s' % (b, 'hi' if q.hi else 'lo'))
    return ob


KITS = []
for lod in (True, False):
    for b in range(4):
        KITS.append(build(b, Q(lod)))
for i, o in enumerate(KITS):  # spread out for the preview; the export takes each from its own origin
    o.location = ((i % 4) * 0.9, (i // 4) * 1.2, 0)
bk.report(KITS)
if PREVIEW:
    import blkit as pv

    pv.studio(KITS)
    shots = []
    for view in ('front', 'three_quarter', 'back'):
        pv.camera(view, KITS[:4], lens=60)
        path = '%s/hi_%s.png' % (PREVIEW, view)
        pv.render(path, label='hi ' + view, size=520)
        shots.append(path)
    pv.camera('three_quarter', KITS[4:], lens=60)
    path = '%s/lo.png' % PREVIEW
    pv.render(path, label='lo', size=520)
    shots.append(path)
    pv.sheet(shots, PREVIEW + '/sheet.png', cols=2)
for o in KITS:
    o.location = (0, 0, 0)
bk.export_glb(OUT, KITS)
