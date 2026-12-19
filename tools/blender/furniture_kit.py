"""The furniture of New York's pavements and parking lanes: litter baskets, pay stations, bus stop signs, mail boxes,
bike racks, benches, café sets, Wi-Fi kiosks, newsstands, bus shelters, bike-share docks, roadway dining sheds and
sidewalk sheds, each modelled to its real size in a detailed version for near the camera (<kind>_hi) and a light
one, with the same footprint, silhouette and tones, for the view from 60 to 400 m up (<kind>_lo).

  blender -b -P tools/blender/furniture_kit.py -- assets/models/furniture.glb [preview_dir]

(Blender 4.2 or later, headless.)  The helpers are in kitlib.py beside this script.  A preview sheet (the second
path) needs the `blkit` render helpers on Blender's path as well; the GLB does not.  Every kind has a triangle budget
for each level (BUDGET below): the build prints a table of them and stops with an error, before writing the GLB,
if a kit is over.

Each object is one mesh at the world origin, its origin the centre of its footprint on the pavement (z = 0).
Blender -Y points to the kerb and the roadway (three.js +z), +Y to the buildings, and x runs along the kerb.
Materials are named tone_<n> and the game inks each tone:
  0 iron, tyres   3 paper white   6 planting (railing green)   11 steel   12 glass   13 lit ad or screen
  14 litter-basket green   15 painted plywood green   16 wood   17 canvas   18 bike frame   21 post-box blue
  22 barrier orange and white   23 sign plate   24 string lights and small lamps
Sizes are the real ones, in metres.  Everything is generic: no lettering, logos or livery of any real company or
agency.
"""
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kitlib as bk  # noqa: E402

argv = bk.args()
OUT = argv[0] if argv else 'assets/models/furniture.glb'
PREVIEW = argv[1] if len(argv) > 1 else None

bk.reset()
TONES = {0: '#2c3038', 3: '#f1ede2', 4: '#ffe7a8', 6: '#2f5a46', 11: '#b9bec4', 12: '#bfe3e8', 13: '#f08a5d',
         14: '#3d6b4f', 15: '#4a6e52', 16: '#9a6a42', 17: '#d8583c', 18: '#5f8fa8', 21: '#2d4f8a', 22: '#e07a2e',
         23: '#e9eef0', 24: '#ffd27a'}
MATS = {t: bk.material('tone_%d' % t, c) for t, c in TONES.items()}
BUDGET = {'basket': (260, 28), 'meter': (200, 24), 'bussign': (150, 18), 'postbox': (220, 22), 'rack': (170, 18),
          'bench': (300, 26), 'cafe': (420, 40), 'kiosk': (180, 20), 'newsstand': (900, 64), 'shelter': (820, 64),
          'dock': (1500, 120), 'diningshed': (950, 64), 'shed': (320, 26)}  # triangles, detailed / light
_n = [0]


def nm():
    _n[0] += 1
    return 'part%04d' % _n[0]


# ---- geometry: every part is built as a closed solid, turned outward as a whole by the sign of its volume, and
# only then are the faces nobody can see (on the ground, against a wall, buried in another part) left out


class Pt:
    """A ring closed to a single point: the tip of a cone or a dome."""

    def __init__(self, p):
        self.p = Vector(p)


def part(verts, faces, tones):
    """A part object from raw geometry: faces are vertex-index tuples, one tone per face."""
    slots = sorted(set(tones))
    bm = bmesh.new()
    vs = [bm.verts.new(v) for v in verts]
    for f, t in zip(faces, tones):
        bm.faces.new([vs[i] for i in f]).material_index = slots.index(t)
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context='VERTS')
    ob = bk.new_object(nm(), bm)
    for t in slots:
        ob.data.materials.append(MATS[t])
    return ob


def solid(verts, faces, tones, xf=None):
    """A closed solid, its faces turned outward together; faces whose tone is None are then dropped."""
    V = [xf @ Vector(v) if xf is not None else Vector(v) for v in verts]
    vol = 0.0
    for f in faces:
        for i in range(1, len(f) - 1):
            vol += V[f[0]].dot(V[f[i]].cross(V[f[i + 1]]))
    if vol < 0:
        faces = [tuple(reversed(f)) for f in faces]
    keep = [k for k, t in enumerate(tones) if t is not None]
    return part(V, [faces[k] for k in keep], [tones[k] for k in keep])


def loft(rings, tone, side=None, cap0='same', cap1='same', closed=False, xf=None):
    """A solid through rings of points (each the same count, turning the same way; a Pt closes to a point).
    side(band, i) gives a face's tone (None drops it); cap0 and cap1 are the end tones (None leaves an end open);
    closed joins the last ring back to the first."""
    verts, idx = [], []
    for r in rings:
        if isinstance(r, Pt):
            verts.append(r.p)
            idx.append(len(verts) - 1)
        else:
            idx.append(list(range(len(verts), len(verts) + len(r))))
            verts.extend(Vector(p) for p in r)
    n = next(len(i) for i in idx if isinstance(i, list))
    faces, tones = [], []
    for b in range(len(rings) if closed else len(rings) - 1):
        A, Bq = idx[b], idx[(b + 1) % len(rings)]
        for i in range(n):
            j = (i + 1) % n
            if isinstance(A, int):
                faces.append((A, Bq[j], Bq[i]))
            elif isinstance(Bq, int):
                faces.append((A[i], A[j], Bq))
            else:
                faces.append((A[i], A[j], Bq[j], Bq[i]))
            tones.append(side(b, i) if side else tone)
    if not closed:
        for r, first, t in ((idx[0], True, cap0), (idx[-1], False, cap1)):
            if isinstance(r, list):
                faces.append(tuple(reversed(r)) if first else tuple(r))
                tones.append(tone if t == 'same' else t)
    return solid(verts, faces, tones, xf)


AXES = {'Z': lambda u, v, w: (u, v, w), 'X': lambda u, v, w: (w, u, v), 'Y': lambda u, v, w: (u, w, v)}


def prism(outline, a0, a1, tone, axis='Z', sides=None, cap0='same', cap1='same', w0=None, w1=None, xf=None):
    """Extrude a 2-D outline from a0 to a1 along `axis` (outline in x, y for 'Z'; y, z for 'X'; x, z for 'Y').
    sides maps a side index (outline[i] to outline[i + 1]) to its tone or None; w0 and w1, functions of the
    outline point, slope an end."""
    m = AXES[axis]
    r0 = [m(u, v, w0(u, v) if w0 else a0) for u, v in outline]
    r1 = [m(u, v, w1(u, v) if w1 else a1) for u, v in outline]
    sides = sides or {}
    return loft([r0, r1], tone, side=lambda b, i: sides.get(i, tone), cap0=cap0, cap1=cap1, xf=xf)


def B(size, at, tone, ft=None, drop='', rot=(0, 0, 0)):
    """A box of size (x, y, z) on its base centre `at`, turned by rot (degrees, about the base centre).  ft gives
    faces ('-x' '+x' '-y' '+y' '-z' '+z') other tones; drop names the faces left out."""
    sx, sy, sz = size
    ft = dict(ft or {})
    for k in drop.split():
        ft[k] = None
    get = lambda k: ft.get(k, tone)  # noqa: E731
    xf = Matrix.Translation(at) @ Euler([math.radians(a) for a in rot]).to_matrix().to_4x4()
    out = [(-sx / 2, -sy / 2), (sx / 2, -sy / 2), (sx / 2, sy / 2), (-sx / 2, sy / 2)]
    return prism(out, 0, sz, tone, sides={0: get('-y'), 1: get('+x'), 2: get('+y'), 3: get('-x')},
                 cap0=get('-z'), cap1=get('+z'), xf=xf)


