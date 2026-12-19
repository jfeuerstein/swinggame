"""The architecture that hangs on and stands around New York's building fronts and roofs: iron fire escapes, brownstone
stoops and bay windows, post-war balconies, cornice brackets, window air conditioners, shop awnings and the stair
bulkheads, air handlers, chimneys, vents and skylights of the roofs.  Each kind is modelled to its real size in a
detailed version for near the camera (<kind>_hi, drawn with an ink outline) and a light one, with the same footprint,
silhouette and tones, for the view out to 250 m (<kind>_lo).

  blender -b -P tools/blender/arch_kit.py -- assets/models/arch.glb [preview_dir]

(Blender 4.2 or later, headless.)  The helpers are in kitlib.py beside this script.  A preview sheet (the second
path) needs the `blkit` render helpers on Blender's path as well; the GLB does not.  Every kind has a triangle budget
for each level (BUDGET below): the build prints a table of them with each piece's extent and stops with an error,
before writing the GLB, if a piece is over or a level is missing.

Each object is one mesh at the world origin.  Blender -Y points out of the building wall to the street (three.js +z),
+Y into the building, x runs along the wall.  Wall pieces have their origin on the wall plane (y = 0), centred in x:
  escape_a     one storey of fire escape: its platform deck top at z = 0, x -2.3..2.3, y 0..-1.1; a hatch in the deck at
               x 1.15..1.85 from which the stair runs down toward -x to the next platform, 3.2 m lower (its foot at
               x -1.66..-1.3, z = -3.2)
  escape_b     escape_a mirrored in x: the hatch at x -1.85..-1.15, the stair running down toward +x
  escape_drop  the lowest platform (deck top at z = 0), no hatch, a counterweighted drop ladder hanging outside the
               front railing at x 1.33..1.77 down to z = -1.6
  escape_cap   the gooseneck ladder up from the top platform (z = 0 on its deck) at x -2.02..-1.58 to z = 4.0, its
               rails curving over to the wall plane
  stoop        a brownstone stoop, origin at pavement level: landing at z = 1.6, y 0..-1.0, steps out to y = -3.25
  bay          one storey (3.2 m) of a three-sided bay, origin at its floor line; bay_cap the cornice on top of a stack
  balcony      a cantilevered slab balcony, its top at z = 0
  bracket      a cornice console, its top at z = 0 against the cornice soffit, hanging to z = -0.6
  ac           a window air conditioner on the sill (z = 0); the only piece that reaches 0.12 m into the wall
  awning       a fixed shop awning, its top edge on the wall at z = 0 (stretch it in x to the shop's width)
Roof pieces have their origin at the centre of their footprint on the roof (z = 0), the -Y side their front:
  bulkhead     the stair bulkhead, its door on the -Y face; hvac, chimney, vent, skylight
Materials are named tone_<n> and the game inks each tone:
  0 iron, black paint   3 paper white   11 steel, galvanised   12 glass   16 wood   30 the building's own wall colour
  (and an awning's canvas)   31 the building's trim (stone, cornices, sills, concrete)   32 terracotta   33 roofing tar
Sizes are the real ones, in metres.  Everything is generic: no lettering, logos or brand shapes.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kitlib as bk  # noqa: E402

argv = bk.args()
OUT = argv[0] if argv else 'assets/models/arch.glb'
PREVIEW = argv[1] if len(argv) > 1 else None

bk.reset()
TONES = {0: '#2c3038', 3: '#f1ede2', 11: '#b9bec4', 12: '#bfe3e8', 16: '#8a5b3c', 30: '#9b5a43', 31: '#d8cbb0',
         32: '#b4643c', 33: '#4a4a50'}
MATS = {t: bk.material('tone_%d' % t, c) for t, c in TONES.items()}
BUDGET = {'escape_a': (600, 48), 'escape_b': (600, 48), 'escape_drop': (600, 48), 'escape_cap': (200, 16),
          'stoop': (520, 48), 'bay': (320, 40), 'bay_cap': (140, 18), 'balcony': (260, 16), 'bracket': (60, 8),
          'ac': (80, 12), 'awning': (120, 14), 'bulkhead': (240, 24), 'hvac': (220, 16), 'chimney': (110, 14),
          'vent': (160, 16), 'skylight': (110, 12)}  # triangles, detailed / light
ROOF = {'bulkhead', 'hvac', 'chimney', 'vent', 'skylight'}  # the rest hang on a wall
Z = Vector((0, 0, 1))
_n = [0]


def nm():
    _n[0] += 1
    return 'part%04d' % _n[0]


# ---- geometry: every part is built as a closed solid, turned outward as a whole by the sign of its volume, and
# only then are the faces nobody can see (on the wall, on the roof, buried in another part) left out


class Pt:
    """A ring closed to a single point: the tip of a cone."""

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


def prism(outline, a0, a1, tone, axis='Z', sides=None, cap0='same', cap1='same', xf=None):
    """Extrude a 2-D outline from a0 to a1 along `axis` (outline in x, y for 'Z'; y, z for 'X'; x, z for 'Y').
    sides maps a side index (outline[i] to outline[i + 1]) to its tone or None."""
    m = AXES[axis]
    r0 = [m(u, v, a0) for u, v in outline]
    r1 = [m(u, v, a1) for u, v in outline]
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


def lathe(profile, tones, seg=12, at=(0, 0, 0), cap0=None, cap1=None, phase=0.0, sx=1.0, sy=1.0):
    """Turn a (radius, height) profile about z.  tones: one, or one per profile segment; cap0, cap1 close the
    first and last ring.  A radius of 0 closes to a point.  sx, sy stretch it."""
    rings = []
    for r, z in profile:
        if r < 1e-9:
            rings.append(Pt((at[0], at[1], at[2] + z)))
        else:
            rings.append([(at[0] + sx * r * math.cos(phase + 2 * math.pi * i / seg),
                           at[1] + sy * r * math.sin(phase + 2 * math.pi * i / seg), at[2] + z) for i in range(seg)])
    if isinstance(tones, (list, tuple)):
        return loft(rings, 0, side=lambda b, i: tones[b], cap0=cap0, cap1=cap1)
    return loft(rings, tones, cap0=cap0, cap1=cap1)


def tube(path, r, tone, sides=6, caps=(None, None), up=(0, 0, 1), phase=0.0):
    """A tube swept along a polyline, mitred at the bends.  The ends are open unless caps gives them a tone (an
    open end is buried in another part)."""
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


def rod(path, w, tone, caps=(None, None), up=(0, 0, 1)):
    """A square bar w across, swept along a polyline: rails, pickets, rungs, struts."""
    return tube(path, w / math.sqrt(2), tone, sides=4, caps=caps, up=up, phase=math.pi / 4)


def newell(V):
    n = Vector((0, 0, 0))
    for i in range(len(V)):
        a, b = V[i], V[(i + 1) % len(V)]
        n += Vector(((a.y - b.y) * (a.z + b.z), (a.z - b.z) * (a.x + b.x), (a.x - b.x) * (a.y + b.y)))
    return n


def quads(items):
    """Single-sided panels as one part, each [(points), tone, outward direction]: the open shells (a frame round an
    opening, a recess) and the panels laid just proud of a face.  A panel may be concave."""
    verts, faces, tones = [], [], []
    for pts, t, want in items:
        V = [Vector(p) for p in pts]
        if newell(V).dot(Vector(want)) < 0:
            V.reverse()
        faces.append(tuple(range(len(verts), len(verts) + len(V))))
        verts.extend(V)
        tones.append(t)
    return part(verts, faces, tones)


def both(pts, tone, n, gap=0.0015):
    """A two-sided panel for the light versions: two single-sided copies facing n and -n, each set gap off the
    middle so that neither shares a plane with the other."""
    n = Vector(n).normalized()
    return [([Vector(p) + n * gap for p in pts], tone, n), ([Vector(p) - n * gap for p in pts], tone, -n)]


def card(c, du, dv, face, tone):
    """A panel laid just proud of a face ('+x'/'-x': y by z, '+y'/'-y': x by z, '+z': x by y)."""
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
    return quads([(pts, tone, want)])


def inset2(poly, d):
    """A convex 2-D polygon offset inward by d (its corners in the same order)."""
    P = [Vector(p) for p in poly]
    n = len(P)
    flip = sum(P[i].x * P[(i + 1) % n].y - P[(i + 1) % n].x * P[i].y for i in range(n)) < 0
    if flip:
        P.reverse()
    L = []
    for i in range(n):
        e = (P[(i + 1) % n] - P[i]).normalized()
        L.append((P[i] + Vector((-e.y, e.x)) * d, e))
    out = []
    for i in range(n):
        (p1, e1), (p2, e2) = L[i - 1], L[i]
        t = ((p2.x - p1.x) * e2.y - (p2.y - p1.y) * e2.x) / (e1.x * e2.y - e1.y * e2.x)
        out.append(p1 + e1 * t)
    return out[::-1] if flip else out


def raised(O, U, V, N, poly, h, d, tone):
    """A raised panel on the plane through O spanned by U, V (N outward): poly in (u, v), standing h proud with its
    edges chamfered in by d."""
    base = [O + U * p[0] + V * p[1] for p in poly]
    top = [O + U * q.x + V * q.y + N * h for q in inset2(poly, d)]
    return loft([base, top], tone, cap0=None)


def strip(p0, p1, n, w, h, tone, sink=0.0, ends=(None, None)):
    """A glazing bar lying on a surface of normal n from p0 to p1: its top and two sides (its underside is in the
    glass); sink lowers it into the surface; ends gives its end faces a tone (one for both, or a pair)."""
    p0, p1, n = Vector(p0), Vector(p1), Vector(n).normalized()
    s = (p1 - p0).normalized().cross(n).normalized()
    ring = lambda p: [p - s * w / 2 - n * sink, p + s * w / 2 - n * sink, p + s * w / 2 + n * (h - sink),  # noqa: E731
                      p - s * w / 2 + n * (h - sink)]
    V = ring(p0) + ring(p1)
    faces = [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (3, 2, 1, 0), (4, 5, 6, 7)]
    e0, e1 = ends if isinstance(ends, tuple) else (ends, ends)
    return solid(V, faces, [None, tone, tone, tone, e0, e1])


def kit(name, parts, smooth=40):
    """Join the parts into one mesh, check it, and shade it: smooth curves, crisp edges, big faces kept flat."""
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
    bk.flat_faces(ob)
    return ob


def mirror_x(src, name):
    """A copy of a piece mirrored in x, its faces turned back outward."""
    me = src.data.copy()
    me.transform(Matrix.Scale(-1, 4, (1, 0, 0)))
    me.flip_normals()
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.name = me.name = name
    bk.flat_faces(ob)
    return ob


# ---- fire escapes: a platform per storey on two wall brackets, its deck of flat bars in a channel frame, a railing
# on its three open sides; a steep stair from a hatch in each deck down to the platform 3.2 m below

BARS = [-0.14375 - 0.13375 * k for k in range(7)]  # y of the deck's seven flat bars, between the wall and front channels
HATCH = (1.15, 1.85, -0.452)  # the stair's opening: from x, to x, and its inner edge (it runs out to the front channel)
RUN, RISE = 3.4 / 12, 3.2 / 12  # twelve risers from this deck at x = 1.8 to the deck below at x = -1.6
STRINGERS = (-0.47, -1.01)  # y of the stair's two stringers


def zn(x):
    """The stair's nosing line: z at x."""
    return (x - 1.8) * RISE / RUN