def rrect(w, d, r, seg):
    """A w x d rectangle with rounded (seg steps) or chamfered (seg 1) corners, counter-clockwise.  Its sides
    seg, 2 seg + 1, 3 seg + 2 and 4 seg + 3 are the +x, +y, -x and -y faces."""
    pts = []
    for cx, cy, a0 in ((w / 2 - r, -d / 2 + r, 270), (w / 2 - r, d / 2 - r, 0), (-w / 2 + r, d / 2 - r, 90),
                       (-w / 2 + r, -d / 2 + r, 180)):
        for k in range(seg + 1):
            a = math.radians(a0 + 90 * k / seg)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def tri(r, phase=math.pi / 2):
    """A triangle round the origin: the cross-section of the light versions' posts."""
    return [(r * math.cos(phase + 2 * math.pi * k / 3), r * math.sin(phase + 2 * math.pi * k / 3)) for k in range(3)]


def lathe(profile, tones, seg=12, at=(0, 0, 0), cap0=None, cap1=None, closed=False, phase=0.0, sx=1.0, sy=1.0):
    """Turn a (radius, height) profile about z.  tones: one, or one per profile segment (None drops that band);
    cap0, cap1 close the first and last ring.  A radius of 0 closes to a point; closed makes the profile a loop.
    sx, sy stretch it (a hexagon stretched to a circle's footprint)."""
    rings = []
    for r, z in profile:
        if r < 1e-9:
            rings.append(Pt((at[0], at[1], at[2] + z)))
        else:
            rings.append([(at[0] + sx * r * math.cos(phase + 2 * math.pi * i / seg),
                           at[1] + sy * r * math.sin(phase + 2 * math.pi * i / seg), at[2] + z) for i in range(seg)])
    if isinstance(tones, (list, tuple)):
        return loft(rings, 0, side=lambda b, i: tones[b], cap0=cap0, cap1=cap1, closed=closed)
    return loft(rings, tones, cap0=cap0, cap1=cap1, closed=closed)


def tube(path, r, tone, sides=6, caps=(None, None), up=(0, 0, 1), phase=0.0):
    """A tube swept along a polyline, mitred at the bends; r is one radius or one per point.  The ends are open
    unless caps gives them a tone (an open end is buried in another part, or on the ground)."""
    P = [Vector(p) for p in path]
    R = list(r) if isinstance(r, (list, tuple)) else [r] * len(P)
    D = [(P[k + 1] - P[k]).normalized() for k in range(len(P) - 1)]
    u = Vector(up)
    if abs(u.dot(D[0])) > 0.95:
        u = Vector((1, 0, 0)) if abs(D[0].x) < 0.9 else Vector((0, 1, 0))
    Ns = [(u - D[0] * u.dot(D[0])).normalized()]
    for k in range(1, len(D)):  # carry the frame round each bend without twisting it
        Ns.append(D[k - 1].rotation_difference(D[k]) @ Ns[-1])
    rings = []
    for k, p in enumerate(P):
        s = max(k - 1, 0)
        din, nn = D[s], Ns[s]
        m = (D[k - 1] + D[k]).normalized() if 0 < k < len(D) else din
        bn = din.cross(nn)
        ring = []
        for i in range(sides):
            a = phase + 2 * math.pi * i / sides
            o = (nn * math.cos(a) + bn * math.sin(a)) * R[k]
            ring.append(p + o - din * (o.dot(m) / din.dot(m)))
        rings.append(ring)
    return loft(rings, tone, cap0=caps[0], cap1=caps[1])


def torus(c, R, r, tone, seg=10, sides=3, axis='X'):
    """A tyre: a ring of radius R round the axis through c, its tube of `sides` sides with a flat tread outside."""
    c = Vector(c)
    ax = Vector({'X': (1, 0, 0), 'Y': (0, 1, 0), 'Z': (0, 0, 1)}[axis])
    e1 = Vector((0, 1, 0)) if axis == 'X' else Vector((1, 0, 0))
    e2 = ax.cross(e1)
    ph = math.pi / sides
    rings = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        e = e1 * math.cos(a) + e2 * math.sin(a)
        rings.append([c + e * (R + r * math.cos(ph + 2 * math.pi * j / sides)) + ax * (r * math.sin(ph + 2 * math.pi * j / sides))
                      for j in range(sides)])
    return loft(rings, tone, closed=True)


def blob(c, radii, tone, seg=8, rings=4):
    """An ellipsoid (seg 4, rings 2 is an octahedron: a string-light bulb)."""
    prof = [(math.sin(math.pi * k / rings), -math.cos(math.pi * k / rings) * radii[2]) for k in range(rings + 1)]
    return lathe(prof, tone, seg=seg, at=c, sx=radii[0], sy=radii[1])


def quads(items):
    """Single-sided panels as one part, each [(points), tone, outward direction]: the open shells (a frame round an
    opening, a recess) and the panels laid just proud of a face, which can never be seen from behind."""
    verts, faces, tones = [], [], []
    for pts, t, want in items:
        V = [Vector(p) for p in pts]
        if (V[1] - V[0]).cross(V[2] - V[0]).dot(Vector(want)) < 0:
            V.reverse()
        faces.append(tuple(range(len(verts), len(verts) + len(V))))
        verts.extend(V)
        tones.append(t)
    return part(verts, faces, tones)


def rect3(c, du, dv, face):
    """The corners of a du x dv rectangle centred on c across `face` ('+x'/'-x': y by z, '+y'/'-y': x by z,
    '+z': x by y), and its outward direction."""
    ax = 'xyz'.index(face[1])
    u, v = [a for a in range(3) if a != ax]
    pts = []
    for su, sv in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        p = Vector(c)
        p[u] += su * du / 2
        p[v] += sv * dv / 2
        pts.append(p)
    want = Vector((0, 0, 0))
    want[ax] = 1 if face[0] == '+' else -1
    return pts, want


def card(c, du, dv, face, tone):
    """A panel laid just proud of a face: a screen, an ad, a light, a map."""
    pts, want = rect3(c, du, dv, face)
    return quads([(pts, tone, want)])


def kit(name, parts, smooth=40, flat=()):
    """Join the parts into one mesh, check it, and shade it: smooth curves, crisp edges, big faces kept flat.
    flat lists tones drawn faceted (the umbrella's panels)."""
    ob = bk.join(parts, name) if len(parts) > 1 else parts[0]
    ob.name = ob.data.name = name
    bk.apply_transforms(ob, location=True)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bad = sum(1 for f in bm.faces if f.calc_area() < 1e-9)
    bm.free()
    if bad:
        raise RuntimeError('%s has %d zero-area faces' % (name, bad))
    bk.smooth(ob, smooth)
    if flat:
        tone = [int(m.name.split('_')[1]) for m in ob.data.materials]
        for p in ob.data.polygons:
            if tone[p.material_index] in flat:
                p.use_smooth = False
    bk.flat_faces(ob)
    return ob


# ---- the kinds: each function builds one level of one kind and returns the joined object


def basket(hi):
    """The city litter basket: a tapered wire-mesh basket on a ring foot (the mesh as raised ribs and three hoops),
    a rolled rim and the dark opening, 0.48 m across at the foot, 0.62 at the top, 0.86 tall."""
    if not hi:
        return kit('basket_lo', [lathe([(0.24, 0.0), (0.30, 0.79), (0.318, 0.86)], [14, 0], seg=6, cap1=0,
                                       sy=1 / math.cos(math.pi / 6))])
    rb = lambda z: 0.24 + (z - 0.07) * (0.30 - 0.24) / (0.80 - 0.07)  # noqa: E731  the mesh's radius at z
    parts = [lathe([(0.248, 0.0), (0.24, 0.07), (0.30, 0.80), (0.318, 0.80), (0.32, 0.858), (0.28, 0.838)],
                   [0, 14, 0, 0, 0], seg=12, cap1=0)]
    for z in (0.26, 0.46, 0.66):  # three hoops: a lip standing out of the mesh
        z0, z1 = z - 0.015, z + 0.015
        parts.append(lathe([(rb(z0) + 0.014, z0), (rb(z1) - 0.003, z1), (rb(z0) - 0.003, z0)], [14, None, None],
                           seg=12, closed=True))
    co = math.cos(math.pi / 12)
    for k in range(12):  # a rib down the middle of each face of the mesh, its ends under the foot and the rim
        a = math.pi / 6 * (k + 0.5)
        e, t = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))

        def ring(z):
            q = e * (rb(z) * co - 0.003) + Vector((0, 0, z))
            return [q - t * 0.011, q + t * 0.011, e * (rb(z) * co + 0.01) + Vector((0, 0, z))]
        parts.append(loft([ring(0.07), ring(0.805)], 14, side=lambda b, i: None if i == 0 else 14, cap0=None, cap1=None))
    return kit('basket_hi', parts)


def meter(hi):
    """The parking pay station: a 0.12 m post 1 m tall carrying a 0.36 x 0.26 x 0.62 m housing with a sloped hood
    and a tilted solar panel; screen, card slot and keypad on the pavement (+Y) side."""
    s = 0.07 / 0.26
    zt = lambda u, v: 1.62 - s * (v + 0.13)  # noqa: E731  the hood's top, falling toward the screen side
    if not hi:
        return kit('meter_lo', [
            prism([(-0.05, -0.05), (0.05, -0.05), (0.05, 0.05), (-0.05, 0.05)], 0, 1.02, 0, cap0=None, cap1=None),
            prism([(-0.18, -0.13), (0.18, -0.13), (0.18, 0.13), (-0.18, 0.13)], 1.0, 0, 11, cap0=None, w1=zt),
            card((0, 0.134, 1.4), 0.2, 0.14, '+y', 3),
            quads([([(-0.13, -0.11, zt(0, -0.11) + 0.012), (0.13, -0.11, zt(0, -0.11) + 0.012),
                     (0.13, 0.05, zt(0, 0.05) + 0.012), (-0.13, 0.05, zt(0, 0.05) + 0.012)], 0, (0, 0, 1))])])
    parts = [lathe([(0.085, 0.0), (0.085, 0.03), (0.06, 0.06), (0.06, 1.05)], 0, seg=10),
             prism(rrect(0.34, 0.22, 0.03, 1), 1.0, 0, 11, cap1=None, w1=lambda u, v: zt(u, v) - 0.03),
             prism([(-0.18, -0.13), (0.18, -0.13), (0.18, 0.13), (-0.18, 0.13)], 0, 0, 11,
                   w0=lambda u, v: zt(u, v) - 0.035, w1=zt)]
    zc = zt(0, -0.03)
    parts += [B((0.05, 0.05, 0.07), (0, -0.03, zc - 0.02), 0, drop='-z +z'),  # the panel's stand
              B((0.26, 0.17, 0.016), (0, -0.03, zc + 0.04), 0, rot=(25, 0, 0)),  # the solar panel
              B((0.24, 0.006, 0.16), (0, 0.113, 1.32), 0, drop='-y'),  # the screen's bezel
              B((0.2, 0.012, 0.12), (0, 0.116, 1.34), 3, drop='-y'),  # the screen
              B((0.09, 0.02, 0.025), (0, 0.115, 1.25), 0, drop='-y'),  # the card slot
              B((0.16, 0.03, 0.11), (0, 0.112, 1.08), 0, rot=(20, 0, 0), drop='-y')]  # the keypad, tilted up
    return kit('meter_hi', parts)


def bussign(hi):
    """The bus stop sign: a 3 m pole of 6 cm with a 0.46 x 0.62 m plate at the top, its faces along the street
    (+-X), and a timetable box on the pole at 1.2 to 1.7 m facing the pavement (+Y)."""
    if not hi:
        return kit('bussign_lo', [prism(tri(0.035), 0, 2.4, 0, cap0=None, cap1=None),
                                  B((0.07, 0.46, 0.62), (0, 0, 2.38), 0, ft={'+x': 23, '-x': 23}, drop='-z')])
    parts = [lathe([(0.05, 0.0), (0.05, 0.04), (0.03, 0.08), (0.03, 2.99)], 0, seg=10),
             B((0.06, 0.46, 0.62), (0, 0, 2.38), 0)]  # the plate's frame
    for f, x in (('+x', 0.034), ('-x', -0.034)):  # the sign faces: a plate and a white strip below it
        parts += [card((x, 0, 2.79), 0.42, 0.38, f, 23), card((x, 0, 2.495), 0.42, 0.17, f, 3)]
    parts += [B((0.26, 0.1, 0.48), (0, 0.08, 1.21), 0, ft={'+y': 3}),  # the timetable box, its face white
              B((0.29, 0.125, 0.02), (0, 0.0825, 1.69), 0)]  # its little hood
    return kit('bussign_hi', parts)


def postbox(hi):
    """The mail collection box: 0.53 x 0.51 m and 1.25 m tall on four short legs, its top rounded front to back,
    the pull-down chute on the curve of the pavement (+Y) side and the collection door below it."""
    if not hi:
        return kit('postbox_lo', [
            prism([(-0.255, 0.12), (0.255, 0.12), (0.255, 1.07), (0.0, 1.25), (-0.255, 1.07)], -0.265, 0.265, 21,
                  axis='X', sides={0: None}),
            B((0.45, 0.43, 0.12), (0, 0, 0), 0, drop='-z +z')])
    R = (0.26 ** 2 + 0.21 ** 2) / (2 * 0.21)  # the lid's arc, from the shoulders at 1.04 m to the crown at 1.25
    zc = 1.25 - R
    th0 = math.asin(0.26 / R)
    arc = [(R * math.sin(th0 - 2 * th0 * k / 12), zc + R * math.cos(th0 - 2 * th0 * k / 12)) for k in range(13)]
    parts = [B((0.53, 0.51, 0.92), (0, 0, 0.12), 21, drop='-z +z'),
             prism([(-0.26, 1.02), (0.26, 1.02)] + arc, -0.27, 0.27, 21, axis='X'),
             B((0.535, 0.515, 0.05), (0, 0, 0.12), 0, drop='+z')]  # a dark band at the foot
    parts += [B((0.05, 0.05, 0.12), (x, y, 0), 0, drop='-z +z') for x in (-0.22, 0.22) for y in (-0.2, 0.2)]
    # the chute door on the curve between 22 and 58 degrees, and its handle bar along the lower edge
    n = Vector((0, math.sin(math.radians(40)), math.cos(math.radians(40))))
    d = Vector((0, -math.cos(math.radians(40)), math.sin(math.radians(40))))
    p2 = Vector((0, R * math.sin(math.radians(58)), zc + R * math.cos(math.radians(58))))
    chord = 2 * R * math.sin(math.radians(18))
    parts += [B((0.36, 0.02, chord), p2 + n * 0.012, 21, rot=(50, 0, 0)),
              B((0.27, 0.035, 0.03), p2 + d * 0.02 + n * 0.0395, 0, rot=(50, 0, 0)),
              B((0.4, 0.008, 0.5), (0, 0.259, 0.3), 21, drop='-y'),  # the collection door
              B((0.05, 0.01, 0.05), (0, 0.268, 0.66), 0, drop='-y')]  # its lock
    return kit('postbox_hi', parts)