def deck(hatch, bearers):
    """The platform: channel frame, flat bars (cut round the hatch), bearers under them, two wall brackets."""
    parts = [B((4.6, 0.06, 0.08), (0, -1.07, -0.08), 0),  # the front channel
             B((4.6, 0.05, 0.08), (0, -0.025, -0.08), 0, drop='+y')]  # the one along the wall
    parts += [B((0.06, 0.99, 0.08), (s * 2.27, -0.545, -0.08), 0, drop='-y +y') for s in (-1, 1)]
    for y in BARS:
        spans = [(-2.24, 2.24)]
        if hatch and y < HATCH[2]:
            spans = [(-2.24, HATCH[0] - 0.025), (HATCH[1] + 0.025, 2.24)]
        parts += [B((x1 - x0, 0.08, 0.03), ((x0 + x1) / 2, y, -0.03), 0, drop='-x +x') for x0, x1 in spans]
    parts += [B((0.05, 0.99, 0.05), (x, -0.545, -0.08), 0, drop='-y +y') for x in bearers]
    if hatch:  # the trimmers either end of the hatch, full depth of the frame
        parts += [B((0.05, 0.588, 0.08), (x, (HATCH[2] - 1.04) / 2, -0.08), 0, drop='-y') for x in HATCH[:2]]
    for x in (-1.95, 1.95):  # each bracket: an arm under the deck, a strut down to a plate on the wall
        parts += [B((0.05, 1.1, 0.06), (x, -0.55, -0.14), 0, drop='+y'),
                  rod([(x, 0.0, -0.93), (x, -1.0, -0.11)], 0.05, 0),
                  B((0.12, 0.02, 0.22), (x, -0.01, -1.06), 0, drop='+y')]
    return parts


def railing():
    """Top rail at 0.95 m and a mid rail round the three open sides, corner and wall posts, pickets 0.35 m apart."""
    X, Y = 2.27, -1.07
    parts = [rod([(X, 0, z), (X, Y, z), (-X, Y, z), (-X, 0, z)], w, 0) for z, w in ((0.95, 0.045), (0.5, 0.035))]
    parts += [rod([(x, y, 0), (x, y, 0.95)], 0.04, 0) for x in (-X, X) for y in (Y, -0.05)]
    parts += [rod([(-X + 2 * X * k / 13, Y, 0), (-X + 2 * X * k / 13, Y, 0.95)], 0.03, 0) for k in range(1, 13)]
    parts += [rod([(x, -0.05 + (Y + 0.05) * k / 3, 0), (x, -0.05 + (Y + 0.05) * k / 3, 0.95)], 0.03, 0)
              for x in (-X, X) for k in (1, 2)]
    return parts


def stair_outline(top_x, top_z=None):
    """The stringer's side: between 6 cm above and 29 cm below the nosing line, cut square at the top (x = top_x,
    or level at top_z) and level on the deck below."""
    at = lambda off, z: 1.8 + (z - off) * RUN / RISE  # noqa: E731  x where the nosing line + off reaches z
    t0 = (top_x, zn(top_x) + 0.06) if top_z is None else (at(0.0, top_z), top_z)
    t1 = (top_x, zn(top_x) - 0.29) if top_z is None else (t0[0], t0[1] - 0.29)
    return [t0, (at(0.06 if top_z is None else 0.0, -3.2), -3.2), (at(-0.29, -3.2), -3.2), t1]


def stair():
    """Two channel stringers from the hatch's trimmer down to the deck below, eleven treads, a handrail each side."""
    parts = [prism(stair_outline(1.825), y - 0.015, y + 0.015, 0, axis='Y', sides={1: None}) for y in STRINGERS]
    for k in range(1, 12):
        parts.append(B((0.24, 0.51, 0.04), (1.8 - RUN * k + 0.12, -0.74, -RISE * k - 0.04), 0, drop='-y +y'))
    for y in STRINGERS:  # a post on the deck below, up the slope 0.9 m above the nosings, down onto the trimmer
        parts.append(rod([(-1.62, y, -3.2), (-1.62, y, zn(-1.62) + 0.9), (1.85, y, zn(1.85) + 0.9), (1.85, y, 0.0)],
                         0.04, 0))
    return parts