def rack(hi):
    """The bike rack: two inverted-U hoops of 5 cm tube, 0.9 m tall and 0.6 m wide, 0.9 m apart along the kerb,
    each standing across it (a bike parks beside a hoop, along Y), on small flared feet."""
    parts = []
    for x in (-0.45, 0.45):
        if hi:
            arch = [(x, 0.275 * math.cos(a), 0.6 + 0.275 * math.sin(a)) for a in (0.75 * math.pi, 0.5 * math.pi, 0.25 * math.pi)]
            path = [(x, -0.275, 0.0), (x, -0.275, 0.035), (x, -0.275, 0.6)] + arch + [(x, 0.275, 0.6), (x, 0.275, 0.035), (x, 0.275, 0.0)]
            parts.append(tube(path, [0.04] + [0.025] * 7 + [0.04], 11, sides=5, up=(0, 1, 0)))
        else:  # a thin wedge with the hoop's footprint and outline
            v = [(x - 0.025, -0.3, 0), (x + 0.025, -0.3, 0), (x + 0.025, 0.3, 0), (x - 0.025, 0.3, 0),
                 (x, -0.2, 0.9), (x, 0.2, 0.9)]
            parts.append(solid(v, [(1, 2, 5, 4), (3, 0, 4, 5), (0, 1, 4), (2, 3, 5), (0, 3, 2, 1)], [11, 11, 11, 11, None]))
    return kit('rack_%s' % ('hi' if hi else 'lo'), parts, smooth=60)


def bench(hi):
    """The city bench: 1.8 m along the kerb, a slatted seat 0.45 m up and 0.45 deep, the backrest to 0.85 m on the
    road (-Y) side so the sitter faces the buildings, three cast legs and an armrest at each end."""
    if not hi:
        L = [(0.245, 0.38), (0.245, 0.45), (-0.165, 0.45), (-0.27, 0.86), (-0.315, 0.86), (-0.215, 0.38)]
        return kit('bench_lo', [prism(L, -0.9, 0.9, 11, axis='X', sides={5: None}, cap0=0, cap1=0),
                                B((1.7, 0.42, 0.38), (0, -0.02, 0), 0, drop='-z +z')])
    leg = [(0.21, 0.0), (0.165, 0.36), (0.245, 0.385), (0.245, 0.415), (-0.17, 0.415), (-0.27, 0.86), (-0.315, 0.86),
           (-0.22, 0.38), (-0.255, 0.0), (-0.175, 0.0), (-0.13, 0.29), (0.085, 0.29), (0.125, 0.0)]
    parts = [prism(leg, x - 0.025, x + 0.025, 0, axis='X', sides={8: None, 12: None}) for x in (-0.85, 0.0, 0.85)]
    parts += [B((1.8, 0.09, 0.035), (0, y, 0.415), 11) for y in (0.195, 0.085, -0.025, -0.135)]  # the seat slats
    d = Vector((0, -0.1, 0.445)).normalized()  # up the backrest
    n = Vector((0, d.z, -d.y))  # out of its face, toward the sitter
    tilt = math.degrees(math.asin(-d.y))
    for s in (0.17, 0.29, 0.41):
        parts.append(B((1.8, 0.035, 0.09), Vector((0, -0.17, 0.415)) + d * (s - 0.045) + n * 0.0175, 11, rot=(tilt, 0, 0)))
    for x in (-0.85, 0.85):  # the armrests, on a post from the seat bracket
        parts += [B((0.06, 0.44, 0.035), (x, -0.005, 0.635), 0), B((0.04, 0.04, 0.23), (x, 0.185, 0.41), 0, drop='-z +z')]
    return kit('bench_hi', parts)


def cafe(hi):
    """A sidewalk café set: a 0.6 m round table 0.75 m high on a pedestal, two chairs facing each other along the
    kerb, and an open market umbrella through the table: eight panels, 2.2 m across, its apex at 2.4 m."""
    if not hi:
        return kit('cafe_lo', [
            lathe([(0, 2.4), (1.1, 1.97)], 17, seg=8),
            prism(tri(0.025), 0.75, 2.25, 3, cap0=None, cap1=None),
            B((0.56, 0.56, 0.75), (0, 0, 0), 0, ft={'+z': 16}, drop='-z'),
            prism([(0.37, 0.0), (0.75, 0.0), (0.75, 0.86)], -0.2, 0.2, 0, axis='Y', sides={0: None}),
            prism([(-0.37, 0.0), (-0.75, 0.86), (-0.75, 0.0)], -0.2, 0.2, 0, axis='Y', sides={2: None})], flat=(17,))
    parts = [lathe([(0.3, 0.72), (0.3, 0.75)], 16, seg=12, cap0=16, cap1=16),  # the table top
             lathe([(0.035, 0.03), (0.035, 0.72)], 0, seg=6),  # its pedestal
             B((0.5, 0.06, 0.03), (0, 0, 0), 0, drop='-z'), B((0.06, 0.5, 0.03), (0, 0, 0), 0, drop='-z'),
             lathe([(0.02, 0.75), (0.02, 2.36)], 3, seg=6),  # the umbrella pole
             lathe([(0.035, 1.8), (0.035, 1.92)], 3, seg=6, cap0=3, cap1=3),  # its runner
             lathe([(0, 2.4), (1.1, 2.03), (1.1, 1.93), (0, 2.33)], 17, seg=8),  # the canopy, with a short valance
             lathe([(0.03, 2.385), (0.03, 2.43), (0, 2.47)], 3, seg=6)]  # the finial
    for k in range(8):  # ribs under the seams, and the stretchers from the runner
        e = Vector((math.cos(k * math.pi / 4), math.sin(k * math.pi / 4), 0))
        parts += [tube([e * 0.05 + Vector((0, 0, 2.29)), e * 1.0 + Vector((0, 0, 1.945))], 0.011, 3, sides=3),
                  tube([e * 0.03 + Vector((0, 0, 1.9)), e * 0.55 + Vector((0, 0, 2.1))], 0.008, 3, sides=3)]
    for s in (-1, 1):  # two bistro chairs facing the table
        parts += [B((0.4, 0.4, 0.03), (s * 0.56, 0, 0.44), 0), B((0.025, 0.36, 0.16), (s * 0.73, 0, 0.66), 0)]
        for y in (-0.17, 0.17):
            parts += [B((0.025, 0.025, 0.44), (s * 0.39, y, 0), 0, drop='-z +z'),
                      B((0.025, 0.025, 0.86), (s * 0.73, y, 0), 0, drop='-z')]
    return kit('cafe_hi', parts, flat=(17,))


def kiosk(hi):
    """The public Wi-Fi kiosk: a slim monolith 0.30 m (X) by 0.86 m (Y) and 2.9 m high, its rounded vertical edges,
    a big screen inset on each broad (+-X) face from 0.9 to 2.7 m, a tablet at 1.1 m on the kerb (-Y) end, a cap."""
    if not hi:
        return kit('kiosk_lo', [B((0.3, 0.86, 2.9), (0, 0, 0), 11, drop='-z'),
                                card((0.154, 0, 1.8), 0.7, 1.8, '+x', 13), card((-0.154, 0, 1.8), 0.7, 1.8, '-x', 13),
                                card((0, -0.434, 1.11), 0.17, 0.24, '-y', 0)])
    W, D, rc = 0.29, 0.85, 0.045
    o = rrect(W, D, rc, 3)  # sides 3 and 11 are the broad faces
    parts = [prism(o, 0, 2.8, 11, sides={3: None, 11: None}, cap0=None, cap1=None),
             prism(rrect(W + 0.01, D + 0.01, rc + 0.005, 3), 2.8, 2.9, 0, cap0=11, cap1=11)]  # the cap, a dark rim
    yo, yi, x1, x0 = D / 2 - rc, 0.35, W / 2, W / 2 - 0.02
    for s in (1, -1):  # each broad face: a frame round the screen, the recess, the screen
        X, w = s * x1, Vector((s, 0, 0))
        f = [((X, -yo, 0), (X, yo, 0), (X, yi, 0.9), (X, -yi, 0.9)), ((X, yo, 0), (X, yo, 2.8), (X, yi, 2.7), (X, yi, 0.9)),
             ((X, yo, 2.8), (X, -yo, 2.8), (X, -yi, 2.7), (X, yi, 2.7)), ((X, -yo, 2.8), (X, -yo, 0), (X, -yi, 0.9), (X, -yi, 2.7))]
        items = [(p, 11, w) for p in f]
        Xi = s * x0
        items += [(((X, -yi, 0.9), (X, yi, 0.9), (Xi, yi, 0.9), (Xi, -yi, 0.9)), 0, (0, 0, 1)),
                  (((X, -yi, 2.7), (X, yi, 2.7), (Xi, yi, 2.7), (Xi, -yi, 2.7)), 0, (0, 0, -1)),
                  (((X, yi, 0.9), (X, yi, 2.7), (Xi, yi, 2.7), (Xi, yi, 0.9)), 0, (0, -1, 0)),
                  (((X, -yi, 0.9), (X, -yi, 2.7), (Xi, -yi, 2.7), (Xi, -yi, 0.9)), 0, (0, 1, 0)),
                  (((Xi, -yi, 0.9), (Xi, yi, 0.9), (Xi, yi, 2.7), (Xi, -yi, 2.7)), 13, w)]
        parts.append(quads(items))
    parts.append(B((0.17, 0.025, 0.24), (0, -D / 2 - 0.0125, 0.98), 0, drop='+y'))  # the tablet
    return kit('kiosk_hi', parts)


def newsstand(hi):
    """The newsstand: a 3.0 x 1.8 m steel box 2.8 m high under a roof slab overhanging 0.25 m all round.  Its
    pavement (+Y) side is the serving front: a 2.0 x 1.0 m opening at 0.9 m with the roller shutter half down,
    a counter with the papers, magazines on a shelf inside and on racks either side; ads on both ends, a door at +X."""
    if not hi:
        return kit('newsstand_lo', [
            B((3.0, 1.8, 2.65), (0, 0, 0), 11, drop='-z +z'),
            B((3.5, 2.3, 0.15), (0, 0, 2.65), 11, ft={'-x': 0, '+x': 0, '-y': 0, '+y': 0}, drop='-z'),
            card((0, 0.904, 1.65), 2.0, 0.5, '+y', 0), card((0, 0.904, 1.15), 2.0, 0.5, '+y', 3),
            card((-1.25, 0.904, 1.3), 0.4, 1.1, '+y', 3), card((1.25, 0.904, 1.3), 0.4, 1.1, '+y', 3),
            card((-1.504, 0, 1.4), 1.3, 1.6, '-x', 13), card((1.504, -0.45, 1.4), 0.7, 1.6, '+x', 13),
            B((2.0, 0.24, 0.05), (0, 1.02, 0.87), 11, ft={'+y': 0, '-x': 0, '+x': 0}, drop='-y -z')])
    X, Y, H = 1.5, 0.9, 2.65  # the box's half-length, half-depth and height
    x1, z0, z1, yb = 1.0, 0.9, 1.9, 0.0  # the opening, and the back of the stall behind it
    shell = [(((-X, -Y, 0), (X, -Y, 0), (X, -Y, H), (-X, -Y, H)), 11, (0, -1, 0)),
             (((-X, -Y, 0), (-X, Y, 0), (-X, Y, H), (-X, -Y, H)), 11, (-1, 0, 0)),
             (((X, -Y, 0), (X, Y, 0), (X, Y, H), (X, -Y, H)), 11, (1, 0, 0)),
             (((-X, Y, 0), (X, Y, 0), (x1, Y, z0), (-x1, Y, z0)), 11, (0, 1, 0)),
             (((X, Y, 0), (X, Y, H), (x1, Y, z1), (x1, Y, z0)), 11, (0, 1, 0)),
             (((X, Y, H), (-X, Y, H), (-x1, Y, z1), (x1, Y, z1)), 11, (0, 1, 0)),
             (((-X, Y, H), (-X, Y, 0), (-x1, Y, z0), (-x1, Y, z1)), 11, (0, 1, 0)),
             (((-x1, yb, z0), (x1, yb, z0), (x1, Y, z0), (-x1, Y, z0)), 0, (0, 0, 1)),
             (((-x1, yb, z1), (x1, yb, z1), (x1, Y, z1), (-x1, Y, z1)), 0, (0, 0, -1)),
             (((-x1, yb, z0), (-x1, Y, z0), (-x1, Y, z1), (-x1, yb, z1)), 0, (1, 0, 0)),
             (((x1, yb, z0), (x1, Y, z0), (x1, Y, z1), (x1, yb, z1)), 0, (-1, 0, 0)),
             (((-x1, yb, z0), (x1, yb, z0), (x1, yb, z1), (-x1, yb, z1)), 0, (0, 1, 0))]
    parts = [quads(shell),
             prism(rrect(3.5, 2.3, 0.08, 1), 2.65, 2.8, 0, cap0=11, cap1=11)]  # the roof slab, a dark fascia
    # the roller shutter, half down inside the opening, its slats and bottom bar; the box it rolls into
    parts += [B((2.0, 0.03, 0.5), (0, 0.87, 1.4), 0, drop='-y +z -x +x'),
              B((2.0, 0.05, 0.04), (0, 0.87, 1.38), 0, drop='-x +x -y')]
    parts += [B((2.0, 0.012, 0.02), (0, 0.891, z), 0, drop='-y -x +x') for z in (1.47, 1.58, 1.69, 1.8)]
    parts += [B((2.1, 0.2, 0.2), (0, 1.0, 1.92), 0, drop='-y')]
    # the counter and its brackets, with stacks of papers on it
    parts += [B((2.0, 0.24, 0.05), (0, 1.02, 0.87), 11, ft={'+y': 0, '-x': 0, '+x': 0, '-z': 0}, drop='-y')]
    parts += [prism([(0.9, 0.64), (1.1, 0.87), (0.9, 0.87)], x - 0.02, x + 0.02, 0, axis='X', sides={1: None, 2: None})
              for x in (-0.8, 0.8)]
    parts += [B((0.34, 0.2, 0.05), (x, 1.02, 0.92), 3, drop='-z') for x in (-0.6, 0.05, 0.6)]
    # inside: magazines leaning on the back of the stall, on the counter and on a shelf above
    parts.append(B((2.0, 0.2, 0.025), (0, 0.1, 1.105), 11, drop='-y -x +x'))
    for row, z in enumerate((0.9, 1.13)):
        for k in range(7):
            parts.append(B((0.2, 0.012, 0.22), (-0.84 + 0.28 * k, 0.055, z), (3, 13)[(k + row) % 2], rot=(12, 0, 0),
                           drop='-y -z'))
    # the racks either side of the opening: a board, three ledges, two magazines on each
    for x in (-1.25, 1.25):
        parts.append(B((0.4, 0.03, 1.3), (x, 0.915, 0.7), 0, drop='-y'))
        for j, z in enumerate((0.78, 1.18, 1.58)):
            parts.append(B((0.4, 0.08, 0.03), (x, 0.97, z), 0, drop='-y'))
            parts += [B((0.17, 0.012, 0.3), (x + dx, 1.0, z + 0.03), (3, 13)[(j + i) % 2], rot=(15, 0, 0), drop='-y -z')
                      for i, dx in enumerate((-0.095, 0.095))]
    # the ends: a big ad at -X; a narrower ad and the door (a small window, a handle) at +X
    parts += [B((0.03, 1.4, 1.7), (-1.515, 0, 0.55), 0, drop='+x'), card((-1.5335, 0, 1.4), 1.3, 1.6, '-x', 13),
              B((0.03, 0.8, 1.7), (1.515, -0.45, 0.55), 0, drop='-x'), card((1.5335, -0.45, 1.4), 0.7, 1.6, '+x', 13),
              B((0.02, 0.7, 2.05), (1.51, 0.45, 0.02), 11, ft={'+y': 0, '-y': 0, '+z': 0}, drop='-x -z'),
              card((1.5205, 0.45, 1.65), 0.4, 0.45, '+x', 12),
              B((0.03, 0.025, 0.16), (1.535, 0.16, 0.95), 0, drop='-x')]
    # a dark kick band round the foot
    parts += [card((0, -0.904, 0.06), 3.0, 0.12, '-y', 0), card((0, 0.904, 0.06), 3.0, 0.12, '+y', 0),
              card((-1.504, 0, 0.06), 1.8, 0.12, '-x', 0), card((1.504, -0.42, 0.06), 0.96, 0.12, '+x', 0)]
    return kit('newsstand_hi', parts)