def drop_ladder():
    """The drop ladder hanging outside the front rail at x 1.33..1.77, in guides on the deck edge and the top rail,
    from 1.1 m above the deck to 1.6 m below it, on a lever pivoted under the deck with a counterweight inboard."""
    xs, y = (1.33, 1.77), -1.2
    parts = [rod([(x, y, -1.6), (x, y, 1.1)], 0.04, 0, caps=(0, 0)) for x in xs]
    parts += [rod([(xs[0], y, z), (xs[1], y, z)], 0.03, 0) for z in [-1.45 + 0.3 * k for k in range(9)]]
    parts += [B((0.06, 0.1, 0.06), (x, -1.15, -0.07), 0, drop='+y') for x in xs]  # guides on the front channel
    parts += [B((0.05, 0.11, 0.05), (x, -1.148, 0.925), 0, drop='+y') for x in xs]  # hooks on the top rail
    parts += [B((0.08, 0.06, 0.16), (1.55, -1.07, -0.24), 0, drop='+z'),  # the pivot hanger
              B((0.06, 0.84, 0.06), (1.55, -0.8, -0.28), 0),  # the lever, out to a rung of the ladder
              B((0.22, 0.2, 0.3), (1.55, -0.48, -0.58), 0)]  # the counterweight
    return parts


def escape_lo(name, extra):
    """The light platform: a deck slab, the railing as one thin U-shaped wall, the brackets as fins."""
    U = [(-2.3, 0), (-2.3, -1.1), (2.3, -1.1), (2.3, 0), (2.27, 0), (2.27, -1.07), (-2.27, -1.07), (-2.27, 0)]
    parts = [B((4.6, 1.1, 0.07), (0, -0.55, -0.07), 0, drop='+y'),
             prism(U, 0, 0.95, 0, sides={3: None, 7: None}, cap0=None)]
    parts += [prism([(0, -0.07), (-1.05, -0.07), (0, -0.95)], x - 0.025, x + 0.025, 0, axis='X',
                    sides={0: None, 2: None}) for x in (-1.95, 1.95)]
    return kit(name, parts + extra)


def escape_a(hi):
    """One storey of fire escape: the platform with its hatch at +x and the stair from it down to -x."""
    if not hi:
        return escape_lo('escape_a_lo', [prism(stair_outline(None, top_z=-0.07), STRINGERS[1] - 0.015,
                                               STRINGERS[0] + 0.015, 0, axis='Y', sides={1: None})])
    return kit('escape_a_hi', deck(True, (-0.8, 0.3)) + railing() + stair())


def escape_drop(hi):
    """The lowest platform, over the pavement: no stair down, the drop ladder instead."""
    if not hi:
        return escape_lo('escape_drop_lo', [B((0.48, 0.05, 2.7), (1.55, -1.2, -1.6), 0)])
    return kit('escape_drop_hi', deck(False, (-1.1, 0.0, 1.1)) + railing() + drop_ladder())


def escape_cap(hi):
    """The gooseneck ladder from the top platform up the wall and over the parapet: rails 0.44 m apart standing
    0.3 m off the wall, rungs every 0.33 m to 4.0 m, then each rail bent over toward the wall plane and down."""
    if not hi:
        return kit('escape_cap_lo', [B((0.48, 0.04, 4.0), (-1.8, -0.3, 0), 0, drop='-z +z'),
                                     prism([(-0.32, 4.0), (0.0, 4.0), (-0.16, 4.16)], -2.04, -1.56, 0, axis='X')])
    xs, y, c, R = (-2.02, -1.58), -0.3, -0.155, 0.145
    arc = [(c + R * math.cos(math.radians(a)), 4.0 + R * math.sin(math.radians(a))) for a in (120, 60)]
    parts = []
    for x in xs:
        path = [(x, y, 0.0), (x, y, 4.0)] + [(x, a, b) for a, b in arc] + [(x, -0.01, 4.0), (x, -0.01, 3.75)]
        parts += [rod(path, 0.045, 0, caps=(None, 0)),
                  rod([(x, y, 2.9), (x, 0.0, 2.9)], 0.04, 0)]  # a stand-off to the wall below the roof edge
    parts += [rod([(xs[0], y, 0.33 * k), (xs[1], y, 0.33 * k)], 0.03, 0) for k in range(1, 13)]
    return kit('escape_cap_hi', parts)


# ---- the brownstone stoop

def stoop(hi):
    """Eight 0.2 m risers up to a 1.0 m landing at 1.6 m, treads 0.28 m with nosings, 1.7 m wide between two
    brownstone cheek walls whose coped tops follow the slope and end on newel pedestals at y = -3.25; cast-iron
    railings on the walls with a newel post on each pedestal, and raised panels on the walls' outer faces."""
    k = 0.2 / 0.28
    zs = lambda y: 1.6 + (y + 1.0) * k  # noqa: E731  the nosing line
    if not hi:
        parts = [prism([(0, 0), (0, 1.6), (-1.0, 1.6), (-2.96, 0.2), (-2.96, 0)], -0.85, 0.85, 31, axis='X',
                       sides={0: None, 4: None}, cap0=None, cap1=None)]
        for s in (-1, 1):
            parts.append(prism([(0, 0), (-3.25, 0), (-3.25, 0.78), (-1.0, 2.05), (0, 2.05)], s * 0.82, s * 1.13, 30,
                               axis='X', sides={0: None, 4: None}))
            band = [(s * 0.975, y, z) for y, z in ((-3.0, 0.62), (-1.0, 2.05), (0, 2.05), (0, 2.55), (-1.0, 2.55),
                                                   (-3.0, zs(-3.0) + 0.95))]
            parts.append(quads(both(band, 0, (1, 0, 0))))
        return kit('stoop_lo', parts)
    pts = [(0.0, 0.0), (0.0, 1.6)]
    for j in range(8):  # the landing's nosing, then each tread's: the nosing 5 cm thick and 3 cm proud of its riser
        zt, yf = 1.6 - 0.2 * j, -1.0 - 0.28 * j
        pts += [(yf, zt), (yf, zt - 0.05), (yf + 0.03, zt - 0.05), (yf + 0.03, zt - 0.2)]
    parts = [prism(pts, -0.85, 0.85, 31, axis='X', sides={0: None, len(pts) - 1: None}, cap0=None, cap1=None)]
    top = lambda y: zs(y) + 0.38  # noqa: E731  the cheek wall's top under its coping
    rail = lambda y: zs(y) + 0.95  # noqa: E731
    for s in (-1, 1):
        xc = s * 0.975
        parts += [prism([(0, 0), (-2.9, 0), (-2.9, top(-2.9)), (-1.0, top(-1.0)), (0, top(-1.0))], s * 0.85, s * 1.1,
                        30, axis='X', sides={0: None, 1: None, 4: None}),
                  prism([(-2.9, top(-2.9)), (-1.0, top(-1.0)), (0, top(-1.0)), (0, top(-1.0) + 0.07),
                         (-1.0, top(-1.0) + 0.07), (-2.9, top(-2.9) + 0.07)], s * 0.82, s * 1.13, 30, axis='X',
                        sides={2: None, 5: None}),  # the coping
                  B((0.29, 0.35, 0.7), (xc, -3.075, 0), 30, drop='-z +z'),  # the pedestal and its cap
                  B((0.35, 0.41, 0.08), (xc, -3.075, 0.7), 30),
                  B((0.16, 0.16, 0.6), (xc, -3.075, 0.78), 0, drop='-z +z'),  # the newel post, its cap and finial
                  B((0.22, 0.22, 0.06), (xc, -3.075, 1.38), 0),
                  lathe([(0.075, 1.44), (0.0, 1.56)], 0, seg=4, at=(xc, -3.075, 0), phase=math.pi / 4),
                  rod([(xc, -3.0, rail(-3.0)), (xc, -1.0, rail(-1.0)), (xc, 0.0, rail(-1.0))], 0.05, 0),
                  rod([(xc, -1.0, top(-1.0) + 0.07), (xc, -1.0, rail(-1.0))], 0.05, 0)]  # the post at the landing
        parts += [rod([(xc, y, zs(y) + 0.45), (xc, y, rail(y))], 0.03, 0) for y in [-2.8 + 0.2 * i for i in range(9)]]
        parts += [rod([(xc, y, top(-1.0) + 0.07), (xc, y, rail(-1.0))], 0.03, 0) for y in (-0.8, -0.6, -0.4, -0.2)]
        O, U, N = Vector((s * 1.1, 0, 0)), Vector((0, 1, 0)), Vector((s, 0, 0))
        parts += [raised(O, U, Z, N, [(-2.7, 0.15), (-1.2, 0.15), (-1.2, zs(-1.2) + 0.23), (-2.7, zs(-2.7) + 0.23)],
                         0.03, 0.03, 30),
                  raised(O, U, Z, N, [(-0.85, 0.15), (-0.15, 0.15), (-0.15, 1.8), (-0.85, 1.8)], 0.03, 0.03, 30)]
    return kit('stoop_hi', parts)