def shelter(hi):
    """The bus shelter: 4.6 m along the kerb, 1.5 m deep, 2.6 m high; slim square steel posts at the corners and
    the middle of the back, a framed glass back wall on the pavement (+Y) side, a glass end at +X and a lit ad box
    at -X, open to the kerb (-Y); a flat roof overhanging a little, a perch bench and a map inside."""
    if not hi:
        return kit('shelter_lo', [
            B((4.8, 1.7, 0.12), (0, 0, 2.48), 11, drop='-z'),
            B((4.6, 0.04, 2.48), (0, 0.71, 0), 12, ft={'+z': 11, '-x': 11, '+x': 11}, drop='-z'),
            B((0.04, 1.38, 2.48), (2.28, -0.02, 0), 12, ft={'+z': 11, '-y': 11}, drop='-z +y'),
            B((0.12, 1.34, 1.94), (-2.26, 0, 0.3), 11),
            card((-2.324, 0, 1.27), 1.2, 1.8, '-x', 13), card((-2.196, 0, 1.27), 1.2, 1.8, '+x', 13),
            B((0.08, 0.08, 2.48), (-2.26, -0.71, 0), 11, drop='-z +z'), B((0.08, 0.08, 2.48), (2.26, -0.71, 0), 11, drop='-z +z'),
            card((1.45, 0.686, 1.65), 0.6, 0.9, '-y', 3)])
    parts = [B((0.08, 0.08, 2.48), (x, y, 0), 11, drop='-z +z') for x, y in
             ((-2.26, -0.71), (2.26, -0.71), (-2.26, 0.71), (2.26, 0.71), (0, 0.71))]
    parts += [B((0.14, 0.14, 0.015), (x, y, 0), 11, drop='-z') for x, y in
              ((-2.26, -0.71), (2.26, -0.71), (-2.26, 0.71), (2.26, 0.71), (0, 0.71))]  # base plates
    parts.append(prism([(-0.82, 2.48), (0.82, 2.48), (0.85, 2.51), (0.85, 2.6), (-0.85, 2.6), (-0.85, 2.51)],
                       -2.4, 2.4, 11, axis='X'))  # the roof, its lower edge chamfered
    # the glass: one panel in each bay of the back, one at the +X end, set into the rails and posts
    parts += [B((2.2, 0.012, 2.2), (x, 0.71, 0.11), 12, drop='-x +x -z +z') for x in (-1.13, 1.13)]
    parts.append(B((0.012, 1.36, 2.2), (2.26, 0, 0.11), 12, drop='-y +y -z +z'))
    for z, h in ((0.05, 0.07), (2.3, 0.08)):  # the frame: rails along the back and across both ends
        parts.append(B((4.44, 0.05, h), (0, 0.71, z), 11, drop='-x +x'))
        parts += [B((0.05, 1.34, h), (x, 0, z), 11, drop='-y +y') for x in (-2.26, 2.26)]
    # the lit ad box at -X, framed in steel
    parts += [B((0.12, 1.34, 1.94), (-2.26, 0, 0.3), 11, drop='-y +y'),
              card((-2.324, 0, 1.27), 1.2, 1.8, '-x', 13), card((-2.196, 0, 1.27), 1.2, 1.8, '+x', 13)]
    # the perch bench along the back, and the map on the inside of the back glass
    parts += [B((2.0, 0.24, 0.05), (0, 0.55, 0.6), 0)]
    parts += [B((0.05, 0.05, 0.6), (x, 0.55, 0), 0, drop='-z +z') for x in (-0.85, 0.85)]
    parts += [B((0.66, 0.008, 0.96), (1.45, 0.698, 1.17), 11), B((0.6, 0.012, 0.9), (1.45, 0.69, 1.2), 3)]
    return kit('shelter_hi', parts)


def bike(x, y0):
    """A docked utility bike in the plane x: sturdy step-through frame, 0.66 m wheels, fenders, a front basket with a
    small lamp, saddle and bars; its front tyre at y0, running 1.8 m toward +Y."""
    def P(yy, z, dx=0.0):
        return (x + dx, y0 + yy, z)
    F, Rw, H0, H1, BB = (0.33, 0.33), (1.47, 0.33), (0.47, 0.8), (0.505, 0.915), (0.92, 0.27)
    parts = [torus(P(*F), 0.305, 0.025, 0), torus(P(*Rw), 0.305, 0.025, 0)]
    parts += [tube([P(*F, dx=s * 0.04), P(*H0, dx=s * 0.012)], 0.012, 18, sides=3) for s in (-1, 1)]  # the fork
    parts += [tube([P(*H0), P(*H1)], 0.026, 18, sides=3, caps=(18, 18)),  # the head tube
              tube([P(0.485, 0.78), P(0.62, 0.43), P(0.78, 0.29), P(*BB)], 0.022, 18, sides=3),  # the step-through tube
              tube([P(*BB, dx=-0.045), P(*BB, dx=0.045)], 0.03, 18, sides=3, caps=(18, 18), up=(0, 0, 1)),  # bottom bracket
              tube([P(*BB), P(1.12, 0.9)], 0.02, 18, sides=3),  # the seat tube and post
              tube([P(*BB), P(*Rw, dx=0.04)], 0.013, 18, sides=3),  # the chain stay
              tube([P(1.08, 0.76), P(*Rw, dx=0.04)], 0.012, 18, sides=3)]  # the seat stay
    for c, a0, a1 in ((F, 160, 20), (Rw, 150, -30)):  # the fenders
        pts = [P(c[0] + 0.365 * math.cos(math.radians(a)), c[1] + 0.365 * math.sin(math.radians(a))) for a in (a0, (a0 + a1) / 2, a1)]
        parts.append(tube(pts, 0.03, 18, sides=3, caps=(18, 18), up=(1, 0, 0), phase=math.pi / 2))
    parts += [B((0.34, 0.36, 0.18), P(0.27, 0.76), 18, ft={'+z': 0}),  # the front basket, dark inside
              card(P(0.086, 0.86), 0.08, 0.05, '-y', 3),  # its lamp
              B((0.15, 0.26, 0.06), P(1.13, 0.9), 0, drop='-z'),  # the saddle
              tube([P(*H1), P(0.53, 0.99)], 0.014, 0, sides=3),  # the stem
              B((0.58, 0.03, 0.03), P(0.53, 0.985), 0)]  # the bars
    return parts