# ---- the bay window: a trapezoid in plan, 3.9 m on the wall, its 2.4 m front 0.75 m out, the sides at 45 degrees

S2 = math.sqrt(2)


def trap(d):
    """The bay's plan offset outward by d: wall end, front corners, wall end."""
    a, f = 1.95 + d * S2, 1.2 + d * (S2 - 1)
    return [(-a, 0.0), (-f, -0.75 - d), (f, -0.75 - d), (a, 0.0)]


def face(p, q):
    """The frame of a bay face from plan point p to q: its middle at the floor, the run U, the outward normal N,
    the turn in degrees and the width."""
    p, q = Vector((p[0], p[1], 0)), Vector((q[0], q[1], 0))
    U = (q - p).normalized()
    return (p + q) / 2, U, U.cross(Z), math.degrees(math.atan2(U.y, U.x)), (q - p).length


FACES = [face(trap(0)[i], trap(0)[i + 1]) for i in range(3)]  # left, front, right


def fbox(F, u0, u1, n0, n1, z0, z1, tone, drop='', ft=None):
    """A box on a bay face, given its spans along the face (u), out from it (n) and up (z).  Its '-y' face is the
    one looking out, '+y' the one against the face."""
    O, U, N, th, W = F
    c = O + U * ((u0 + u1) / 2) + N * ((n0 + n1) / 2) + Z * z0
    return B((u1 - u0, n1 - n0, z1 - z0), c, tone, ft=ft, drop=drop, rot=(0, 0, th))


def bay_window(F, a, b, front):
    """One face of the bay: the brownstone face round a window opening (u a..b, z 0.95..2.75), a raised stone
    surround, the reveals back to the glass 9 cm in, a sash rail (and a mullion in the front), the sill, a hood
    over the surround and a raised panel in the spandrel below."""
    O, U, N, th, W = F
    P = lambda u, z, n=0.0: O + U * u + Z * z + N * n  # noqa: E731
    z0, z1, s, t, g, H = 0.95, 2.75, 0.1, 0.03, -0.09, 3.05
    sa, sb, st, L, R = a - s, b + s, z1 + s, -W / 2, W / 2
    q = [((P(L, 0), P(R, 0), P(R, z0), P(L, z0)), 30, N),  # the face round the surround
         ((P(L, st), P(R, st), P(R, H), P(L, H)), 30, N),
         ((P(L, z0), P(sa, z0), P(sa, st), P(L, st)), 30, N),
         ((P(sb, z0), P(R, z0), P(R, st), P(sb, st)), 30, N),
         ((P(sa, z0, t), P(a, z0, t), P(a, z1, t), P(sa, z1, t)), 31, N),  # the surround: jambs and head
         ((P(b, z0, t), P(sb, z0, t), P(sb, z1, t), P(b, z1, t)), 31, N),
         ((P(sa, z1, t), P(sb, z1, t), P(sb, st, t), P(sa, st, t)), 31, N),
         ((P(sa, z0), P(sa, st), P(sa, st, t), P(sa, z0, t)), 31, -U),  # its returns (the top one is under the hood)
         ((P(sb, z0), P(sb, st), P(sb, st, t), P(sb, z0, t)), 31, U),
         ((P(a, z0, g), P(a, z1, g), P(a, z1, t), P(a, z0, t)), 31, U),  # the reveals
         ((P(b, z0, g), P(b, z1, g), P(b, z1, t), P(b, z0, t)), 31, -U),
         ((P(a, z1, g), P(b, z1, g), P(b, z1, t), P(a, z1, t)), 31, -Z),
         ((P(a, z0, g), P(b, z0, g), P(b, z0, 0), P(a, z0, 0)), 31, Z),
         ((P(a, z0, g), P(b, z0, g), P(b, z1, g), P(a, z1, g)), 12, N)]  # the glass
    zm = z0 + 0.55 * (z1 - z0)
    parts = [quads(q),
             fbox(F, sa - 0.06, sb + 0.06, 0, 0.07, z0 - 0.08, z0, 31, drop='+y'),  # the sill
             fbox(F, sa - 0.06, sb + 0.06, 0, 0.06, st, st + 0.1, 31, drop='+y'),  # the hood
             fbox(F, a, b, g, g + 0.05, zm - 0.025, zm + 0.025, 31, drop='+y -x +x'),  # the meeting rail
             raised(O, U, Z, N, [(sa + 0.02, 0.17), (sb - 0.02, 0.17), (sb - 0.02, 0.78), (sa + 0.02, 0.78)],
                    0.035, 0.035, 30)]
    if front:
        parts.append(fbox(F, -0.025, 0.025, g, g + 0.045, z0, z1, 31, drop='+y -z +z'))
    return parts


def bay(hi):
    """One storey (3.2 m) of a three-sided brownstone bay: a big window in the front face, a narrow one in each side,
    a base band at the floor line and a trim band at the top, both projecting; closed top and bottom."""
    if not hi:
        parts = [prism(trap(0), 0, 3.05, 30, sides={3: None}, cap1=None),
                 prism(trap(0.035), 3.05, 3.2, 31, sides={3: None}),
                 prism(trap(0.06), 0.87, 0.95, 31, sides={3: None})]  # the sills as one band
        for F, w in zip(FACES, (0.56, 1.6, 0.56)):
            O, U, N, th, W = F
            parts += [quads([([O + U * u + Z * z + N * 0.015 for u, z in ((-w / 2 - 0.1, 0.95), (w / 2 + 0.1, 0.95),
                                                                             (w / 2 + 0.1, 2.85), (-w / 2 - 0.1, 2.85))],
                               31, N)]),
                      quads([([O + U * u + Z * z + N * 0.03 for u, z in ((-w / 2, 0.95), (w / 2, 0.95), (w / 2, 2.75),
                                                                           (-w / 2, 2.75))], 12, N)])]
        return kit('bay_lo', parts)
    parts = [prism(trap(0.03), 0, 0.1, 31, sides={3: None}),  # the base band at the floor line (closes the bottom)
             prism(trap(0.035), 3.05, 3.2, 31, sides={3: None})]  # the trim band (closes the top)
    for F, (a, b) in zip(FACES, ((-0.28, 0.28), (-0.8, 0.8), (-0.28, 0.28))):
        parts += bay_window(F, a, b, F is FACES[1])
    return kit('bay_hi', parts)


def bay_cap(hi):
    """The cornice on top of a bay stack, 0.45 m tall: a fillet, a cove, the frieze, a bed moulding and a corona
    overhanging 0.2 m (0.23 at the crown), modillion blocks under it, a flat tar roof inside a stone lip."""
    prof = ([(0.0, 0.0), (0.035, 0.0), (0.035, 0.07), (0.07, 0.10), (0.07, 0.26), (0.12, 0.30), (0.2, 0.33),
             (0.2, 0.41), (0.23, 0.45), (0.12, 0.45)] if hi else [(0.0, 0.0), (0.2, 0.3), (0.2, 0.45)])
    rings = [[(x, y, z) for x, y in trap(d)] for d, z in prof]
    n = len(rings)
    verts = [v for r in rings for v in r]
    faces = [(4 * b + i, 4 * b + i + 1, 4 * b + i + 5, 4 * b + i + 4) for b in range(n - 1) for i in range(3)]
    tones = [31] * len(faces)
    faces += [(3, 2, 1, 0), (4 * n - 4, 4 * n - 3, 4 * n - 2, 4 * n - 1),  # the bottom and the roof
              tuple([4 * b for b in range(n)] + [4 * b + 3 for b in reversed(range(n))])]  # the back, on the wall
    tones += [31, 33, None]
    parts = [solid(verts, faces, tones)]
    if hi:
        for F, us in zip(FACES, ((0.0,), (-1.0, -0.5, 0.0, 0.5, 1.0), (0.0,))):
            parts += [fbox(F, u - 0.04, u + 0.04, 0.07, 0.17, 0.18, 0.325, 31, drop='+y +z') for u in us]
    return kit('bay_cap_%s' % ('hi' if hi else 'lo'), parts)


# ---- the post-war balcony

def balcony(hi):
    """A 3.2 x 1.4 m concrete slab 0.18 m thick, its top at z = 0; a 1.05 m railing: pickets 0.15 m apart across the
    front between corner posts and a lifted bottom rail, solid steel privacy panels at the two sides, a top rail
    round all three."""
    if not hi:  # an open tray: the railing two-sided (3 mm thick), its outer faces running down over the slab's edge
        X, Y, T, H, i = 1.6, -1.4, -0.18, 1.05, 0.003
        q = [(((-X, Y, T), (X, Y, T), (X, Y, H), (-X, Y, H)), 0, (0, -1, 0)),
             (((-X + i, Y + i, 0), (X - i, Y + i, 0), (X - i, Y + i, H), (-X + i, Y + i, H)), 0, (0, 1, 0)),
             (((-X + i, 0, 0), (X - i, 0, 0), (X - i, Y + i, 0), (-X + i, Y + i, 0)), 31, (0, 0, 1)),
             (((-X, 0, T), (X, 0, T), (X, Y, T), (-X, Y, T)), 31, (0, 0, -1))]
        for s in (-1, 1):
            q += [(((s * X, 0, T), (s * X, Y, T), (s * X, Y, H), (s * X, 0, H)), 11, (s, 0, 0)),
                  (((s * (X - i), 0, 0), (s * (X - i), Y + i, 0), (s * (X - i), Y + i, H), (s * (X - i), 0, H)), 11,
                   (-s, 0, 0))]
        return kit('balcony_lo', [quads(q)])
    X, Y = 1.57, -1.36
    parts = [B((3.2, 1.4, 0.18), (0, -0.7, -0.18), 31, drop='+y'),
             rod([(X, 0, 1.05), (X, Y, 1.05), (-X, Y, 1.05), (-X, 0, 1.05)], 0.05, 0),
             rod([(-X, Y, 0.1), (X, Y, 0.1)], 0.04, 0)]
    parts += [rod([(s * X, Y, 0), (s * X, Y, 1.05)], 0.045, 0) for s in (-1, 1)]
    parts += [B((0.03, 1.35, 1.05), (s * X, -0.675, 0), 11, drop='-z +z -y +y') for s in (-1, 1)]
    parts += [rod([(-X + 2 * X * k / 21, Y, 0.1), (-X + 2 * X * k / 21, Y, 1.05)], 0.025, 0) for k in range(1, 21)]
    return kit('balcony_hi', parts)


# ---- cornice and window details

def bracket(hi):
    """A cornice console 0.22 m wide hanging 0.6 m under the soffit: 0.55 m deep at the top under a small cap, an
    S-curved front sweeping in to 0.2 m, a volute boss at the foot."""
    if not hi:
        return kit('bracket_lo', [prism([(0, 0), (-0.55, 0), (0, -0.6)], -0.11, 0.11, 31, axis='X', sides={2: None})])
    S = lambda t: 3 * t * t - 2 * t ** 3  # noqa: E731
    prof = ([(0, 0), (-0.55, 0), (-0.55, -0.05), (-0.51, -0.07)] +
            [(-0.51 + 0.30 * S(t), -0.07 - 0.40 * t) for t in (0.2, 0.4, 0.6, 0.8, 1.0)] + [(-0.13, -0.6), (0, -0.6)])
    boss = [(-0.16 + 0.065 * math.cos(math.pi * i / 3), -0.53 + 0.065 * math.sin(math.pi * i / 3)) for i in range(6)]
    return kit('bracket_hi', [prism(prof, -0.11, 0.11, 31, axis='X', sides={len(prof) - 1: None}),
                              prism(boss, -0.12, 0.12, 31, axis='X')])


def ac(hi):
    """A window air conditioner on the sill: an off-white case 0.66 x 0.54 x 0.40 m, 0.12 m of it in the window, a
    grey grille with three louvre blades on the front, side vents, and two struts to a bar on the wall below."""
    if not hi:
        return kit('ac_lo', [B((0.66, 0.54, 0.4), (0, -0.15, 0), 3, drop='+y'), card((0, -0.435, 0.2), 0.56, 0.3, '-y', 11)])
    plan = [(-0.33, 0.12), (-0.33, -0.39), (-0.30, -0.42), (0.30, -0.42), (0.33, -0.39), (0.33, 0.12)]
    parts = [prism(plan, 0, 0.4, 3, sides={5: None}),
             B((0.56, 0.02, 0.3), (0, -0.43, 0.06), 11, drop='+y')]
    parts += [prism([(-0.44, z), (-0.47, z), (-0.44, z + 0.06)], -0.26, 0.26, 11, axis='X', sides={2: None})
              for z in (0.11, 0.2, 0.29)]
    parts += [card((s * 0.333, -0.12, 0.22), 0.3, 0.2, '+x' if s > 0 else '-x', 11) for s in (-1, 1)]
    parts += [rod([(s * 0.24, 0.0, -0.32), (s * 0.24, -0.37, 0.05)], 0.03, 0) for s in (-1, 1)]
    parts.append(B((0.56, 0.02, 0.06), (0, -0.01, -0.36), 0, drop='+y'))
    return kit('ac_hi', parts)


def awning(hi):
    """A fixed shop awning 4.0 m wide: canvas from the wall at z = 0 down to the front edge 1.25 m out and 0.75 m
    lower, a straight 0.3 m valance, closed triangular cheeks; a thin iron frame on its edges and under it."""
    if not hi:  # the canvas two-sided, without thickness
        top = [(-2, 0, 0), (2, 0, 0), (2, -1.25, -0.75), (-2, -1.25, -0.75)]
        val = [(-2, -1.25, -0.75), (2, -1.25, -0.75), (2, -1.25, -1.05), (-2, -1.25, -1.05)]
        q = both(top, 30, (0, -0.75, 1.25)) + both(val, 30, (0, -1, 0))
        for s in (-1, 1):
            q += both([(s * 2, 0, 0), (s * 2, -1.25, -0.75), (s * 2, 0, -0.75)], 30, (s, 0, 0))
        return kit('awning_lo', [quads(q)])
    prof = [(0, 0), (-1.25, -0.75), (-1.25, -1.05), (-1.225, -1.05), (-1.225, -0.765), (0, -0.03)]
    parts = [prism(prof, -2.0, 2.0, 30, axis='X', sides={5: None})]
    for s in (-1, 1):
        parts += [prism([(0, -0.03), (-1.225, -0.765), (0, -0.765)], s * 1.975, s * 2.0, 30, axis='X',
                        sides={0: None, 2: None}),  # the cheek
                  rod([(s * 2.0, 0, 0), (s * 2.0, -1.25, -0.75)], 0.035, 0, caps=(None, 0)),  # the frame on the
                  rod([(s * 1.99, 0, -0.765), (s * 1.99, -1.225, -0.765)], 0.03, 0, caps=(None, 0))]  # cheek's edges
    parts += [rod([(-2.0175, -1.25, -0.75), (2.0175, -1.25, -0.75)], 0.035, 0, caps=(0, 0)),  # the front edge
              rod([(-1.975, -1.2, -0.79), (1.975, -1.2, -0.79)], 0.03, 0),  # inside the valance
              rod([(-1.975, -0.02, -0.05), (1.975, -0.02, -0.05)], 0.03, 0)]  # along the wall
    parts += [rod([(x, 0.005, -0.042), (x, -1.19, -0.759)], 0.03, 0, caps=(None, 0)) for x in (-0.7, 0.7)]  # rafters
    return kit('awning_hi', parts)


# ---- the roofs