def dock(hi):
    """A bike-share dock module, 4.75 m along the kerb: a low base rail, five docking posts at 0.95 m pitch with a
    small lamp each, and a bike docked at each, running toward the buildings (+Y) from the post line."""
    xs = [0.95 * (k - 2) for k in range(5)]
    parts = [B((4.75, 0.25, 0.05), (0, 0, 0), 11, drop='-z')]
    post = [(-0.1, 0.11), (0.1, 0.11), (0.1, 0.8), (0.075, 0.865), (0.02, 0.9), (-0.04, 0.89), (-0.085, 0.86), (-0.1, 0.82)]
    for x in xs:
        if hi:
            parts += [B((0.16, 0.26, 0.06), (x, 0, 0.05), 0, drop='-z'),  # the post's dark foot
                      prism(post, x - 0.06, x + 0.06, 11, axis='X', sides={0: None}),
                      card((x, 0.104, 0.74), 0.05, 0.03, '+y', 3)]
            parts += bike(x, 0.13)
        else:  # a post box; the bike a tent-shaped slab with a bar across it
            parts += [B((0.12, 0.2, 0.9), (x, 0, 0), 11, drop='-z')]
            y0 = 0.13
            v = [(x - 0.09, y0, 0), (x + 0.09, y0, 0), (x + 0.09, y0 + 1.8, 0), (x - 0.09, y0 + 1.8, 0),
                 (x, y0 + 0.45, 1.0), (x, y0 + 1.2, 1.0)]
            parts.append(solid(v, [(1, 2, 5, 4), (3, 0, 4, 5), (0, 1, 4), (2, 3, 5), (0, 3, 2, 1)], [18, 18, 18, 18, None]))
            parts.append(prism([(y0 + 0.51, 0.98), (y0 + 0.57, 0.98), (y0 + 0.54, 1.04)], x - 0.29, x + 0.29, 0,
                               axis='X', sides={0: None}))
    return kit('dock_%s' % ('hi' if hi else 'lo'), parts)


def hedge(c, L, axis, seed):
    """A lumpy mound of planting along a 0.2 m planter top at c: rings of four points rising and falling."""
    rnd = random.Random(seed)
    n = max(3, round(L / 0.33))
    rings = []
    for k in range(n + 1):
        s = -L / 2 + 0.02 + (L - 0.04) * k / n
        h = 0.07 if k in (0, n) else 0.1 + 0.08 * rnd.random()
        w = 0.085
        cross = [(-w, 0.0), (-0.55 * w, h), (0.55 * w, h), (w, 0.0)]
        if axis == 'X':
            rings.append([(c[0] + s, c[1] + u, c[2] + z) for u, z in cross])
        else:
            rings.append([(c[0] + u, c[1] + s, c[2] + z) for u, z in cross])
    return loft(rings, 6, side=lambda b, i: None if i == 3 else 6)


def diningshed(hi):
    """A roadway dining shed in the parking lane, 6.0 m along the kerb and 2.4 m deep: a low deck, timber posts at
    the corners and every 2 m, a 0.95 m wall of planters with planting on the traffic (-Y) side and both ends, a
    near-flat roof of canvas on timber rafters at 2.6 m, open to the kerb (+Y) with string lights along that eave,
    two tables with benches inside, and orange-and-white reflective markers at the two traffic-side corners."""
    if not hi:
        U = [(-3.0, -1.2), (3.0, -1.2), (3.0, 1.2), (2.8, 1.2), (2.8, -1.0), (-2.8, -1.0), (-2.8, 1.2), (-3.0, 1.2)]
        parts = [B((6.1, 2.5, 0.21), (0, 0, 2.4), 16, ft={'+z': 17}, drop='-z'),
                 prism(U, 0, 0.95, 16, cap0=None, cap1=6)]
        parts += [prism([(x + u, y + v) for u, v in tri(0.06)], 0.95, 2.4, 16, cap0=None, cap1=None)
                  for x in (-2.95, 2.95) for y in (-1.15, 1.15)]
        parts += [card((x, -1.204, 0.55), 0.16, 0.7, '-y', 22) for x in (-2.9, 2.9)]
        parts.append(card((0, 1.254, 2.36), 5.9, 0.08, '+y', 24))
        return kit('diningshed_lo', parts)
    Z0 = 0.12  # the deck's top
    xs = (-2.95, -0.983, 0.983, 2.95)
    parts = [B((6.0, 2.4, Z0), (0, 0, 0), 16, drop='-z')]
    # the posts: on the deck along the open side, on the planters elsewhere
    parts += [B((0.1, 0.1, 2.4 - z), (x, y, z), 16, drop='-z +z') for x in xs for y in (-1.15, 1.15)
              for z in [0.95 if (y < 0 or abs(x) > 2) else Z0]]
    parts += [B((6.0, 0.1, 0.12), (0, y, 2.4), 16) for y in (-1.15, 1.15)]  # the beams
    parts += [B((0.1, 2.2, 0.12), (x, 0, 2.4), 16, drop='-y +y') for x in (-2.95, 2.95)]
    parts += [B((0.06, 2.5, 0.06), (-2.7 + 0.9 * k, 0, 2.52), 16, drop='+z') for k in range(7)]  # the rafters
    parts.append(B((6.1, 2.5, 0.03), (0, 0, 2.58), 17))  # the canvas roof
    # the planter wall: three planters along the traffic side, one at each end, each topped with planting
    h = 0.95 - Z0
    for i, (x0, x1) in enumerate(((-3.0, -0.983), (-0.983, 0.983), (0.983, 3.0))):
        drop = ('+x' if i == 0 else '-x +x' if i == 1 else '-x') + ' -z'
        parts.append(B((x1 - x0, 0.2, h), ((x0 + x1) / 2, -1.1, Z0), 16, drop=drop))
        parts.append(hedge(((x0 + x1) / 2, -1.1, 0.95), x1 - x0, 'X', 7 + i))
    for i, x in enumerate((-2.9, 2.9)):
        parts.append(B((0.2, 2.2, h), (x, 0.1, Z0), 16, drop='-y -z'))
        parts.append(hedge((x, 0.1, 0.95), 2.2, 'Y', 3 + i))
    # two tables, each with a bench either side
    for tx in (-1.5, 1.5):
        parts += [B((0.75, 0.75, 0.04), (tx, 0.15, Z0 + 0.71), 16)]
        parts += [B((0.05, 0.6, 0.71), (tx + dx, 0.15, Z0), 0, drop='-z +z') for dx in (-0.28, 0.28)]
        for by in (-0.4, 0.7):
            parts += [B((1.0, 0.3, 0.04), (tx, by, Z0 + 0.41), 16)]
            parts += [B((0.05, 0.26, 0.41), (tx + dx, by, Z0), 0, drop='-z +z') for dx in (-0.4, 0.4)]
    # string lights sagging between the posts along the kerb-side eave
    for x0, x1 in zip(xs, xs[1:]):
        pts = [(x0 + (x1 - x0) * t, 1.22, 2.38 - 0.22 * 4 * t * (1 - t)) for t in (0.04, 1 / 3, 2 / 3, 0.96)]
        parts.append(tube(pts, 0.008, 0, sides=3, caps=(0, 0)))
        for t in (0.2, 0.4, 0.6, 0.8):
            parts.append(blob((x0 + (x1 - x0) * t, 1.22, 2.38 - 0.22 * 4 * t * (1 - t) - 0.075), (0.035, 0.035, 0.035),
                              24, seg=4, rings=2))
    # reflective markers on both faces of the two traffic-side corners
    for s in (-1, 1):
        parts += [B((0.16, 0.025, 0.7), (s * 2.9, -1.2125, 0.2), 22, drop='+y'),
                  B((0.025, 0.16, 0.7), (s * 3.0125, -1.1, 0.2), 22, drop='-x' if s > 0 else '+x')]
    return kit('diningshed_hi', parts)