def bulkhead(hi):
    """The stair bulkhead: a 2.6 x 3.4 m brick hut 2.8 m tall on a tar flashing, a corbelled band, a projecting stone
    coping round a tar roof; a steel door in the -Y face behind a stone frame, a step, a canopy on two struts; a
    small window on the +x side, a louvred vent on the -x side, two vent pipes on the roof."""
    X, Y = 1.3, 1.7
    if not hi:
        return kit('bulkhead_lo', [B((2.6, 3.4, 2.65), (0, 0, 0), 30, drop='-z +z'),
                                   B((2.75, 3.55, 0.15), (0, 0, 2.65), 31, ft={'+z': 33}, drop='-z'),
                                   card((0, -Y - 0.015, 1.32), 0.9, 2.0, '-y', 11),
                                   lathe([(0.1, 2.8), (0.0, 3.4)], 11, seg=3, at=(0.6, 0.9, 0))])
    d0, d1, dx, yd = 0.32, 2.3, 0.45, -Y + 0.12  # the door: sill, head, half-width, the leaf set back in its frame
    F = lambda x, z: (x, -Y, z)  # noqa: E731
    q = [((F(-X, 0), F(-dx, 0), F(-dx, 2.5), F(-X, 2.5)), 30, (0, -1, 0)),
         ((F(dx, 0), F(X, 0), F(X, 2.5), F(dx, 2.5)), 30, (0, -1, 0)),
         ((F(-dx, d1), F(dx, d1), F(dx, 2.5), F(-dx, 2.5)), 30, (0, -1, 0)),
         ((F(-dx, 0), F(dx, 0), F(dx, d0), F(-dx, d0)), 30, (0, -1, 0)),
         (((-dx, -Y, d0), (-dx, yd, d0), (-dx, yd, d1), (-dx, -Y, d1)), 31, (1, 0, 0)),
         (((dx, -Y, d0), (dx, yd, d0), (dx, yd, d1), (dx, -Y, d1)), 31, (-1, 0, 0)),
         (((-dx, -Y, d1), (dx, -Y, d1), (dx, yd, d1), (-dx, yd, d1)), 31, (0, 0, -1)),
         (((-dx, -Y, d0), (dx, -Y, d0), (dx, yd, d0), (-dx, yd, d0)), 31, (0, 0, 1)),
         (((-dx, yd, d0), (dx, yd, d0), (dx, yd, d1), (-dx, yd, d1)), 11, (0, -1, 0))]
    Xo, Yo, Xi, Yi, zt, zr = 1.375, 1.775, 1.225, 1.625, 2.8, 2.72  # the coping, its lip and the roof inside it
    ring = [((-Xo, -Yo), (Xo, -Yo), (Xi, -Yi), (-Xi, -Yi)), ((Xo, -Yo), (Xo, Yo), (Xi, Yi), (Xi, -Yi)),
            ((Xo, Yo), (-Xo, Yo), (-Xi, Yi), (Xi, Yi)), ((-Xo, Yo), (-Xo, -Yo), (-Xi, -Yi), (-Xi, Yi))]
    q += [([(x, y, zt) for x, y in r], 31, (0, 0, 1)) for r in ring]
    inner = [(-Xi, -Yi), (Xi, -Yi), (Xi, Yi), (-Xi, Yi)]
    for i in range(4):
        (x0, y0), (x1, y1) = inner[i], inner[(i + 1) % 4]
        q.append((((x0, y0, zr), (x1, y1, zr), (x1, y1, zt), (x0, y0, zt)), 31, (-(x0 + x1), -(y0 + y1), 0)))
    q.append(([(x, y, zr) for x, y in inner], 33, (0, 0, 1)))
    parts = [B((2.6, 3.4, 2.5), (0, 0, 0), 30, drop='-z +z -y'), quads(q),
             card((0, yd - 0.006, 1.78), 0.25, 0.35, '-y', 12),  # the door's wired-glass light
             B((0.04, 0.05, 0.14), (0.33, yd - 0.025, 1.0), 0, drop='+y'),  # its handle
             B((2.64, 3.44, 0.3), (0, 0, 0), 33, drop='-z'),  # the flashing
             B((1.1, 0.35, 0.16), (0, -Y - 0.195, 0), 31, drop='-z +y'),  # the step
             B((2.68, 3.48, 0.15), (0, 0, 2.5), 30, drop='+z'),  # the corbelled band
             B((2.75, 3.55, 0.15), (0, 0, 2.65), 31, drop='+z'),  # the coping's outside
             B((1.3, 0.5, 0.08), (0, -Y - 0.25, 2.45), 31, drop='+y')]  # the door canopy
    parts += [rod([(s * 0.55, -Y + 0.02, 2.03), (s * 0.55, -Y - 0.47, 2.49)], 0.035, 0) for s in (-1, 1)]
    parts += [B((0.025, 0.7, 0.6), (X + 0.0125, 0.65, 1.3), 12, drop='-x'),  # the side window and its sill
              B((0.06, 0.82, 0.06), (X + 0.03, 0.65, 1.24), 31, drop='-x'),
              B((0.03, 0.6, 0.5), (-X - 0.015, -0.4, 1.4), 11, drop='+x')]  # the vent, three louvre blades on it
    parts += [prism([(-X - 0.03, z), (-X - 0.065, z), (-X - 0.03, z + 0.08)], -0.68, -0.12, 11, axis='Y',
                    sides={2: None}) for z in (1.47, 1.62, 1.77)]
    parts += [lathe([(0.06, zr), (0.06, 3.4)], 11, seg=6, at=(0.6, 0.9, 0), cap1=0),
              lathe([(0.08, zr), (0.08, 3.1), (0.17, 3.07), (0.0, 3.22)], 11, seg=6, at=(-0.5, 1.0, 0))]
    return kit('bulkhead_hi', parts)


def hvac(hi):
    """A packaged rooftop air handler 2.4 x 1.4 x 1.25 m on two dark sleepers: a steel cabinet under a lid, louvred
    coil panels on both long faces, an access panel at the front right, two fan shrouds with guards on top."""
    if not hi:
        return kit('hvac_lo', [B((2.4, 1.4, 1.15), (0, 0, 0), 11, drop='-z'),
                               card((-0.6, 0, 1.165), 0.8, 0.8, '+z', 0), card((0.6, 0, 1.165), 0.8, 0.8, '+z', 0),
                               card((-0.4, -0.715, 0.62), 1.3, 0.65, '-y', 0)])
    parts = [B((2.4, 0.14, 0.12), (0, y, 0), 0, drop='-z') for y in (-0.5, 0.5)]
    parts += [B((2.36, 1.36, 0.98), (0, 0, 0.12), 11, drop='+z'), B((2.4, 1.4, 0.05), (0, 0, 1.1), 11)]
    for s, x0, x1 in ((-1, -1.05, 0.25), (1, -1.05, 1.05)):  # the louvres: a dark panel, four blades
        y = s * 0.685
        parts.append(card(((x0 + x1) / 2, y, 0.625), x1 - x0, 0.65, '+y' if s > 0 else '-y', 0))
        parts += [prism([(y, z), (y + s * 0.04, z), (y, z + 0.1)], x0, x1, 11, axis='X', sides={2: None})
                  for z in (0.33, 0.48, 0.63, 0.78)]
    parts += [B((0.6, 0.02, 0.75), (0.75, -0.69, 0.25), 11, drop='+y'),  # the access panel and its handle
              B((0.03, 0.03, 0.16), (0.98, -0.715, 0.55), 0, drop='+y')]
    for x in (-0.6, 0.6):  # the fans: a shroud, the dark opening, a cross of guard bars
        parts += [lathe([(0.4, 1.15), (0.4, 1.225)], 11, seg=10, at=(x, 0, 0), cap1=0),
                  B((0.8, 0.03, 0.025), (x, 0, 1.225), 11, drop='-z'), B((0.03, 0.8, 0.02), (x, 0, 1.225), 11, drop='-z')]
    return kit('hvac_hi', parts)


def chimney(hi):
    """A brick chimney stack 0.9 x 0.6 m, its corbelled stone cap stepping out 4 and 7 cm to 1.8 m, two
    eight-sided terracotta pots on top, their flues dark."""
    if not hi:
        # the stack's walls, closed by a hipped top whose ridge runs between the two pots
        X, Y, R, Z, T = 0.45, 0.3, 0.22, 1.8, 2.2
        hip = [(((-X, -Y, Z), (X, -Y, Z), (R, 0, T), (-R, 0, T)), 32, (0, -1, 0.75)),
               (((X, Y, Z), (-X, Y, Z), (-R, 0, T), (R, 0, T)), 32, (0, 1, 0.75)),
               (((X, -Y, Z), (X, Y, Z), (R, 0, T)), 32, (1, 0, 0.3)),
               (((-X, Y, Z), (-X, -Y, Z), (-R, 0, T)), 32, (-1, 0, 0.3))]
        return kit('chimney_lo', [B((0.9, 0.6, 1.8), (0, 0, 0), 30, drop='-z +z'), quads(hip)])
    parts = [B((0.9, 0.6, 1.5), (0, 0, 0), 30, drop='-z +z'),
             B((0.98, 0.68, 0.1), (0, 0, 1.5), 31, drop='+z'),
             B((1.04, 0.74, 0.2), (0, 0, 1.6), 31)]
    parts += [lathe([(0.12, 1.8), (0.09, 2.15), (0.105, 2.2)], 32, seg=8, at=(x, 0, 0), cap1=0, phase=math.pi / 8)
              for x in (-0.22, 0.22)]
    return kit('chimney_hi', parts)


def vent(hi):
    """Roof vents on a 1.2 x 0.8 m tar curb: a mushroom ventilator and two gooseneck exhaust pipes, 1.3 and 0.6 m."""
    if not hi:
        return kit('vent_lo', [B((1.2, 0.8, 0.15), (0, 0, 0), 33, drop='-z'),
                               lathe([(0.25, 0.15), (0.0, 0.72)], 11, seg=3, at=(-0.3, 0.05, 0)),
                               lathe([(0.1, 0.15), (0.0, 1.28)], 11, seg=3, at=(0.35, -0.02, 0))])
    return kit('vent_hi', [
        B((1.2, 0.8, 0.15), (0, 0, 0), 33, drop='-z'),
        lathe([(0.11, 0.15), (0.11, 0.55), (0.27, 0.5), (0.0, 0.72)], 11, seg=8, at=(-0.3, 0.05, 0)),
        tube([(0.35, 0.1, 0.15), (0.35, 0.1, 1.1), (0.35, -0.02, 1.22), (0.35, -0.14, 1.1), (0.35, -0.14, 0.98)],
             0.06, 11, caps=(None, 0)),
        tube([(0.0, -0.15, 0.15), (0.0, -0.15, 0.5), (0.09, -0.15, 0.59), (0.18, -0.15, 0.5), (0.18, -0.15, 0.42)],
             0.045, 11, caps=(None, 0))])


def skylight(hi):
    """A hipped glass skylight on a 2.4 x 1.4 x 0.35 m curb: the glass rising to 0.75 m in an iron frame, a ridge
    bar, hip bars and rafters."""
    if not hi:
        return kit('skylight_lo', [B((2.4, 1.4, 0.35), (0, 0, 0), 31, drop='-z +z'),
                                   lathe([(1.0, 0.35), (0.0, 0.75)], 12, seg=4, phase=math.pi / 4, sx=1.2 * S2,
                                         sy=0.7 * S2)])
    Xo, Yo, Xi, Yi, Xg, Yg, zb, zf, zg, xr = 1.17, 0.67, 1.12, 0.62, 1.13, 0.63, 0.35, 0.40, 0.75, 0.5
    fr = [((-Xo, -Yo), (Xo, -Yo), (Xi, -Yi), (-Xi, -Yi)), ((Xo, -Yo), (Xo, Yo), (Xi, Yi), (Xi, -Yi)),
          ((Xo, Yo), (-Xo, Yo), (-Xi, Yi), (Xi, Yi)), ((-Xo, Yo), (-Xo, -Yo), (-Xi, -Yi), (-Xi, Yi))]
    q = [([(x, y, zf) for x, y in r], 0, (0, 0, 1)) for r in fr]  # the frame's top
    outer = [(-Xo, -Yo), (Xo, -Yo), (Xo, Yo), (-Xo, Yo)]
    for i in range(4):
        (x0, y0), (x1, y1) = outer[i], outer[(i + 1) % 4]
        q.append((((x0, y0, zb), (x1, y1, zb), (x1, y1, zf), (x0, y0, zf)), 0, (x0 + x1, y0 + y1, 0)))
    c = [(-Xg, -Yg, zf), (Xg, -Yg, zf), (Xg, Yg, zf), (-Xg, Yg, zf)]
    r0, r1 = (-xr, 0, zg), (xr, 0, zg)
    q += [((c[0], c[1], r1, r0), 12, (0, -1, 1)), ((c[2], c[3], r0, r1), 12, (0, 1, 1)),
          ((c[1], c[2], r1), 12, (1, 0, 1)), ((c[3], c[0], r0), 12, (-1, 0, 1))]
    nf = Vector((0, -(zg - zf), Yg)).normalized()  # the front pane's normal; the end panes' below
    ne = Vector((Xg - xr, 0, zg - zf)).normalized()
    parts = [B((2.4, 1.4, 0.35), (0, 0, 0), 31, drop='-z'), quads(q),
             strip((-xr - 0.02, 0, zg), (xr + 0.02, 0, zg), (0, 0, 1), 0.05, 0.03, 0, sink=0.02, ends=0)]
    for sx in (-1, 1):
        for sy in (-1, 1):
            n = Vector((0, sy * nf.y, nf.z)) + Vector((sx * ne.x, 0, ne.z))
            parts.append(strip((sx * Xg, sy * Yg, zf), (sx * xr, 0, zg), n, 0.045, 0.03, 0, sink=0.012, ends=(0, None)))
            parts.append(strip((sx * 0.3, sy * Yg, zf), (sx * 0.3, 0, zg), (0, sy * nf.y, nf.z), 0.04, 0.025, 0))
        parts.append(strip((sx * Xg, 0, zf), (sx * xr, 0, zg), (sx * ne.x, 0, ne.z), 0.04, 0.025, 0))
    return kit('skylight_hi', parts)


# ---- build both levels of every kind

KINDS = [('escape_a', escape_a), ('escape_b', None), ('escape_drop', escape_drop), ('escape_cap', escape_cap),
         ('stoop', stoop), ('bay', bay), ('bay_cap', bay_cap), ('balcony', balcony), ('bracket', bracket), ('ac', ac),
         ('awning', awning), ('bulkhead', bulkhead), ('hvac', hvac), ('chimney', chimney), ('vent', vent),
         ('skylight', skylight)]
BUILT = {}
for kind, fn in KINDS:
    if fn is None:  # escape_b: escape_a mirrored, the stair running down toward +x
        BUILT[kind] = [mirror_x(BUILT['escape_a'][0], 'escape_b_hi'), mirror_x(BUILT['escape_a'][1], 'escape_b_lo')]
    else:
        BUILT[kind] = [fn(True), fn(False)]
KITS = [o for kind, _ in KINDS for o in BUILT[kind]]

for o in list(bpy.data.objects):
    if o.type == 'MESH' and o not in KITS:
        bpy.data.objects.remove(o)
bpy.context.view_layer.update()


def extent(o):
    co = [v.co for v in o.data.vertices]
    return [min(c[i] for c in co) for i in range(3)], [max(c[i] for c in co) for i in range(3)]