def shed(hi):
    """A sidewalk shed module, tiling along the kerb every 3.0 m: a steel pipe post 3.1 m tall at the kerb edge at
    x = -1.5 (the next module brings the other) under a horizontal steel ledger, a 3.0 x 2.8 x 0.35 m deck whose
    underside is at 3.1 m, butting the building wall at +Y, a 1.0 m plywood hoarding along its kerb edge, and two
    small lamps under the deck."""
    if not hi:
        return kit('shed_lo', [B((3.0, 2.8, 0.35), (0, 0, 3.1), 15, ft={'+z': 16}, drop='-z +y'),
                               B((3.0, 0.12, 1.0), (0, -1.34, 3.45), 15, drop='-z'),
                               prism([(-1.5 + u, -1.35 + v) for u, v in tri(0.06)], 0, 3.1, 0, cap0=None, cap1=None)])
    parts = [lathe([(0.05, 0.0), (0.05, 2.92)], 0, seg=10, at=(-1.5, -1.35, 0)),
             B((0.12, 0.12, 0.02), (-1.5, -1.35, 0), 0, drop='-z'),  # its base plate
             B((3.0, 0.12, 0.2), (0, -1.34, 2.9), 0, drop='+z'),  # the steel ledger along the kerb edge
             B((3.0, 2.8, 0.35), (0, 0, 3.1), 15, ft={'+z': 16, '-z': 16}, drop='+y'),  # the deck: fascia, timber
             B((3.0, 0.12, 1.0), (0, -1.34, 3.45), 15, drop='-z')]  # the hoarding on top
    parts += [B((0.08, 2.68, 0.12), (x, 0.06, 2.98), 16, drop='+z +y -y') for x in (-1.0, 0.0, 1.0)]  # joists
    parts += [B((0.05, 0.06, 1.0), (x, -1.25, 3.45), 16, drop='-z -y') for x in (-1.0, 0.0, 1.0)]  # its studs
    parts += [lathe([(0.07, 2.96), (0.07, 3.1)], 24, seg=8, at=(x, 0.2, 0), cap0=24) for x in (-0.75, 0.75)]  # lamps
    return kit('shed_hi', parts)


def pair(fn, centre=False):
    """Both levels of a kind; centre moves both by the same amount so the detailed one's footprint is centred."""
    hi, lo = fn(True), fn(False)
    if centre:
        co = [v.co for v in hi.data.vertices]
        dx = -(min(c.x for c in co) + max(c.x for c in co)) / 2
        dy = -(min(c.y for c in co) + max(c.y for c in co)) / 2
        for o in (hi, lo):
            o.data.transform(Matrix.Translation((dx, dy, 0)))
            o.data.update()
    return [hi, lo]


KITS = []
for fn, c in ((basket, False), (meter, False), (bussign, False), (postbox, False), (rack, False), (bench, True),
              (cafe, False), (kiosk, False), (newsstand, False), (shelter, False), (dock, True), (diningshed, False),
              (shed, False)):
    KITS += pair(fn, c)

for o in list(bpy.data.objects):
    if o.type == 'MESH' and o not in KITS:
        bpy.data.objects.remove(o)

# the triangle budgets: a table of every kit, and a hard stop when one is over
over = []
print('\n%-11s %14s %14s   %-24s %-24s' % ('kind', 'hi tris/budget', 'lo tris/budget', 'hi size x y z (m)', 'lo size x y z (m)'))
for k in range(0, len(KITS), 2):
    hi, lo = KITS[k], KITS[k + 1]
    kind = hi.name[:-3]
    n = (bk.tri_count([hi]), bk.tri_count([lo]))
    for lv, cnt, cap in (('hi', n[0], BUDGET[kind][0]), ('lo', n[1], BUDGET[kind][1])):
        if cnt > cap:
            over.append('%s_%s %d > %d' % (kind, lv, cnt, cap))
    size = lambda o: '%5.2f %5.2f %5.2f' % tuple(o.dimensions)  # noqa: E731
    print('%-11s %6d / %-5d %6d / %-5d   %-24s %-24s' % (kind, n[0], BUDGET[kind][0], n[1], BUDGET[kind][1], size(hi), size(lo)))
print('total      %7d        %7d\n' % (sum(bk.tri_count([o]) for o in KITS[::2]), sum(bk.tri_count([o]) for o in KITS[1::2])))
if over:
    raise RuntimeError('over the triangle budget: ' + ', '.join(over))
if sorted(o.name for o in KITS) != sorted('%s_%s' % (k, lv) for k in BUDGET for lv in ('hi', 'lo')):
    raise RuntimeError('a kind is missing a level')

if PREVIEW:
    import blkit as pv

    shots = {'hi': [], 'lo': [], 'top': []}
    for o in KITS:
        lv = o.name[-2:]
        for p_ in KITS:
            p_.hide_render = p_ is not o
        pv.studio([o])
        views = (('three_quarter', 'kerb side'), ('three_quarter_back', 'pavement side')) if lv == 'hi' else (('three_quarter', 'kerb side'),)
        for view, tag in views:
            pv.camera(view, [o], lens=50)
            path = '%s/%s_%s.png' % (PREVIEW, o.name, view)
            pv.render(path, label='%s  %s  %d tris' % (o.name, tag, bk.tri_count([o])), size=320)
            shots[lv].append(path)
        pv.camera('top', [o], ortho=True)
        path = '%s/%s_top.png' % (PREVIEW, o.name)
        pv.render(path, label='%s  top, kerb at the bottom' % o.name, size=320)
        shots['top'].append(path)
    for p_ in KITS:
        p_.hide_render = False
    pv.sheet(shots['hi'], PREVIEW + '/sheet_hi.png', cols=4)
    pv.sheet(shots['lo'], PREVIEW + '/sheet_lo.png', cols=5)
    pv.sheet(shots['top'], PREVIEW + '/sheet_top.png', cols=4)
    for o in list(bpy.data.objects):
        if o.type == 'MESH' and o not in KITS:
            bpy.data.objects.remove(o)
bk.export_glb(OUT, KITS)