def outward(o):
    """Islands (connected pieces) whose faces point inward on the whole: the area-weighted normal against the
    direction from the island's centre, summed.  Closed or not, a part turned inside out sums negative."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.faces.ensure_lookup_table()
    seen, bad = set(), []
    for f0 in bm.faces:
        if f0.index in seen:
            continue
        isl, stack = [], [f0]
        seen.add(f0.index)
        while stack:
            f = stack.pop()
            isl.append(f)
            for e in f.edges:
                for g in e.link_faces:
                    if g.index not in seen:
                        seen.add(g.index)
                        stack.append(g)
        if len(isl) < 3:
            continue
        area = sum(f.calc_area() for f in isl)
        c = sum((f.calc_center_median() * f.calc_area() for f in isl), Vector()) / area
        flux = sum(f.calc_area() * f.normal.dot(f.calc_center_median() - c) for f in isl)
        if flux < 0:
            bad.append(tuple(round(v, 2) for v in c))
    bm.free()
    return bad


# the triangle budgets: a table of every piece with its extent, and a hard stop when one is over
over, inside = [], []
print('\n%-12s %15s %15s   %-44s %-44s' % ('kind', 'hi tris/budget', 'lo tris/budget', 'hi min .. max (m)',
                                         'lo min .. max (m)'))
fmt = lambda e: '%6.2f %6.2f %6.2f .. %5.2f %5.2f %5.2f' % (*e[0], *e[1])  # noqa: E731
for kind, _ in KINDS:
    hi, lo = BUILT[kind]
    n = (bk.tri_count([hi]), bk.tri_count([lo]))
    for lv, cnt, cap in (('hi', n[0], BUDGET[kind][0]), ('lo', n[1], BUDGET[kind][1])):
        if cnt > cap:
            over.append('%s_%s %d > %d' % (kind, lv, cnt, cap))
    for o in (hi, lo):
        bad = outward(o)
        if bad:
            inside.append('%s: %d island(s) at %s' % (o.name, len(bad), bad[:4]))
    print('%-12s %7d / %-5d  %7d / %-5d   %-44s %-44s' % (kind, n[0], BUDGET[kind][0], n[1], BUDGET[kind][1],
                                                         fmt(extent(hi)), fmt(extent(lo))))
print('total       %8d         %8d\n' % (sum(bk.tri_count([o]) for o in KITS[::2]),
                                         sum(bk.tri_count([o]) for o in KITS[1::2])))
for line in inside:
    print('INWARD?', line)
if over:
    raise RuntimeError('over the triangle budget: ' + ', '.join(over))
if sorted(o.name for o in KITS) != sorted('%s_%s' % (k, lv) for k in BUDGET for lv in ('hi', 'lo')):
    raise RuntimeError('a kind is missing a level')
for kind, _ in KINDS:  # nothing behind the wall plane but fixings (the air conditioner sits 0.12 m into the window)
    if kind not in ROOF:
        for o in BUILT[kind]:
            ymax = extent(o)[1][1]
            if ymax > (0.121 if kind == 'ac' else 0.02):
                raise RuntimeError('%s reaches %.3f m behind the wall plane' % (o.name, ymax))

bk.export_glb(OUT, KITS)

if PREVIEW:
    import blkit as pv

    scene = bpy.context.scene
    for m in MATS.values():  # back faces render red: a face turned the wrong way shows at once
        nt = m.node_tree
        bsdf, out = nt.nodes.get('Principled BSDF'), nt.nodes.get('Material Output')
        geo, lp, mul, em, mix = (nt.nodes.new(t) for t in ('ShaderNodeNewGeometry', 'ShaderNodeLightPath', 'ShaderNodeMath',
                                                           'ShaderNodeEmission', 'ShaderNodeMixShader'))
        mul.operation = 'MULTIPLY'
        em.inputs['Color'].default_value = (1, 0, 0, 1)
        nt.links.new(geo.outputs['Backfacing'], mul.inputs[0])
        nt.links.new(lp.outputs['Is Camera Ray'], mul.inputs[1])
        nt.links.new(mul.outputs[0], mix.inputs[0])
        nt.links.new(bsdf.outputs[0], mix.inputs[1])
        nt.links.new(em.outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], out.inputs['Surface'])
    wall_mat = bk.material('preview_wall', '#8d939b')

    def wall(lo, hi):
        """A plain wall behind the wall pieces, facing the street."""
        bm = bmesh.new()
        x0, x1, z0, z1 = lo.x - 4, hi.x + 4, lo.z - 3, hi.z + 3
        bm.faces.new([bm.verts.new(p) for p in ((x0, 5e-4, z0), (x1, 5e-4, z0), (x1, 5e-4, z1), (x0, 5e-4, z1))])
        w = bk.new_object('PreviewWall', bm)
        w.data.materials.append(wall_mat)
        w['bk_stage'] = True
        return w

    def shoot(objs, path, view, label, on_wall, size=320):
        for o in scene.objects:
            if o.type == 'MESH':
                o.hide_render = o not in objs
        lo, hi = pv.bounds(objs)
        w = wall(lo, hi) if on_wall else None
        pv.studio(objs, backdrop=not on_wall)
        pv.camera(view, objs, lens=50)
        pv.render(path, label=label, size=size)
        if w:
            bpy.data.objects.remove(w)
        return path

    pv.setup_render(size=320)
    UP, BELOW, LOW, BACK = (0.9, -1, 0.6), (-0.8, -1, -0.35), (-0.9, -1, 0.15), (-0.9, 1, 0.6)
    second = {k: BELOW for k in ('escape_a', 'escape_b', 'escape_drop', 'escape_cap', 'balcony', 'bracket', 'ac',
                                 'awning', 'bay_cap')}
    second.update({'stoop': LOW, 'bay': LOW})
    shots = {'hi': [], 'lo': []}
    for kind, _ in KINDS:
        hi, lo = BUILT[kind]
        on_wall = kind not in ROOF
        v2 = BACK if kind in ROOF else second[kind]
        tag2 = 'back' if kind in ROOF else ('from below' if v2 is BELOW else 'low left')
        for view, tag in ((UP, 'street side'), (v2, tag2)):
            shots['hi'].append(shoot([hi], '%s/%s_%s.png' % (PREVIEW, hi.name, tag.replace(' ', '_')), view,
                                     '%s  %s  %d tris' % (hi.name, tag, bk.tri_count([hi])), on_wall))
        shots['lo'].append(shoot([lo], '%s/%s.png' % (PREVIEW, lo.name), UP,
                                 '%s  %d tris' % (lo.name, bk.tri_count([lo])), on_wall))

    def place(name, loc):
        src = bpy.data.objects[name]
        o = bpy.data.objects.new('asm_' + name, src.data)
        o.location = loc
        scene.collection.objects.link(o)
        return o

    # the pieces put together: two fire-escape stacks (a, b) over their drop platforms, a bay stack beside a stoop
    asm = []
    for x, m in ((0.0, 'escape_a_hi'), (6.0, 'escape_b_hi')):
        asm.append([place('escape_drop_hi', (x, 0, 4.0)), place(m, (x, 0, 7.2)), place(m, (x, 0, 10.4)),
                    place('escape_cap_hi', (x, 0, 10.4))])
    asm.append([place('bay_hi', (-2.6, 0, 1.6)), place('bay_hi', (-2.6, 0, 4.8)), place('bay_cap_hi', (-2.6, 0, 8.0)),
                place('stoop_hi', (1.6, 0, 0)), place('awning_hi', (6.0, 0, 3.6)), place('ac_hi', (-2.6, -0.75, 5.75)),
                place('balcony_hi', (6.0, 0, 7.0))] + [place('bracket_hi', (x, 0, 10.6)) for x in (-4.5, -1.5, 1.5, 4.5)])
    bpy.context.view_layer.update()
    paths = [shoot(asm[0] + asm[1], PREVIEW + '/asm_escapes.png', (0.55, -1, 0.3), 'escape stacks: a  |  b', True, 640),
             shoot(asm[0] + asm[1], PREVIEW + '/asm_escapes_below.png', (-0.5, -1, -0.45), 'escape stacks from below',
                   True, 640),
             shoot(asm[2], PREVIEW + '/asm_front.png', (0.6, -1, 0.25), 'bays, stoop, awning, ac, balcony, brackets',
                   True, 640)]
    pv.sheet(shots['hi'][:16], PREVIEW + '/sheet_hi_1.png', cols=4)
    pv.sheet(shots['hi'][16:], PREVIEW + '/sheet_hi_2.png', cols=4)
    pv.sheet(shots['lo'], PREVIEW + '/sheet_lo.png', cols=4)
    pv.sheet(paths, PREVIEW + '/sheet_asm.png', cols=2, cell=(640, 640))
